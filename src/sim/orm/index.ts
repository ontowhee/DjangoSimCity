/**
 * A model of Django's ORM, faithful in the ways that teach something.
 *
 * The point of this district is laziness. `filter()`, `exclude()` and
 * `order_by()` clone and return, touching nothing; `_result_cache` stays
 * None; and the database is not consulted until `_fetch_all()` runs.
 *
 * The parts are laid out the way the query passes through them:
 *
 *   schema      store/models.py, and the rows behind the Harbor Wall
 *   lookups     what a field can be asked, and how it renders
 *   query       Query: the tree, alias_map, and the joins
 *   compiler    SQLCompiler: the tree cast into (sql, params)
 *   store       the database, running the same plan the SQL came from
 *   queryset    Manager and QuerySet
 *   connection  the cursor and the connection.queries ledger
 *
 * See SPEC.md §3.6. Pure TypeScript — no three.js, no renderer, no clock.
 */

export type {
  FieldMeta,
  ForeignKey,
  ModelMeta,
  ModelName,
  Row,
  Value,
} from './schema'
export { FIXTURES, MODELS, TABLES, relation } from './schema'

export type { Lookup, LookupName } from './lookups'
export { isLookupName, lookupFor } from './lookups'

export type {
  Alias,
  Condition,
  JoinType,
  OrderSpec,
  QNode,
  Query,
  ResolvedCondition,
  ResolvedNode,
  Slice,
} from './query'
export { AliasMap, Q, addQ, andQ, notQ, orQ, setupJoins, solveLookupType } from './query'

export type {
  ColumnRef,
  CompiledQuery,
  CompilerName,
  CompilerStation,
  Plan,
  SelectGroup,
} from './compiler'
export { COMPILER_STATIONS, asSql, getCompiler } from './compiler'

export type { Connection, ConnectionOptions } from './connection'
export { createConnection, nestedAtomicFrames } from './connection'
export type { AtomicFrame } from './connection'

export type { Instance, Manager, QBuilder, QuerySet } from './queryset'
export { managerFor } from './queryset'
