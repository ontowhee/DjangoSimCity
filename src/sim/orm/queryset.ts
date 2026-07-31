import { asSql, getCompiler, type CompiledQuery, type Plan } from './compiler'
import type { Connection } from './connection'
import {
  AliasMap,
  Q as buildQ,
  addQ,
  andQ,
  isQNode,
  notQ,
  orQ,
  setupJoins,
  type OrderSpec,
  type QNode,
  type IterableClass,
  type Query,
  type ResolvedNode,
  type Slice,
} from './query'
import { hydrate, runPlan } from './store'
import {
  FIXTURES,
  MODELS,
  incomingRelations,
  reverseRelation,
  type ModelName,
  type Row,
  type Value,
} from './schema'

/**
 * `QuerySet` and `Manager`. Two different things, and Django says so.
 *
 * `Product.objects` is a Manager. `Product.objects.all()` is a QuerySet. The
 * Manager exists to hand out fresh QuerySets — `BaseManager.get_queryset()`
 * builds a new one every time, which is why one view's filtering cannot leak
 * into another's. See SPEC.md §3.6.1.
 */

export interface Instance {
  readonly model: ModelName
  readonly fields: Row
  /**
   * `order.customer`. Fires a query unless select_related already fetched it,
   * or unless this instance has followed the same relation before.
   */
  related(name: string): Instance
  /**
   * `order.items` — the reverse accessor, which is a *Manager*. Calling it
   * gives a fresh QuerySet filtered to this row.
   */
  reverse(name: string): QuerySet
  /**
   * Reading a field. Free if it was loaded; one query if `only()` or
   * `defer()` left it behind, which is `DeferredAttribute.__get__`.
   */
  get(field: string): Value
  /** Columns this instance does not have, because they were not selected. */
  readonly deferred: readonly string[]
  /**
   * `Model.save()` → `save_base()` → `_do_update()`, compiled by
   * `SQLUpdateCompiler`. `update_fields` narrows the SET list.
   */
  save(options?: { updateFields?: readonly string[] }): void
  /** `Model.delete()` — a `Collector` survey, then the deletes it worked out. */
  delete(): void
}

/** A Q builder bound to a model, so `.or()` reads the way Django's `|` does. */
export interface QBuilder {
  readonly node: QNode
  or(other: QBuilder): QBuilder
  and(other: QBuilder): QBuilder
  not(): QBuilder
}

/** What `values()` and `values_list()` return: not models, and not a QuerySet. */
export interface ValuesQuerySet<T> {
  readonly iterableClass: IterableClass
  plan(): Plan
  query(): CompiledQuery
  toArray(): readonly T[]
  [Symbol.iterator](): Iterator<T>
}

export interface QuerySet {
  filter(conditions: Readonly<Record<string, unknown>> | QBuilder): QuerySet
  exclude(conditions: Readonly<Record<string, unknown>> | QBuilder): QuerySet
  orderBy(...fields: readonly string[]): QuerySet
  selectRelated(...names: readonly string[]): QuerySet
  prefetchRelated(...names: readonly string[]): QuerySet
  /** `only()` — load these columns and leave the rest behind. pk always comes. */
  only(...fields: readonly string[]): QuerySet
  /** `defer()` — load everything except these. */
  defer(...fields: readonly string[]): QuerySet
  values(...fields: readonly string[]): ValuesQuerySet<Row>
  valuesList(fields: readonly string[], options?: { flat?: boolean }): ValuesQuerySet<never>
  readonly iterableClass: IterableClass
  /** `qs[low:high]` — a boundary, not a step. Filtering after it raises. */
  slice(low: number, high: number): QuerySet
  /** `select_for_update()` — a held row lock. Requires an atomic block. */
  selectForUpdate(options?: { nowait?: boolean; skipLocked?: boolean }): QuerySet

  /** None until evaluated — exactly like `QuerySet._result_cache`. */
  readonly resultCache: readonly Instance[] | null
  /** The `Query` object the compiler walks. Building it runs nothing. */
  plan(): Plan
  /** `SQLCompiler.as_sql()`. Compiling is not running. */
  query(): CompiledQuery
  /** The positional tuples a cursor returns, before any model is built. */
  cursorRows(): readonly (readonly Value[])[]

  toArray(): readonly Instance[]
  count(): number
  exists(): boolean
  first(): Instance | null
  [Symbol.iterator](): Iterator<Instance>
}

export interface Manager {
  readonly model: ModelName
  /** `BaseManager.get_queryset()` — a new QuerySet, every time. */
  all(): QuerySet
  /** `Manager.create()` — build it, save it, hand it back with its new pk. */
  create(fields: Readonly<Record<string, Value>>): Instance
  Q(conditions: Readonly<Record<string, unknown>>): QBuilder
  /** `ManagerDescriptor.__get__` refuses to work through an instance. */
  objectsVia(instance: Instance): never
}

/** What a QuerySet holds before anything is resolved against the schema. */
interface QuerySetState {
  readonly model: ModelName
  readonly filters: readonly QNode[]
  readonly ordering: readonly string[]
  readonly related: readonly string[]
  readonly prefetch: readonly string[]
  readonly slice: Slice | null
  readonly iterableClass: IterableClass
  /** Narrowed column list from values(), only() or defer(). */
  readonly selectFields: readonly string[] | null
  readonly forUpdate: { nowait: boolean; skipLocked: boolean } | null
}

const BLANK: Omit<QuerySetState, 'model'> = {
  filters: [],
  ordering: [],
  related: [],
  prefetch: [],
  slice: null,
  iterableClass: 'ModelIterable',
  selectFields: null,
  forUpdate: null,
}

function makeQ(node: QNode): QBuilder {
  return {
    node,
    or: (other) => makeQ(orQ(node, other.node)),
    and: (other) => makeQ(andQ(node, other.node)),
    not: () => makeQ(notQ(node)),
  }
}

const asNode = (input: Readonly<Record<string, unknown>> | QBuilder): QNode =>
  'node' in input && isQNode((input as QBuilder).node) ? (input as QBuilder).node : buildQ(input as Record<string, unknown>)

/** Resolves the state into a `Query`: joins created, conditions placed. */
function buildQuery(state: QuerySetState, aggregate: 'count' | 'exists' | null): Query {
  const aliases = new AliasMap(state.model)
  const where: ResolvedNode[] = state.filters.map((node) => addQ(aliases, state.model, node))

  // select_related's joins are made after the filters', so a table already
  // joined for a filter is reused rather than aliased a second time.
  for (const name of state.related) {
    const fk = MODELS[state.model].foreignKeys[name]
    if (!fk) {
      // A JOIN across a reverse relation would multiply the parent rows, so
      // select_related refuses it. Django raises here — while the Query is
      // being built for execution, not when select_related() was called.
      const choices = Object.keys(MODELS[state.model].foreignKeys).join(', ')
      throw new Error(
        `Invalid field name(s) given in select_related: '${name}'. Choices are: ${choices}`,
      )
    }
    aliases.join(aliases.baseAlias(), fk.column, fk.model)
  }

  const ordering: OrderSpec[] = state.ordering.map((field) => {
    const descending = field.startsWith('-')
    const path = (descending ? field.slice(1) : field).split('__')
    const { alias, column } = setupJoins(aliases, state.model, path)
    return { alias, column, descending }
  })

  return {
    model: state.model,
    aliases: aliases.list(),
    where,
    selectRelated: state.related,
    ordering,
    slice: state.slice,
    aggregate,
    params: [],
    iterableClass: state.iterableClass,
    selectFields: state.selectFields,
    forUpdate: state.forUpdate,
  }
}

/**
 * `SQLInsertCompiler.as_sql()` — verified against Django 6.0.7 on sqlite3,
 * including the RETURNING clause that hands the new primary key back.
 */
function insertSql(model: ModelName, fields: Readonly<Record<string, Value>>): {
  readonly compiled: CompiledQuery
  readonly columns: readonly string[]
} {
  const meta = MODELS[model]
  const columns = meta.fields.filter((column) => column !== 'id' && column in fields)
  return {
    columns,
    compiled: {
      sql:
        `INSERT INTO "${meta.table}" (${columns.map((c) => `"${c}"`).join(', ')}) ` +
        `VALUES (${columns.map(() => '%s').join(', ')}) ` +
        `RETURNING "${meta.table}"."id"`,
      params: columns.map((column) => fields[column] ?? null),
    },
  }
}

/** `SQLUpdateCompiler.as_sql()`. `update_fields` narrows the SET list. */
function updateSql(
  model: ModelName,
  fields: Row,
  updateFields?: readonly string[],
): CompiledQuery {
  const meta = MODELS[model]
  const columns = meta.fields.filter(
    (column) => column !== 'id' && (updateFields ? updateFields.includes(column) : true),
  )
  return {
    sql:
      `UPDATE "${meta.table}" SET ${columns.map((c) => `"${c}" = %s`).join(', ')} ` +
      `WHERE "${meta.table}"."id" = %s`,
    params: [...columns.map((column) => fields[column] ?? null), fields.id ?? null],
  }
}

/**
 * `django.db.models.deletion.Collector` — survey the whole block, then act.
 *
 * `collect()` walks every relation pointing at the row *before* a single
 * DELETE is issued, because it has to know what will cascade, what will be
 * nulled, and what will refuse. That is why deleting one row can take out a
 * table you had forgotten about, and why PROTECT can stop it dead.
 */
interface Doomed {
  readonly model: ModelName
  readonly ids: readonly Value[]
  readonly column: string
}

/**
 * `Collector.can_fast_delete()` — may these children go without being read?
 *
 * They may when nothing cascades on from them, because then there is nothing
 * further to survey and no instance anyone needs in hand. Django then issues
 * one bulk DELETE keyed on the parent and never fetches a row. Connect a
 * pre_delete or post_delete receiver and it cannot: the receivers are handed
 * the instances, so the instances have to be fetched first.
 */
function canFastDelete(model: ModelName): boolean {
  return incomingRelations(model).length === 0
}

function collect(
  model: ModelName,
  ids: readonly Value[],
  connection: Connection,
  parentColumn = 'id',
): readonly Doomed[] {
  const doomed: Doomed[] = []

  for (const incoming of incomingRelations(model)) {
    if (incoming.onDelete === 'DO_NOTHING') continue

    if (incoming.onDelete === 'PROTECT' || incoming.onDelete === 'RESTRICT') {
      // It has to look, because it has to name what stopped it.
      const blockers = createQuerySet(
        {
          ...BLANK,
          model: incoming.model,
          filters: [buildQ({ [`${incoming.column}__in`]: ids })],
          selectFields: ['id'],
        },
        connection,
      ).toArray()
      if (blockers.length === 0) continue

      throw new Error(
        `Cannot delete some instances of model '${model}' because they are referenced ` +
          `through protected foreign keys: '${incoming.model}.${incoming.field}'.`,
      )
    }

    if (canFastDelete(incoming.model)) {
      // No SELECT at all: one DELETE keyed on the parent.
      doomed.push({ model: incoming.model, ids, column: incoming.column })
      continue
    }

    const children = createQuerySet(
      {
        ...BLANK,
        model: incoming.model,
        filters: [buildQ({ [`${incoming.column}__in`]: ids })],
        selectFields: ['id'],
      },
      connection,
    ).toArray()
    if (children.length === 0) continue

    const childIds = children.map((child) => child.fields.id ?? null)
    doomed.push(...collect(incoming.model, childIds, connection))
  }

  doomed.push({ model, ids, column: parentColumn })
  return doomed
}

const planOf = (state: QuerySetState, aggregate: 'count' | 'exists' | null = null): Plan =>
  getCompiler(buildQuery(state, aggregate))

function createInstance(
  model: ModelName,
  fields: Row,
  connection: Connection,
  eager: Readonly<Record<string, Row>> = {},
  prefetched?: ReadonlyMap<string, readonly Row[]>,
): Instance {
  const cache = new Map<string, Instance>()
  for (const [name, row] of Object.entries(eager)) {
    cache.set(name, createInstance(MODELS[model].foreignKeys[name]!.model, row, connection))
  }

  // Anything the select list left behind. Touching one of these is what
  // DeferredAttribute.__get__ turns into another query.
  const loaded: Record<string, Value> = { ...fields }
  const deferred = MODELS[model].fields.filter((column) => !(column in loaded))

  return {
    model,
    fields,
    deferred,

    get(field) {
      if (field in loaded) return loaded[field] ?? null
      if (!MODELS[model].fields.includes(field)) {
        throw new Error(`${model} has no field '${field}'`)
      }

      // `DeferredAttribute.__get__`: go back for the one column, by pk. In a
      // loop this is a second N+1, and nobody expects this one.
      const [row] = createQuerySet(
        {
          ...BLANK,
          model,
          filters: [buildQ({ id: loaded.id ?? null })],
          selectFields: ['id', field],
        },
        connection,
      ).toArray()
      const value = row?.fields[field] ?? null
      loaded[field] = value
      return value
    },

    related(name) {
      const cached = cache.get(name)
      if (cached) return cached

      const fk = MODELS[model].foreignKeys[name]
      if (!fk) throw new Error(`${model} has no foreign key '${name}'`)

      // Not fetched ahead of time: this is the query in "N+1 queries".
      const query = createQuerySet(
        { ...BLANK, model: fk.model, filters: [buildQ({ id: loaded[fk.column] ?? null })] },
        connection,
      )
      const instance = query.first() ?? createInstance(fk.model, {}, connection)
      cache.set(name, instance)
      return instance
    },

    save(options) {
      const compiled = updateSql(model, loaded, options?.updateFields)
      connection.execute(compiled, () => undefined)
    },

    delete() {
      // The survey runs first and can refuse. Nothing is deleted until the
      // whole block is known — including whether it is allowed to go at all.
      const doomed = collect(model, [loaded.id ?? null], connection)
      connection.atomic(() => {
        for (const target of doomed) {
          const meta = MODELS[target.model]
          connection.execute(
            {
              sql:
                `DELETE FROM "${meta.table}" WHERE "${meta.table}"."${target.column}" ` +
                `IN (${target.ids.map(() => '%s').join(', ')})`,
              params: [...target.ids],
            },
            () => undefined,
          )
        }
      })
    },

    /**
     * `create_reverse_many_to_one_manager` — `order.items` is a Manager, and
     * `order.items.all()` is a QuerySet filtered to this row.
     */
    reverse(name) {
      const relation = reverseRelation(model, name)
      if (!relation) throw new Error(`${model} has no reverse relation '${name}'`)

      const ready = prefetched?.get(name)
      if (ready) {
        // prefetch_related already fetched every child in one IN query and
        // sorted them in Python. Reading them back must cost nothing.
        return createResolvedQuerySet(relation.model, ready, connection)
      }

      return createQuerySet(
        {
          ...BLANK,
          model: relation.model,
          filters: [buildQ({ [relation.column]: loaded.id ?? null })],
        },
        connection,
      )
    },
  }
}

/**
 * A QuerySet whose rows are already here.
 *
 * `prefetch_related` puts the children on the parent before anything asks for
 * them; `order.items.all()` then has to be free, or the whole point of the
 * second query is lost.
 */
function createResolvedQuerySet(
  model: ModelName,
  rows: readonly Row[],
  connection: Connection,
): QuerySet {
  const base = createQuerySet({ ...BLANK, model }, connection)
  const instances = rows.map((row) => createInstance(model, row, connection))
  return {
    ...base,
    resultCache: instances,
    toArray: () => instances,
    count: () => instances.length,
    exists: () => instances.length > 0,
    first: () => instances[0] ?? null,
    [Symbol.iterator]: () => instances[Symbol.iterator](),
  }
}

/**
 * `values()` and `values_list()` — a different `_iterable_class`, and so a
 * different thing coming out the other end. Not models, and not a QuerySet
 * you can keep filtering as though it were one.
 */
function createValuesQuerySet(
  state: QuerySetState,
  connection: Connection,
): ValuesQuerySet<never> {
  let cache: readonly unknown[] | null = null

  const fetch = (): readonly unknown[] => {
    if (cache !== null) return cache
    const plan = planOf(state)
    const rows = connection.execute(asSql(plan), () => runPlan(plan))
    const fields = state.selectFields ?? MODELS[state.model].fields

    cache = rows.map((row) => {
      if (state.iterableClass === 'FlatValuesListIterable') return row[0] ?? null
      if (state.iterableClass === 'ValuesListIterable') return [...row]
      const dict: Record<string, Value> = {}
      fields.forEach((field, index) => {
        dict[field] = row[index] ?? null
      })
      return dict
    })
    return cache
  }

  return {
    iterableClass: state.iterableClass,
    plan: () => planOf(state),
    query: () => asSql(planOf(state)),
    toArray: () => fetch() as readonly never[],
    [Symbol.iterator]: () => (fetch() as readonly never[])[Symbol.iterator](),
  }
}

function createQuerySet(state: QuerySetState, connection: Connection): QuerySet {
  let resultCache: readonly Instance[] | null = null

  const chain = (next: Partial<QuerySetState>): QuerySet => {
    if (state.slice !== null) {
      // Django raises this from `_filter_or_exclude`. Slicing is a boundary:
      // once a window has been taken, there is no query left to narrow.
      throw new Error('Cannot filter a query once a slice has been taken.')
    }
    return createQuerySet({ ...state, ...next }, connection)
  }

  /** `QuerySet._fetch_all` — the moment of truth. */
  const fetchAll = (): readonly Instance[] => {
    if (resultCache !== null) return resultCache

    // `SQLCompiler.execute_sql`: a lock outside a transaction would be
    // released the moment the statement finished, so Django refuses it.
    if (state.forUpdate && !connection.inAtomicBlock()) {
      throw new Error('select_for_update cannot be used outside of a transaction.')
    }

    const plan = planOf(state)
    const rows = connection.execute(asSql(plan), () => runPlan(plan))

    // `_prefetch_related_objects`: one further query per relation, with an IN
    // clause, however many rows there are. The join then happens in Python.
    const prefetchedForward = new Map<string, Map<Value, Row>>()
    const prefetchedReverse = new Map<string, Map<Value, Row[]>>()

    for (const name of state.prefetch) {
      const fk = MODELS[state.model].foreignKeys[name]
      if (fk) {
        const ids = [
          ...new Set(rows.map((row) => hydrate(plan, row, plan.groups[0]!)[fk.column] ?? null)),
        ]
        const parents = createQuerySet(
          { ...BLANK, model: fk.model, filters: [buildQ({ id__in: ids })] },
          connection,
        ).toArray()
        prefetchedForward.set(
          name,
          new Map(parents.map((parent) => [parent.fields.id ?? null, parent.fields])),
        )
        continue
      }

      // The reverse side, which is the case Django's docs and SPEC.md §5 are
      // actually about: one IN over the *child* table, then bucket by parent.
      const relation = reverseRelation(state.model, name)
      if (!relation) continue
      const ids = [...new Set(rows.map((row) => hydrate(plan, row, plan.groups[0]!).id ?? null))]
      const children = createQuerySet(
        { ...BLANK, model: relation.model, filters: [buildQ({ [`${relation.column}__in`]: ids })] },
        connection,
      ).toArray()

      const buckets = new Map<Value, Row[]>()
      for (const child of children) {
        const key = child.fields[relation.column] ?? null
        const bucket = buckets.get(key)
        if (bucket) bucket.push(child.fields)
        else buckets.set(key, [child.fields])
      }
      prefetchedReverse.set(name, buckets)
    }

    resultCache = rows.map((row) => {
      const base = hydrate(plan, row, plan.groups[0]!)
      const eager: Record<string, Row> = {}

      // The JOIN already carried these back, so following them costs nothing.
      for (const group of plan.groups.slice(1)) {
        if (!group.relation) continue
        const fields = hydrate(plan, row, group)
        // A LEFT OUTER join with no match yields a slice of nulls; Django
        // caches that as None rather than as a hollow instance.
        if (fields.id !== null) eager[group.relation] = fields
      }

      for (const [name, byId] of prefetchedForward) {
        const fk = MODELS[state.model].foreignKeys[name]
        const parent = fk ? byId.get(base[fk.column] ?? null) : undefined
        if (parent) eager[name] = parent
      }

      const children = new Map<string, readonly Row[]>()
      for (const [name, buckets] of prefetchedReverse) {
        children.set(name, buckets.get(base.id ?? null) ?? [])
      }

      return createInstance(state.model, base, connection, eager, children)
    })
    return resultCache
  }

  return {
    filter: (conditions) => chain({ filters: [...state.filters, asNode(conditions)] }),
    exclude: (conditions) => chain({ filters: [...state.filters, notQ(asNode(conditions))] }),
    orderBy: (...fields) => chain({ ordering: [...state.ordering, ...fields] }),
    selectRelated: (...names) => chain({ related: [...state.related, ...names] }),
    prefetchRelated: (...names) => chain({ prefetch: [...state.prefetch, ...names] }),
    slice: (low, high) => chain({ slice: { low, high } }),

    selectForUpdate: (options) =>
      chain({
        forUpdate: {
          nowait: options?.nowait ?? false,
          skipLocked: options?.skipLocked ?? false,
        },
      }),

    // `only()` always keeps the primary key: without it there is nothing to
    // go back to the database *with* when a deferred field is touched.
    only: (...fields) =>
      chain({ selectFields: ['id', ...fields.filter((field) => field !== 'id')] }),

    defer: (...fields) =>
      chain({
        selectFields: MODELS[state.model].fields.filter((column) => !fields.includes(column)),
      }),

    values: (...fields) =>
      createValuesQuerySet(
        { ...state, iterableClass: 'ValuesIterable', selectFields: [...fields] },
        connection,
      ),

    valuesList: (fields, options) => {
      if (options?.flat && fields.length > 1) {
        throw new Error(
          "'flat' is not valid when values_list is called with more than one field.",
        )
      }
      return createValuesQuerySet(
        {
          ...state,
          iterableClass: options?.flat ? 'FlatValuesListIterable' : 'ValuesListIterable',
          selectFields: [...fields],
        },
        connection,
      )
    },

    get iterableClass() {
      return state.iterableClass
    },

    get resultCache() {
      return resultCache
    },

    plan: () => planOf(state),
    query: () => asSql(planOf(state)),
    cursorRows: () => runPlan(planOf(state)),
    toArray: () => fetchAll(),

    /**
     * `QuerySet.count()`.
     *
     *     if self._result_cache is not None:
     *         return len(self._result_cache)
     *     return self.query.get_count(using=self.db)
     */
    count: () => {
      if (resultCache !== null) return resultCache.length
      const plan = planOf(state, 'count')
      const rows = connection.execute(asSql(plan), () => runPlan(plan))
      return Number(rows[0]?.[0] ?? 0)
    },

    /** `SELECT 1 AS "a" ... LIMIT 1` — the smallest question there is. */
    exists: () => {
      if (resultCache !== null) return resultCache.length > 0
      const plan = planOf(state, 'exists')
      const rows = connection.execute(asSql(plan), () => runPlan(plan))
      return rows.length > 0
    },

    first: () => {
      const rows = fetchAll()
      return rows[0] ?? null
    },

    [Symbol.iterator]: () => fetchAll()[Symbol.iterator](),
  }
}

/** `Product.objects` — the Manager. Not a QuerySet, and not iterable. */
export function managerFor(model: ModelName, connection: Connection): Manager {
  return {
    model,
    all: () => createQuerySet({ ...BLANK, model }, connection),

    create(fields) {
      const { compiled } = insertSql(model, fields)
      // The database allocates the primary key and RETURNING hands it back.
      const next =
        FIXTURES[model].reduce((highest, row) => Math.max(highest, Number(row.id ?? 0)), 0) + 1
      connection.execute(compiled, () => undefined)
      return createInstance(model, { ...fields, id: next }, connection)
    },
    Q: (conditions) => makeQ(buildQ(conditions)),
    objectsVia() {
      throw new Error(`Manager isn't accessible via ${model} instances`)
    },
  }
}
