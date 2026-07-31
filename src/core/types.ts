/**
 * The contract between simulation and presentation.
 *
 * `SimState` is an API, not a convenience bag — changing it is a deliberate
 * act that touches both sides of the sim/world boundary. See CLAUDE.md.
 */

/** Every district in the city. The shared vocabulary of sim, world, and ui. */
export type DistrictId =
  | 'client-sky'
  | 'city-hall'
  | 'gateway'
  | 'middleware-row'
  | 'resolver-junction'
  | 'view-quarter'
  | 'template-works'
  | 'validation-hall'
  | 'auth-precinct'
  | 'admin-annex'
  | 'signals-tower'
  | 'orm-district'
  | 'migrations-yard'
  | 'harbor-wall'
  | 'static-depot'
  | 'cache-warehouse'
  | 'command-depot'

/** Plain data, so geometry stays testable without a renderer. */
export interface Vec3 {
  readonly x: number
  readonly y: number
  readonly z: number
}

export type SimMode = 'boot' | 'idle' | 'trace'

/**
 * The three phases of `Apps.populate()`, in order.
 * Nothing may query the database until `ready`. See SPEC.md §3.11.
 */
export interface BootProgress {
  readonly appsReady: boolean
  readonly modelsReady: boolean
  readonly ready: boolean
}

/**
 * Which way through the pipeline. The whole project turns on the fact that
 * the response revisits every middleware in reverse.
 */
export type FlowDirection = 'inbound' | 'outbound'

/**
 * What kind of thing happens at a stage.
 *
 * `traversal` is passing through a middleware arch; `hook` is one of the three
 * side-doors (`process_view`, `process_template_response`, `process_exception`)
 * which are not part of the main flow — because in Django they are not.
 */
export type StageKind =
  | 'entry'
  | 'traversal'
  | 'hook'
  | 'resolve'
  | 'view'
  | 'orm'
  | 'exit'

export type MiddlewareHook =
  | 'process_view'
  | 'process_template_response'
  | 'process_exception'

/**
 * Names for the slot indices a `TraceStage` addresses in the ORM District.
 *
 * `slot: 2` says nothing at the call site, and it silently means a different
 * building the moment a work is inserted into the row. It lives here because
 * it is a contract between the two sides: `sim` writes the index and `world`
 * reads it, and neither may import the other.
 */
export const ORM_SLOT = {
  manager: 0,
  yard: 1,
  assembly: 2,
  compiler: 3,
  gate: 4,
  sidings: 5,
  airlock: 6,
  barredGate: 7,
  collector: 8,
} as const

/**
 * One row of `Query.alias_map`: a table, and how it was reached.
 *
 * `parentAlias` and `parentColumn` are what make `alias_map` a *graph* rather
 * than a list — a `Join` in Django knows which alias it hangs off. They were
 * dropped when this contract was first written, which is fine for printing the
 * map as rows and not fine for drawing it: without a parent, geometry would have
 * to guess which table a join attaches to, and a guessed edge is a false claim
 * about the query. `sim/orm/query.ts` has always recorded both.
 */
export interface OrmAlias {
  readonly alias: string
  readonly table: string
  readonly join: 'BASE' | 'INNER' | 'LOUTER'
  /** Null on the base table, which is the one alias nothing hangs off. */
  readonly parentAlias: string | null
  readonly parentColumn: string | null
}

/**
 * What the ORM looks like at one stage of a trace.
 *
 * `sql` and `params` are kept apart here for the same reason Django keeps
 * them apart: a parameter must never be renderable into the string.
 */
export interface OrmSnapshot {
  /** `SQLCompiler`, `SQLAggregateCompiler`, … */
  readonly compiler: string
  /** Row count once `_result_cache` has filled; null while it is still None. */
  readonly resultCache: number | null
  readonly aliases: readonly OrmAlias[]
  readonly sql: string
  readonly params: readonly string[]
  /** How long `connection.queries` is at this point. */
  readonly queries: number
}

/**
 * What a bound form looks like at one stage of a trace.
 *
 * `cleaned` is the list of field names *present* in `cleaned_data`, not their
 * values, because the shape is the lesson: when a field fails validation Django
 * deletes its key, so a failed field is absent rather than null. A snapshot that
 * carried values would have to invent something to put in the hole.
 *
 * Parallel to `OrmSnapshot` and for the same reason — `detail` is strings, and
 * strings cannot tell geometry which of three racks a field is missing from.
 */
export interface FormSnapshot {
  /** The form class, e.g. `CheckoutForm`. */
  readonly form: string
  /** Every declared field, in declaration order. `fields` never loses one. */
  readonly fields: readonly string[]
  /** Field names present in `cleaned_data`. */
  readonly cleaned: readonly string[]
  /** `form.errors`, including `__all__` for cross-field failures. */
  readonly errors: Readonly<Record<string, readonly string[]>>
  readonly valid: boolean
}

export interface TraceStage {
  readonly id: string
  readonly district: DistrictId
  /** The real Django symbol, e.g. `URLResolver.resolve`. Never a paraphrase. */
  readonly symbol: string
  /** Short human label for the mote's caption. */
  readonly label: string
  readonly kind: StageKind
  readonly direction: FlowDirection
  /** Position within a district that has several, e.g. which arch. */
  readonly slot?: number
  /**
   * Whether the stage does anything, as opposed to merely being traversed.
   * AuthenticationMiddleware defines no process_response: the response passes
   * back through it and nothing happens.
   */
  readonly acts: boolean
  readonly hook?: MiddlewareHook
  /** Inspector payload: what the request looks like at this point. */
  readonly detail: Readonly<Record<string, string>>
  /**
   * The ORM's own channel, on stages that have one.
   *
   * `detail` is strings, which cannot carry a join table or keep parameters
   * apart from the SQL they belong to. Anything that wants to *draw* the
   * query rather than print it reads this instead.
   */
  readonly orm?: OrmSnapshot
  /**
   * The form's own channel, on the stages that have one.
   *
   * Validation Hall draws three racks from this. Without it the racks would have
   * to be built from a payload of their own choosing and could contradict the
   * stage list standing beside them.
   */
  readonly form?: FormSnapshot
}

export interface TraceState {
  readonly method: string
  readonly path: string
  readonly stages: readonly TraceStage[]
  /** Index into `stages`; -1 before the request enters the city. */
  readonly activeIndex: number
}

/**
 * Drives one trace forward, or holds it still to be looked at.
 *
 * The interface lives in core because it is part of the contract the UI and
 * the renderer read; the implementation lives in sim, which owns the state.
 */
export interface TracePlayer {
  state(): TraceState
  /** Continuous position, so the mote can be interpolated between stages. */
  position(): number
  playing(): boolean
  currentStage(): TraceStage | undefined
  play(): void
  pause(): void
  toggle(): void
  seek(index: number): void
  step(delta: number): void
  advance(deltaSeconds: number): void
  reset(): void
}

export interface SimState {
  readonly tick: number
  readonly mode: SimMode
  readonly boot: BootProgress
  /** Null when no request is in flight. */
  readonly trace: TraceState | null
}
