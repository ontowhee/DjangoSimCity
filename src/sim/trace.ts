import { ORM_SLOT, type TraceStage, type TraceState } from '../core/types'
import { MIDDLEWARE } from './middleware'
import { createConnection, managerFor, type Connection, type QuerySet } from './orm'
import { attachUser, createSession } from './auth'
import { CHECKOUT_FORM, CHECKOUT_PAYLOAD, createForm, snapshotOf } from './forms'
import { createSignal, saveInsideAtomic } from './signals'
import { TEMPLATES, createEngine } from './templates'
import { defaultSettings, type Settings } from './settings'
import { formatKwargs, resolve } from './urlconf'

/**
 * `close_old_connections`, connected to `request_started` and
 * `request_finished` in `django/db/__init__.py`.
 *
 * It fires on every request either way. Whether it *does* anything is
 * CONN_MAX_AGE: at 0 the connection is closed and the next request opens a
 * new one; above 0 the same connection is reused until it ages out.
 */
function connectionLifecycle(when: 'started' | 'finished', settings: Settings): TraceStage {
  const closes = settings.CONN_MAX_AGE === 0
  return {
    id: `conn-${when}`,
    district: 'orm-district',
    symbol: 'close_old_connections',
    label: closes ? 'Close the connection' : 'Keep the connection',
    kind: 'orm',
    direction: when === 'started' ? 'inbound' : 'outbound',
    slot: ORM_SLOT.gate,
    acts: closes,
    detail: {
      signal: when === 'started' ? 'request_started' : 'request_finished',
      CONN_MAX_AGE: String(settings.CONN_MAX_AGE),
      note: closes
        ? 'CONN_MAX_AGE is 0, so the connection is closed. Every request pays to open a new one — the default, and the thing persistent connections exist to avoid.'
        : `CONN_MAX_AGE is ${settings.CONN_MAX_AGE}, so the signal fires and the connection is left open for the next request.`,
    },
  }
}

/** `BaseHandler.make_view_atomic` — the dome over View Quarter. */
function viewAtomic(open: boolean): TraceStage {
  return {
    id: open ? 'atomic-open' : 'atomic-close',
    district: 'view-quarter',
    symbol: 'BaseHandler.make_view_atomic',
    label: open ? 'BEGIN around the view' : 'COMMIT',
    kind: 'view',
    direction: open ? 'inbound' : 'outbound',
    acts: true,
    detail: {
      "DATABASES['default']['ATOMIC_REQUESTS']": 'True',
      note: open
        ? 'The view itself is wrapped in a transaction, so every query it makes — and every query the template makes afterwards — happens inside one block.'
        : 'The block closes only once the response has been built. A template that queries is still inside the transaction.',
    },
  }
}

/** Which template each view renders. */
const VIEW_TEMPLATES: Readonly<Record<string, string>> = {
  product_detail: 'store/product_detail.html',
  storefront: 'store/storefront.html',
  category_detail: 'store/storefront.html',
}

const STATION_NOTES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  _clean_fields: {
    order: 'to_python → validate → run_validators → clean_<fieldname>',
    note: 'Every field is attempted. A field that fails is deleted from cleaned_data rather than left empty, and the errors are collected rather than stopped at.',
  },
  _clean_form: {
    note: "Calls the form's own clean(), for rules spanning several fields. Its errors land under __all__ rather than on any one field.",
  },
  _post_clean: {
    note: 'A no-op on a plain Form. On a ModelForm this is where model validation happens — after clean(), which surprises people.',
  },
}

/**
 * What each view actually asks the database for.
 *
 * Exported so the Ground Truth panel can compile exactly these and compare
 * them, statement for statement, with what real Django compiles. A query the
 * city shows but never checks is a claim nobody verified.
 */
export const VIEW_QUERIES: Readonly<
  Record<string, { python: string; build: (connection: Connection) => QuerySet }>
> = {
  product_detail: {
    python: "Product.objects.filter(slug='aeron-chair')",
    build: (connection) =>
      managerFor('Product', connection).all().filter({ slug: 'aeron-chair' }),
  },
  storefront: {
    python: "Product.objects.select_related('category').order_by('name')",
    build: (connection) =>
      managerFor('Product', connection).all().selectRelated('category').orderBy('name'),
  },
  category_detail: {
    // A lookup that spans a relation, so the default city has a join in it.
    // `category__slug` is two steps: setup_joins() walks to store_category
    // and the condition lands on that table, not on store_product.
    python: "Product.objects.filter(category__slug='seating')",
    build: (connection) =>
      managerFor('Product', connection).all().filter({ category__slug: 'seating' }),
  },
}

/**
 * Builds the journey of one request through the city.
 *
 * The shape of this list is the lesson: in through the arches in MIDDLEWARE
 * order, resolve, run the view, then back out through the same arches in
 * reverse. `BaseHandler.load_middleware()` builds that nesting once at
 * startup by wrapping each middleware around the previous handler.
 *
 * Pure and deterministic — no clock, no randomness. A trace that varied
 * between runs could not be tested, taught, or trusted.
 */
export function traceRequest(
  method: string,
  path: string,
  settings: Settings = defaultSettings(),
): TraceState {
  const match = resolve(path)
  const stages: TraceStage[] = []

  stages.push({
    id: 'gateway-in',
    district: 'gateway',
    symbol: 'WSGIHandler.__call__',
    label: 'Request enters',
    kind: 'entry',
    direction: 'inbound',
    acts: true,
    detail: {
      'request.method': method,
      'request.path': path,
      note: 'The raw WSGI environ dict becomes a WSGIRequest object. request.user does not exist yet.',
    },
  })

  // `close_old_connections` is connected to request_started, so it runs
  // before any middleware does. At CONN_MAX_AGE 0 it actually closes.
  stages.push(connectionLifecycle('started', settings))

  MIDDLEWARE.forEach((entry, slot) => {
    stages.push({
      id: `mw-in-${slot}`,
      district: 'middleware-row',
      symbol: entry.name,
      label: entry.label,
      kind: 'traversal',
      direction: 'inbound',
      slot,
      acts: entry.processRequest,
      detail: {
        MIDDLEWARE: entry.path,
        'process_request': entry.processRequest ? entry.inbound : 'not defined',
      },
    })
  })

  stages.push({
    id: 'resolve',
    district: 'resolver-junction',
    symbol: 'URLResolver.resolve',
    label: 'Match a URL',
    kind: 'resolve',
    direction: 'inbound',
    acts: true,
    detail: {
      route: match.route,
      url_name: match.url_name,
      kwargs: formatKwargs(match.kwargs),
      func: match.func,
      tried: match.tried.map((route) => route || "''").join(' → '),
    },
  })

  // The side-doors fire after the resolver has matched but before the view
  // runs. They are not part of the main flow, and the city says so.
  MIDDLEWARE.forEach((entry, slot) => {
    if (!entry.processView) return
    stages.push({
      id: `mw-view-${slot}`,
      district: 'middleware-row',
      symbol: `${entry.name}.process_view`,
      label: `${entry.label} check`,
      kind: 'hook',
      direction: 'inbound',
      slot,
      acts: true,
      hook: 'process_view',
      detail: {
        note: 'Collected into BaseHandler._view_middleware at startup, and called with the view and its arguments.',
        view: match.func,
        kwargs: formatKwargs(match.kwargs),
      },
    })
  })

  // ATOMIC_REQUESTS wraps the *view*, so the dome closes over View Quarter
  // before the view body runs and does not lift until the response is built.
  if (settings.ATOMIC_REQUESTS) stages.push(viewAtomic(true))

  stages.push({
    id: 'view',
    district: 'view-quarter',
    symbol: match.func,
    label: 'Your code',
    kind: 'view',
    direction: 'inbound',
    acts: true,
    detail: {
      func: match.func,
      kwargs: formatKwargs(match.kwargs),
      note: 'The smallest building on the Boulevard, and the only part you wrote.',
    },
  })

  // The view dispatches south to the ORM and waits. This is where the
  // request stops being about HTTP and starts being about data.
  const work = VIEW_QUERIES[match.func]
  if (work) {
    const connection = createConnection()
    const query = work.build(connection)

    // Built once, up front: the Query and its SQL exist before anything is
    // sent, and every stage below reports the same one.
    const plan = query.plan()
    const compiled = query.query()
    const aliases = plan.aliases.map((alias) => ({
      alias: alias.alias,
      table: alias.table,
      join: alias.join,
      parentAlias: alias.parentAlias,
      parentColumn: alias.parentColumn,
    }))
    const params = compiled.params.map((value) => JSON.stringify(value))

    stages.push({
      id: 'orm-manager',
      district: 'orm-district',
      symbol: 'BaseManager.get_queryset',
      label: 'Ask the Manager',
      kind: 'orm',
      direction: 'inbound',
      slot: ORM_SLOT.manager,
      acts: false,
      detail: {
        python: work.python.split('.').slice(0, 2).join('.'),
        note: 'Product.objects is a Manager, not a QuerySet. get_queryset() hands back a brand new QuerySet every time it is touched, so nothing another view did can leak into this one.',
      },
    })

    stages.push({
      id: 'orm-build',
      district: 'orm-district',
      symbol: 'QuerySet._chain',
      label: 'Build a query',
      kind: 'orm',
      direction: 'inbound',
      slot: ORM_SLOT.yard,
      // Nothing happens here. That is the entire point of the stop.
      acts: false,
      detail: {
        python: work.python,
        _result_cache: 'None',
        note: 'Chaining clones and returns. No SQL has been sent, and none will be until something asks for the rows.',
      },
    })

    stages.push({
      id: 'orm-assemble',
      district: 'orm-district',
      symbol: 'Query.add_q',
      label: 'Resolve the lookups',
      kind: 'orm',
      direction: 'inbound',
      slot: ORM_SLOT.assembly,
      // Still nothing leaves. Resolving a lookup builds a tree; it does not
      // send anything.
      acts: false,
      detail: {
        note: 'solve_lookup_type splits each keyword into a path and a lookup, setup_joins walks the path adding one alias_map entry per table, and build_lookup puts the condition on the table it belongs to.',
        alias_map: aliases
          .map((alias) => `${alias.alias} (${alias.join.toLowerCase()})`)
          .join(', '),
        tables: String(aliases.length),
      },
      orm: {
        compiler: plan.compiler,
        resultCache: null,
        aliases,
        sql: '',
        params: [],
        queries: connection.queries.length,
      },
    })

    stages.push({
      id: 'orm-compile',
      district: 'orm-district',
      symbol: 'SQLCompiler.as_sql',
      label: 'Cast to SQL',
      kind: 'orm',
      direction: 'inbound',
      slot: ORM_SLOT.compiler,
      acts: true,
      detail: {
        compiler: plan.compiler,
        // alias_map, printed. The first use of a table is aliased to the
        // table's own name; a repeat would become T2.
        alias_map: aliases
          .map((alias) => `${alias.alias} (${alias.join.toLowerCase()})`)
          .join(', '),
        sql: compiled.sql,
        // Parameters travel in their own sealed channel. That separation is
        // what makes Django SQL-injection-resistant.
        params: `[${params.join(', ')}]`,
      },
      orm: {
        compiler: plan.compiler,
        resultCache: null,
        aliases,
        sql: compiled.sql,
        params,
        queries: connection.queries.length,
      },
    })

    const rows = query.toArray()
    stages.push({
      id: 'orm-execute',
      district: 'orm-district',
      symbol: 'QuerySet._fetch_all',
      label: 'Cross to the database',
      kind: 'orm',
      direction: 'inbound',
      slot: ORM_SLOT.gate,
      acts: true,
      detail: {
        note: 'CursorWrapper.execute sends the SQL past the Harbor Wall. _result_cache fills, and a second pass over this QuerySet costs nothing.',
        rows: String(rows.length),
        'connection.queries': String(connection.queries.length),
      },
      orm: {
        compiler: plan.compiler,
        resultCache: rows.length,
        aliases,
        sql: compiled.sql,
        params,
        queries: connection.queries.length,
      },
    })
  }

  // A write path goes through Validation Hall before the view does anything.
  if (method === 'POST') {
    const form = createForm(CHECKOUT_FORM, CHECKOUT_PAYLOAD)
    const ok = form.isValid()
    // Carried on every station so Validation Hall's racks show the same form the
    // stage list is describing, rather than one of their own choosing.
    const snapshot = snapshotOf(CHECKOUT_FORM, form)

    form.stations.forEach((station, slot) => {
      stages.push({
        id: `clean-${station}`,
        district: 'validation-hall',
        symbol: `Form.${station}`,
        label: station,
        kind: 'view',
        direction: 'inbound',
        slot,
        acts: true,
        detail: STATION_NOTES[station] ?? {},
        form: snapshot,
      })
    })

    stages.push({
      id: 'is-valid',
      district: 'validation-hall',
      symbol: 'Form.is_valid',
      form: snapshot,
      label: ok ? 'valid' : 'invalid',
      kind: 'view',
      direction: 'inbound',
      slot: 2,
      acts: true,
      detail: {
        cleaned_data: JSON.stringify(form.cleanedData),
        note: 'is_valid() is `self.is_bound and not self.errors`, and touching .errors is what ran everything above.',
      },
    })
  }

  // A save, with signals firing where Django actually fires them.
  if (method === 'POST') {
    const preSave = createSignal('pre_save')
    const postSave = createSignal('post_save')
    postSave.connect(() => {}, { dispatchUid: 'send_confirmation_email' })
    const { journal } = saveInsideAtomic('Order', { preSave, postSave })

    stages.push({
      id: 'atomic',
      district: 'orm-district',
      symbol: 'transaction.atomic',
      label: 'BEGIN',
      kind: 'orm',
      direction: 'inbound',
      slot: 2,
      acts: true,
      detail: {
        note: 'The outermost atomic block is a real BEGIN. Nested ones become SAVEPOINTs.',
        journal: journal.join(' → '),
      },
    })

    stages.push({
      id: 'post-save',
      district: 'signals-tower',
      symbol: 'post_save.send',
      label: 'post_save',
      kind: 'view',
      direction: 'inbound',
      acts: true,
      detail: {
        receivers: 'send_confirmation_email',
        note: 'Receivers are not background jobs. They run synchronously, inside this transaction, and the request waits for every one of them — so slow work here holds the transaction open.',
      },
    })
  }

  // Rendering. Compilation happens once per template, ever.
  const templateName = VIEW_TEMPLATES[match.func]
  if (templateName) {
    const engine = createEngine(TEMPLATES)
    const before = engine.compilations
    const template = engine.getTemplate(templateName)

    stages.push({
      id: 'template-compile',
      district: 'template-works',
      symbol: 'Template.compile_nodelist',
      label: 'Compile once',
      kind: 'view',
      direction: 'inbound',
      slot: 1,
      acts: engine.compilations > before,
      detail: {
        template: templateName,
        note: 'Lexer.tokenize splits the source into Tokens, Parser.parse builds a NodeList. Cached afterwards: the next request reuses this.',
        compilations: String(engine.compilations),
      },
    })

    // The template asks whether the user is logged in, and the hollow
    // SimpleLazyObject fills in — from the database, mid-render.
    const authConnection = createConnection()
    const authed = attachUser({ session: createSession() }, authConnection)
    authed.user.get()

    stages.push({
      id: 'lazy-user',
      district: 'auth-precinct',
      symbol: 'SimpleLazyObject',
      label: 'user.is_authenticated',
      kind: 'view',
      direction: 'inbound',
      acts: true,
      detail: {
        note: 'request.user has been a hollow shell since arch 5. The template touching it is what fires get_user() — which is why a page that only reads still queries.',
        sql: authConnection.queries[0]?.sql ?? '',
        'connection.queries': String(authConnection.queries.length),
      },
    })

    const output = template.render({
      product: { name: 'Aeron Chair', price: '1395.00' },
      related: [{ name: 'Stool' }],
    })

    stages.push({
      id: 'template-render',
      district: 'template-works',
      symbol: 'NodeList.render',
      label: 'Render',
      kind: 'view',
      direction: 'inbound',
      slot: 2,
      acts: true,
      detail: {
        resolved: template.resolutions.join(', '),
        note: 'Each VariableNode reaches back into the Context. A reach-back that lands on a relation inside a loop is where an N+1 begins.',
        bytes: String(output.length),
      },
    })
  }

  // Back out through the same arches, backwards.
  ;[...MIDDLEWARE].forEach((_, index) => {
    const slot = MIDDLEWARE.length - 1 - index
    const entry = MIDDLEWARE[slot]!
    stages.push({
      id: `mw-out-${slot}`,
      district: 'middleware-row',
      symbol: entry.name,
      label: entry.label,
      kind: 'traversal',
      direction: 'outbound',
      slot,
      acts: entry.processResponse,
      detail: {
        MIDDLEWARE: entry.path,
        'process_response': entry.processResponse
          ? entry.outbound
          : 'not defined — the response passes through and nothing happens',
      },
    })
  })

  if (settings.ATOMIC_REQUESTS) stages.push(viewAtomic(false))
  stages.push(connectionLifecycle('finished', settings))

  stages.push({
    id: 'gateway-out',
    district: 'gateway',
    symbol: 'WSGIHandler.__call__',
    label: 'Response leaves',
    kind: 'exit',
    direction: 'outbound',
    acts: true,
    detail: {
      note: 'start_response is called with the status and headers, and the body is handed back to the server.',
    },
  })

  return {
    method,
    path,
    stages,
    // -1: the request has not entered the city yet.
    activeIndex: -1,
  }
}
