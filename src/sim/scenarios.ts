import { ORM_SLOT, type DistrictId, type TraceStage, type TraceState } from '../core/types'
import { attachUser } from './auth'
import { CHECKOUT_FORM, createForm, snapshotOf } from './forms'
import { APPLIED_STATE, MODEL_STATE, detectChanges } from './migrations'
import { createSignal, saveInsideAtomic } from './signals'
import { createConnection, managerFor, type Connection, type QuerySet } from './orm'

/**
 * Situations worth watching, rather than journeys.
 *
 * Each scenario has one teaching point and one characteristic observable —
 * usually a query count. See SPEC.md §5.
 */
export interface Scenario {
  readonly id: string
  readonly name: string
  readonly teaches: string
  readonly python: string
  /**
   * Where the camera should go when this is chosen.
   *
   * Defaults to the ORM District, which is right for most of these because most
   * of them are about queries. It is wrong for the ones that are not: choosing a
   * form-validation scenario used to fly the reader to the ORM District while the
   * thing it changes stands in Validation Hall.
   */
  readonly district?: DistrictId
  build(): TraceState
}

function ormStage(
  id: string,
  slot: number,
  symbol: string,
  label: string,
  acts: boolean,
  detail: Readonly<Record<string, string>>,
): TraceStage {
  return {
    id,
    district: 'orm-district',
    symbol,
    label,
    kind: 'orm',
    direction: 'inbound',
    slot,
    acts,
    detail,
  }
}

/**
 * Walks a queryset, asking each row for its children, and records the cost.
 *
 * The reverse side needs its own walker: `order.items` is a Manager and
 * `order.items.all()` is a QuerySet, so the cost lands on evaluating it
 * rather than on touching an attribute.
 */
function walkReverse(
  connection: Connection,
  query: QuerySet,
  relation: string,
  python: string,
): TraceStage[] {
  const stages: TraceStage[] = [
    ormStage('build', ORM_SLOT.yard, 'QuerySet._chain', 'Build a query', false, {
      python,
      _result_cache: 'None',
    }),
    ormStage('compile', ORM_SLOT.compiler, 'SQLCompiler.as_sql', 'Cast to SQL', true, {
      sql: query.query().sql,
    }),
  ]

  const rows = query.toArray()
  stages.push(
    ormStage('fetch', ORM_SLOT.gate, 'QuerySet._fetch_all', 'Fetch the rows', true, {
      rows: String(rows.length),
      'connection.queries': String(connection.queries.length),
    }),
  )

  rows.forEach((row, index) => {
    const before = connection.queries.length
    row.reverse(relation).toArray()
    const cost = connection.queries.length - before
    stages.push(
      ormStage(
        `follow-${index}`,
        ORM_SLOT.sidings,
        cost > 0 ? 'create_reverse_many_to_one_manager' : 'prefetched',
        `Row ${index + 1} → .${relation}.all()`,
        cost > 0,
        cost > 0
          ? {
              note: `Asking row ${index + 1} for .${relation} costs another query. This is the N in N+1, and it is the shape a template usually produces.`,
              'connection.queries': String(connection.queries.length),
            }
          : {
              note: `prefetch_related already fetched every ${relation} row in one IN query and bucketed them in Python, so this costs nothing.`,
              'connection.queries': String(connection.queries.length),
            },
      ),
    )
  })

  return stages
}

/** Walks a queryset, following one relation per row, and records the cost. */
function walk(
  connection: Connection,
  query: QuerySet,
  relation: string,
  python: string,
): TraceStage[] {
  const stages: TraceStage[] = [
    ormStage('build', ORM_SLOT.yard, 'QuerySet._chain', 'Build a query', false, {
      python,
      _result_cache: 'None',
      note: 'Still nothing. The loop below is where the cost appears.',
    }),
  ]

  const compiled = query.query()
  stages.push(
    ormStage('compile', ORM_SLOT.compiler, 'SQLCompiler.as_sql', 'Cast to SQL', true, {
      sql: compiled.sql,
      params: `[${compiled.params.map((v) => JSON.stringify(v)).join(', ')}]`,
    }),
  )

  const rows = query.toArray()
  stages.push(
    ormStage('fetch', ORM_SLOT.gate, 'QuerySet._fetch_all', 'Fetch the rows', true, {
      rows: String(rows.length),
      'connection.queries': String(connection.queries.length),
      note: 'One query so far. Now the template loops over these rows.',
    }),
  )

  rows.forEach((row, index) => {
    const before = connection.queries.length
    row.related(relation)
    const cost = connection.queries.length - before
    stages.push(
      ormStage(
        `follow-${index}`,
        ORM_SLOT.sidings,
        cost > 0 ? 'CursorWrapper.execute' : 'FK already loaded',
        `Row ${index + 1} → .${relation}`,
        cost > 0,
        cost > 0
          ? {
              note: `Following .${relation} on row ${index + 1} costs another query. This is the N in N+1.`,
              'connection.queries': String(connection.queries.length),
            }
          : {
              note: `The JOIN already carried .${relation} back, so this costs nothing.`,
              'connection.queries': String(connection.queries.length),
            },
      ),
    )
  })

  return stages
}

function scenarioTrace(
  name: string,
  stages: readonly TraceStage[],
  connection: Connection,
): TraceState {
  return {
    method: 'SCENARIO',
    path: `${name} · ${connection.queries.length} queries`,
    stages,
    activeIndex: -1,
  }
}

export const SCENARIOS: readonly Scenario[] = [
  {
    id: 'scenario-n-plus-one',
    name: 'N+1 query storm',
    teaches:
      'A template loop that touches a foreign key fires one query per row. One for the list, then N more.',
    python: 'for order in Order.objects.all(): order.customer',
    build() {
      const connection = createConnection()
      const stages = walk(
        connection,
        managerFor('Order', connection).all(),
        'customer',
        'Order.objects.all()',
      )
      return scenarioTrace('N+1', stages, connection)
    },
  },
  {
    id: 'scenario-select-related',
    name: 'select_related fixes it',
    teaches:
      'One JOIN carries the related rows back with the first query, and the loop costs nothing.',
    python: "for order in Order.objects.select_related('customer'): order.customer",
    build() {
      const connection = createConnection()
      const stages = walk(
        connection,
        managerFor('Order', connection).all().selectRelated('customer'),
        'customer',
        "Order.objects.select_related('customer')",
      )
      return scenarioTrace('select_related', stages, connection)
    },
  },
  {
    id: 'scenario-laziness',
    name: 'QuerySet laziness',
    teaches:
      'Chaining builds and executes nothing. Only iteration fills _result_cache — and a second pass is free.',
    python: "Order.objects.filter(status='paid').exclude(id=1).order_by('-placed_at')",
    build() {
      const connection = createConnection()
      const query = managerFor('Order', connection).all()
        .filter({ status: 'paid' })
        .exclude({ id: 1 })
        .orderBy('-placed_at')

      const stages: TraceStage[] = [
        ormStage('filter', ORM_SLOT.yard, 'QuerySet.filter', 'filter(status=…)', false, {
          'connection.queries': '0',
          _result_cache: 'None',
        }),
        ormStage('exclude', ORM_SLOT.yard, 'QuerySet.exclude', 'exclude(id=1)', false, {
          'connection.queries': '0',
          _result_cache: 'None',
        }),
        ormStage('order', ORM_SLOT.yard, 'QuerySet.order_by', "order_by('-placed_at')", false, {
          'connection.queries': '0',
          _result_cache: 'None',
          note: 'Three operations, three new QuerySets, and the database has not been touched.',
        }),
      ]

      const compiled = query.query()
      stages.push(
        ormStage('compile', ORM_SLOT.compiler, 'SQLCompiler.as_sql', 'Cast to SQL', true, {
          sql: compiled.sql,
          params: `[${compiled.params.map((v) => JSON.stringify(v)).join(', ')}]`,
          note: 'Compiling is still not running.',
        }),
      )

      const rows = query.toArray()
      stages.push(
        ormStage('fetch', ORM_SLOT.gate, 'QuerySet._fetch_all', 'Iterate', true, {
          rows: String(rows.length),
          'connection.queries': String(connection.queries.length),
          note: 'This is the moment. _result_cache fills.',
        }),
      )

      const before = connection.queries.length
      query.toArray()
      stages.push(
        ormStage('again', ORM_SLOT.gate, 'QuerySet.__iter__', 'Iterate again', false, {
          'connection.queries': String(connection.queries.length),
          note:
            connection.queries.length === before
              ? 'Nothing happened. The cache is warm, so the second pass is free.'
              : 'Unexpected: the second pass cost a query.',
        }),
      )

      return scenarioTrace('laziness', stages, connection)
    },
  },
]

function stage(
  id: string,
  district: TraceStage['district'],
  symbol: string,
  label: string,
  acts: boolean,
  detail: Readonly<Record<string, string>>,
  extra: Partial<TraceStage> = {},
): TraceStage {
  return {
    id,
    district,
    symbol,
    label,
    kind: 'view',
    direction: 'inbound',
    acts,
    detail,
    ...extra,
  }
}

/** Things going wrong, which is where most of the learning is. */
const FAILURES: readonly Scenario[] = [
  {
    id: 'scenario-middleware-order',
    name: 'Middleware in the wrong order',
    teaches:
      'AuthenticationMiddleware needs request.session to already exist. Listed above SessionMiddleware, it raises before the view is ever reached.',
    python: "MIDDLEWARE = [..., 'auth...AuthenticationMiddleware', 'sessions...SessionMiddleware']",
    build() {
      const stages: TraceStage[] = [
        stage('gate', 'gateway', 'WSGIHandler.__call__', 'Request enters', true, {
          note: 'The same request as always. Only the MIDDLEWARE order has changed.',
        }),
        stage(
          'security',
          'middleware-row',
          'SecurityMiddleware',
          'Security',
          true,
          { note: 'Arch 1, unchanged.' },
          { kind: 'traversal', slot: 0 },
        ),
      ]

      let failure = ''
      try {
        // The arches have been swapped, so no session is attached yet.
        attachUser({ session: null }, createConnection())
      } catch (error) {
        failure = (error as Error).message
      }

      stages.push(
        stage(
          'auth',
          'middleware-row',
          'AuthenticationMiddleware',
          'Authentication',
          true,
          {
            raises: 'ImproperlyConfigured',
            message: failure,
            note: 'It never gets as far as the resolver. The view does not exist as far as this request is concerned.',
          },
          { kind: 'traversal', slot: 1 },
        ),
        stage('500', 'gateway', 'ImproperlyConfigured', '500', true, {
          note: 'The order of MIDDLEWARE is not cosmetic: each entry may depend on what the ones above it attached.',
        }),
      )

      return {
        method: 'SCENARIO',
        path: 'middleware order · ImproperlyConfigured',
        stages,
        activeIndex: -1,
      }
    },
  },
  {
    id: 'scenario-csrf',
    name: 'CSRF rejection',
    teaches:
      'An unsafe request without a valid token is turned away at arch 4 — before the resolver runs, so the view is never called.',
    python: "client.post('/checkout/')  # no csrfmiddlewaretoken",
    build() {
      const stages: TraceStage[] = [
        stage('gate', 'gateway', 'WSGIHandler.__call__', 'POST arrives', true, {
          'request.method': 'POST',
          note: 'No csrfmiddlewaretoken in the body, and no matching cookie.',
        }),
      ]
      for (const [slot, name] of ['SecurityMiddleware', 'SessionMiddleware', 'CommonMiddleware'].entries()) {
        stages.push(
          stage(`mw-${slot}`, 'middleware-row', name, 'passes', true, {
            note: 'Nothing here objects to the request.',
          }, { kind: 'traversal', slot }),
        )
      }
      stages.push(
        stage(
          'csrf',
          'middleware-row',
          'CsrfViewMiddleware.process_view',
          'rejected',
          true,
          {
            responds: '403 Forbidden',
            note: 'The check happens in process_view, which runs after the URL has matched but before the view is called. The view never runs.',
          },
          { kind: 'hook', slot: 3, hook: 'process_view' },
        ),
        stage('out', 'gateway', 'HttpResponseForbidden', '403 leaves', true, {
          note: 'The response still climbs back out through the arches that had already run.',
        }, { direction: 'outbound', kind: 'exit' }),
      )
      return {
        method: 'SCENARIO',
        path: 'CSRF · 403, view never ran',
        stages,
        activeIndex: -1,
      }
    },
  },
  {
    id: 'scenario-exception',
    name: 'An exception on the way out',
    teaches:
      'A view that raises does not end the request. The exception climbs back through _exception_middleware, becomes a 500, and still passes through every arch that had already run.',
    python: 'def product_detail(request, slug): raise ValueError("boom")',
    build() {
      const stages: TraceStage[] = [
        stage('view', 'view-quarter', 'product_detail', 'raises', true, {
          raises: 'ValueError: boom',
          note: 'Your code raised. Django does not simply stop.',
        }),
        stage(
          'exception-mw',
          'middleware-row',
          'BaseHandler.process_exception_by_middleware',
          '_exception_middleware',
          true,
          {
            note: 'Each middleware that defines process_exception gets a chance to turn this into a response. None of the defaults do.',
          },
          { kind: 'hook', slot: 3, hook: 'process_exception' },
        ),
        stage('500', 'gateway', 'HttpResponseServerError', '500', true, {
          note: 'Converted to a 500 response, which then travels the normal return path.',
        }),
      ]
      for (const [index, name] of ['XFrameOptionsMiddleware', 'MessageMiddleware', 'SecurityMiddleware'].entries()) {
        stages.push(
          stage(`out-${index}`, 'middleware-row', name, 'still runs', true, {
            note: 'The response is an error, but it is still a response — the arches process it exactly as they would any other.',
          }, { kind: 'traversal', direction: 'outbound', slot: 6 - index }),
        )
      }
      return {
        method: 'SCENARIO',
        path: 'exception · 500 through every arch',
        stages,
        activeIndex: -1,
      }
    },
  },
  {
    id: 'scenario-rollback',
    name: 'atomic rolls back',
    teaches:
      'An exception inside transaction.atomic undoes every write in the block. The rows never existed as far as anyone else is concerned.',
    python: 'with transaction.atomic(): order.save(); raise ValueError',
    build() {
      const { journal, committed } = saveInsideAtomic(
        'Order',
        { preSave: createSignal('pre_save'), postSave: createSignal('post_save') },
        { fail: true },
      )
      const stages = journal.map((entry, index) =>
        stage(
          `j-${index}`,
          'orm-district',
          entry === 'BEGIN' || entry === 'ROLLBACK' ? 'transaction.atomic' : entry,
          entry,
          entry !== 'INSERT',
          {
            note:
              entry === 'ROLLBACK'
                ? 'Everything between BEGIN and here is undone. The INSERT above never happened.'
                : 'Inside the atomic block.',
          },
          { kind: 'orm', slot: ORM_SLOT.gate },
        ),
      )
      return {
        method: 'SCENARIO',
        path: `atomic · ${committed ? 'committed' : 'rolled back'}`,
        stages,
        activeIndex: -1,
      }
    },
  },
  {
    id: 'scenario-select-for-update',
    name: 'select_for_update contention',
    teaches:
      'Two checkouts reach for the last unit of stock. The first locks the row; the second waits at the gate until the first commits.',
    python: 'Product.objects.select_for_update().get(pk=1)',
    build() {
      const stages: TraceStage[] = [
        stage('a-lock', 'orm-district', 'select_for_update', 'A locks the row', true, {
          note: 'SELECT ... FOR UPDATE takes a row-level lock inside A\'s transaction.',
        }, { kind: 'orm', slot: ORM_SLOT.gate }),
        stage('b-wait', 'orm-district', 'select_for_update', 'B waits', false, {
          note: 'B issues the same query and blocks. Nothing is wrong — this is the lock doing its job, and it is why the gate is barred rather than open.',
        }, { kind: 'orm', slot: ORM_SLOT.gate }),
        stage('a-commit', 'orm-district', 'transaction.atomic', 'A commits', true, {
          note: 'A decrements stock and commits, releasing the lock.',
        }, { kind: 'orm', slot: ORM_SLOT.gate }),
        stage('b-resume', 'orm-district', 'select_for_update', 'B resumes', true, {
          note: 'B now reads the *updated* row and sees no stock left. Without the lock, both would have sold the same unit.',
        }, { kind: 'orm', slot: ORM_SLOT.gate }),
      ]
      return {
        method: 'SCENARIO',
        path: 'select_for_update · B waited for A',
        stages,
        activeIndex: -1,
      }
    },
  },
  {
    id: 'scenario-prefetch',
    name: 'prefetch_related',
    teaches:
      'The other shape, and the one prefetch_related is actually for: a reverse relation, where a JOIN would multiply the rows. One query for the orders, one more with an IN over the items, and the join done in Python — two queries however many orders there are.',
    python: "Order.objects.prefetch_related('items')",
    build() {
      const connection = createConnection()
      const stages = walkReverse(
        connection,
        managerFor('Order', connection).all().prefetchRelated('items'),
        'items',
        "Order.objects.prefetch_related('items')",
      )
      return scenarioTrace('prefetch_related', stages, connection)
    },
  },
  {
    id: 'scenario-reverse-n-plus-one',
    name: 'N+1 across a reverse relation',
    teaches:
      'The shape an N+1 usually has in a real template: a loop over orders, each one asking for its items. select_related cannot help here — a JOIN would multiply the orders — so this is what prefetch_related exists for.',
    python: '{% for item in order.items.all %}',
    build() {
      const connection = createConnection()
      const stages = walkReverse(
        connection,
        managerFor('Order', connection).all(),
        'items',
        'Order.objects.all()',
      )
      return scenarioTrace('reverse N+1', stages, connection)
    },
  },
  {
    id: 'scenario-deferred',
    name: 'only() and the second N+1',
    teaches:
      'only() looks like an optimisation right up until something touches the field it left behind. DeferredAttribute then goes back to the database once per row, and the query you were trying to make smaller became N of them.',
    python: "Product.objects.only('name')",
    build() {
      const connection = createConnection()
      const query = managerFor('Product', connection).all().only('name')

      const stages: TraceStage[] = [
        ormStage('build', ORM_SLOT.yard, 'QuerySet.only', "only('name')", false, {
          python: "Product.objects.only('name')",
          note: 'The select list is narrowed to the primary key and one column. Nothing has run yet.',
        }),
        ormStage('compile', ORM_SLOT.compiler, 'SQLCompiler.as_sql', 'Cast to SQL', true, {
          sql: query.query().sql,
          note: 'Two columns instead of seven. The primary key is always kept — without it there is nothing to go back with.',
        }),
      ]

      const rows = query.toArray()
      stages.push(
        ormStage('fetch', ORM_SLOT.gate, 'QuerySet._fetch_all', 'Fetch the rows', true, {
          rows: String(rows.length),
          'connection.queries': String(connection.queries.length),
        }),
      )

      rows.forEach((row, index) => {
        const before = connection.queries.length
        row.get('price')
        stages.push(
          ormStage(
            `deferred-${index}`,
            ORM_SLOT.sidings,
            'DeferredAttribute.__get__',
            `Row ${index + 1} → .price`,
            connection.queries.length > before,
            {
              note: 'price was not loaded, so reading it goes back to the database for that one column, by primary key.',
              sql: connection.queries[connection.queries.length - 1]?.sql ?? '',
              'connection.queries': String(connection.queries.length),
            },
          ),
        )
      })

      return scenarioTrace('only() · deferred fields', stages, connection)
    },
  },
  {
    id: 'scenario-nested-atomic',
    name: 'Nested atomic and savepoints',
    teaches:
      'Only the outermost atomic() is a real transaction. Everything inside it is a savepoint, so an inner block can fail and roll back to its own savepoint while the outer block still commits.',
    python: 'with transaction.atomic(): ... with transaction.atomic(): ...',
    build() {
      const connection = createConnection()
      const Category = managerFor('Category', connection)

      connection.atomic(() => {
        Category.create({ name: 'Desks', slug: 'desks' })
        try {
          connection.atomic(() => {
            Category.create({ name: 'Lamps', slug: 'lamps' })
            throw new Error('the inner block fails')
          })
        } catch {
          // Caught, exactly as a try/except around an inner atomic does.
        }
      })

      const stages = connection.queries.map((query, index) =>
        ormStage(
          `txn-${index}`,
          query.sql.startsWith('INSERT') ? ORM_SLOT.gate : ORM_SLOT.airlock,
          query.sql.split(' ')[0] ?? query.sql,
          query.sql.length > 48 ? `${query.sql.slice(0, 45)}…` : query.sql,
          true,
          {
            sql: query.sql,
            note: query.sql.startsWith('ROLLBACK TO')
              ? 'Back to the savepoint. The insert above never happened — but the outer transaction is untouched and still going.'
              : query.sql === 'COMMIT'
                ? 'The outer block commits. Everything before the savepoint is durable; everything inside it is gone.'
                : 'Inside the airlock.',
          },
        ),
      )

      return scenarioTrace('nested atomic · outer committed', stages, connection)
    },
  },
  {
    id: 'scenario-cascade-delete',
    name: 'Deleting one row takes the block',
    teaches:
      'Collector surveys every relation pointing at the row before a single DELETE is issued. The children go first, in one bulk statement keyed on the parent — and because nothing cascades on from them, they are never even fetched.',
    python: 'order.delete()',
    build() {
      const connection = createConnection()
      const [order] = managerFor('Order', connection).all().toArray()
      connection.reset()
      order!.delete()

      const stages = connection.queries.map((query, index) =>
        ormStage(
          `del-${index}`,
          query.sql.startsWith('DELETE') ? ORM_SLOT.collector : ORM_SLOT.airlock,
          query.sql.split(' ')[0] ?? query.sql,
          query.sql.length > 48 ? `${query.sql.slice(0, 45)}…` : query.sql,
          true,
          {
            sql: query.sql,
            note: query.sql.includes('store_orderitem')
              ? 'The children, first, and in bulk. can_fast_delete() decided they never needed loading: nothing cascades on from an OrderItem and no receiver wants one in hand.'
              : query.sql.includes('store_order')
                ? 'Only now the row you actually asked to delete.'
                : 'The whole demolition is one transaction. A half-finished cascade would leave orphans.',
          },
        ),
      )

      return scenarioTrace('cascade · children first', stages, connection)
    },
  },
  {
    id: 'scenario-protect',
    name: 'PROTECT refuses the delete',
    teaches:
      'Category.products is PROTECT, so the survey finds a Product pointing at the Category and stops. Nothing is deleted — and it is the survey, not a failed DELETE, that catches it.',
    python: 'category.delete()',
    build() {
      const connection = createConnection()
      const [category] = managerFor('Category', connection).all().toArray()
      connection.reset()

      let error = ''
      try {
        category!.delete()
      } catch (raised) {
        error = raised instanceof Error ? raised.message : String(raised)
      }

      const stages: TraceStage[] = [
        ormStage('ask', ORM_SLOT.collector, 'Model.delete', 'category.delete()', false, {
          python: 'category.delete()',
          note: 'Nothing has happened yet. Collector has to find out what points at this row first.',
        }),
        ...connection.queries.map((query, index) =>
          ormStage(`survey-${index}`, ORM_SLOT.collector, 'Collector.collect', 'Survey', true, {
            sql: query.sql,
            note: 'Looking for anything that points at this row, before touching it.',
          }),
        ),
      ]
      stages.push(
        ormStage('refused', ORM_SLOT.collector, 'ProtectedError', 'Refused', true, {
          error,
          note: 'No DELETE was ever issued. PROTECT is enforced by Django here, in the collector, not by the database.',
        }),
      )

      return scenarioTrace('PROTECT · nothing deleted', stages, connection)
    },
  },
  {
    id: 'scenario-signals',
    name: 'Signals run in-band',
    teaches:
      'post_save receivers are not background jobs. They run synchronously, inside the open transaction, and the commit waits for every one of them.',
    python: '@receiver(post_save, sender=Order)',
    build() {
      const postSave = createSignal('post_save')
      postSave.connect(() => {}, { dispatchUid: 'send_confirmation_email' })
      const { journal } = saveInsideAtomic('Order', {
        preSave: createSignal('pre_save'),
        postSave,
      })
      const stages = journal.map((entry, index) =>
        stage(
          `j-${index}`,
          entry.startsWith('receiver') || entry.endsWith('_save')
            ? 'signals-tower'
            : 'orm-district',
          entry.startsWith('receiver') ? 'Signal.send' : entry,
          entry,
          true,
          {
            note: entry.startsWith('receiver')
              ? 'Running right here, in the request thread, with the transaction still open. Slow work in a receiver holds the transaction open.'
              : 'Inside the atomic block.',
          },
          { kind: entry.startsWith('receiver') ? 'view' : 'orm', slot: ORM_SLOT.gate },
        ),
      )
      return {
        method: 'SCENARIO',
        path: 'signals · receivers before COMMIT',
        stages,
        activeIndex: -1,
      }
    },
  },
  {
    id: 'scenario-missing-migration',
    name: 'The migration you forgot',
    teaches:
      'makemigrations compares two states and never the database, so a model change with no migration is invisible until a query reaches for a column that is not there.',
    python: 'python manage.py makemigrations  # not run',
    build() {
      const operations = detectChanges(APPLIED_STATE, MODEL_STATE)
      const stages: TraceStage[] = [
        stage('diff', 'migrations-yard', 'MigrationAutodetector', 'The diff', true, {
          pending: operations
            .map((op) => ('field' in op ? `${op.kind} ${op.model}.${op.field}` : `${op.kind} ${op.model}`))
            .join(', '),
          note: 'These operations exist in your models and in no migration file. Nothing has told the database about them.',
        }),
        stage('query', 'orm-district', 'CursorWrapper.execute', 'The query', true, {
          sql: 'SELECT "store_product"."stock" FROM "store_product"',
          note: 'The ORM builds SQL from the models, so it asks for a column the table does not have.',
        }, { kind: 'orm', slot: ORM_SLOT.gate }),
        stage('boom', 'harbor-wall', 'ProgrammingError', 'no such column', true, {
          error: 'column store_product.stock does not exist',
          note: 'The failure surfaces at the waterline, a long way from the model change that caused it.',
        }),
      ]
      return {
        method: 'SCENARIO',
        path: `missing migration · ${operations.length} unapplied`,
        stages,
        activeIndex: -1,
      }
    },
  },
  {
    id: 'scenario-invalid-form',
    name: 'The invalid form: the field that is not there',
    district: 'validation-hall',
    teaches:
      'A field that fails validation is deleted from cleaned_data, not left empty. cleaned_data["quantity"] raises KeyError rather than returning None — and every field is still attempted, so the errors arrive together rather than one at a time.',
    python: "CheckoutForm(data={'email': 'ada@example.com', 'quantity': 'two', 'address': ''})",
    build() {
      /*
       * Two failures on purpose, of different kinds. `quantity` fails in
       * `to_python` — "two" is not an integer — and `address` fails in `validate`
       * because it is required and empty. Both are dropped from cleaned_data, and
       * `full_clean` reports both rather than stopping at the first.
       */
      const form = createForm(CHECKOUT_FORM, {
        email: 'ada@example.com',
        quantity: 'two',
        address: '',
      })
      const snapshot = snapshotOf(CHECKOUT_FORM, form)
      const missing = snapshot.fields.filter((name) => !snapshot.cleaned.includes(name))

      const stages: TraceStage[] = form.stations.map((station, slot) => ({
        id: `invalid-${station}`,
        district: 'validation-hall' as const,
        symbol: `Form.${station}`,
        label: station,
        kind: 'view' as const,
        direction: 'inbound' as const,
        slot,
        acts: true,
        detail: {
          errors: JSON.stringify(form.errors),
          cleaned_data: JSON.stringify(form.cleanedData),
          absent: missing.join(', '),
          note:
            station === '_clean_fields'
              ? 'Every field was attempted. The two that failed are gone from cleaned_data — not null, gone — so reading them raises KeyError.'
              : station === '_clean_form'
                ? 'clean() still runs, and it has to cope with the keys the field stage removed. This is where cross-field rules break if they assume a field is present.'
                : 'A no-op on a plain Form. It runs whether or not anything failed.',
        },
        form: snapshot,
      }))

      stages.push({
        id: 'invalid-is-valid',
        district: 'validation-hall',
        symbol: 'Form.is_valid',
        label: 'invalid',
        kind: 'view',
        direction: 'inbound',
        slot: 2,
        acts: true,
        detail: {
          is_valid: 'False',
          errors: Object.keys(form.errors).join(', '),
          note: 'is_valid() is is_bound and not errors. Touching errors is what ran full_clean in the first place.',
        },
        form: snapshot,
      })

      return {
        method: 'SCENARIO',
        path: `invalid form · ${missing.length} fields absent`,
        stages,
        activeIndex: -1,
      }
    },
  },
]

export const ALL_SCENARIOS: readonly Scenario[] = [...SCENARIOS, ...FAILURES]

export const lookupScenario = (id: string): Scenario | undefined =>
  ALL_SCENARIOS.find((scenario) => scenario.id === id)
