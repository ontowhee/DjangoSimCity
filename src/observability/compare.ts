import type { TraceState } from '../core/types'
import { MIDDLEWARE } from '../sim/middleware'
import { createConnection } from '../sim/orm'
import { VIEW_QUERIES } from '../sim/trace'
import { resolve } from '../sim/urlconf'

/**
 * Comparing what the city claims against what Django actually did.
 *
 * Pure and network-free, so the comparison itself is testable without ever
 * starting Pyodide. See SPEC.md §3.6.3 and ROADMAP M9.
 */

/**
 * One compiled statement, as `SQLCompiler.as_sql()` returns it.
 *
 * `sql` still has its `%s` placeholders and `params` is separate, which is
 * the only form in which the two sides can be compared at all: what
 * `connection.queries` records is the *interpolated* statement the cursor
 * saw, and interpolating ours to match would throw away the very separation
 * the district exists to show.
 */
export interface CompiledStatement {
  readonly sql: string
  readonly params: readonly string[]
}

export interface GroundTruth {
  readonly version: string
  readonly status: number
  readonly middleware: readonly string[]
  readonly urlName: string
  readonly route: string
  readonly kwargs: Readonly<Record<string, string | number>>
  /** What the request actually ran, interpolated, from connection.queries. */
  readonly queries: readonly string[]
  /** What `as_sql()` produced for each of the city's view querysets. */
  readonly compiled: Readonly<Record<string, CompiledStatement>>
}

export interface ModeledFacts {
  readonly version: string
  readonly middleware: readonly string[]
  readonly urlName: string
  readonly route: string
  readonly kwargs: Readonly<Record<string, string | number>>
  readonly compiled: Readonly<Record<string, CompiledStatement>>
}

/**
 * The city's own compiler, run over the same querysets.
 *
 * Compiling costs nothing — no connection is opened and no row is fetched,
 * which is the point of the QuerySet Yard.
 */
export function modeledQueries(): Readonly<Record<string, CompiledStatement>> {
  const compiled: Record<string, CompiledStatement> = {}
  for (const [view, work] of Object.entries(VIEW_QUERIES)) {
    const { sql, params } = work.build(createConnection({ debug: false })).query()
    compiled[view] = { sql, params: params.map((value) => String(value)) }
  }
  return compiled
}

/** The version of Django this city is a model of. */
export const MODELED_VERSION = '6.0'

/** What the city says about a given path, in the same shape Django reports. */
export function modeledFacts(path: string): ModeledFacts {
  const match = resolve(path)
  return {
    version: MODELED_VERSION,
    middleware: MIDDLEWARE.map((entry) => entry.path),
    urlName: match.url_name,
    route: match.route,
    kwargs: match.kwargs,
    compiled: modeledQueries(),
  }
}

export interface Difference {
  readonly field: string
  readonly modeled: string
  readonly real: string
}

const show = (value: unknown): string =>
  typeof value === 'string' ? value : JSON.stringify(value)

/**
 * Every way the model disagrees with reality.
 *
 * An empty list is the claim this whole project rests on. A non-empty one is
 * a bug report, and a welcome one — that is the point of running the real
 * thing next to the model.
 */
export function diffGroundTruth(
  real: GroundTruth,
  modeled: ModeledFacts,
): readonly Difference[] {
  const differences: Difference[] = []

  const compare = (field: string, a: unknown, b: unknown): void => {
    if (show(a) !== show(b)) {
      differences.push({ field, modeled: show(a), real: show(b) })
    }
  }

  // Version is compared on the minor series: 6.0.7 is still 6.0.
  const realSeries = real.version.split('.').slice(0, 2).join('.')
  compare('django version', modeled.version, realSeries)

  compare('MIDDLEWARE', modeled.middleware, real.middleware)
  compare('ResolverMatch.url_name', modeled.urlName, real.urlName)
  compare('ResolverMatch.route', modeled.route, real.route)
  compare('ResolverMatch.kwargs', modeled.kwargs, real.kwargs)

  // The compiled SQL, statement by statement. Every view the city says makes
  // a query has to compile to the same string Django compiles, including
  // quoting, column order, and where the placeholders fall.
  const views = new Set([...Object.keys(modeled.compiled), ...Object.keys(real.compiled)])
  for (const view of [...views].sort()) {
    const ours = modeled.compiled[view]
    const theirs = real.compiled[view]

    if (!ours || !theirs) {
      compare(`as_sql() · ${view}`, ours?.sql ?? '(not modelled)', theirs?.sql ?? '(not run)')
      continue
    }
    compare(`as_sql() · ${view}`, ours.sql, theirs.sql)
    compare(`as_sql() params · ${view}`, ours.params, theirs.params)
  }

  return differences
}

/** Handy for the panel: did the trace we are showing match reality? */
export function summarise(differences: readonly Difference[]): string {
  if (differences.length === 0) return 'The city matches Django exactly.'
  return `${differences.length} difference${differences.length === 1 ? '' : 's'} — the model is wrong here.`
}

/** The canonical path both sides are asked about. */
export const GROUND_TRUTH_PATH = '/p/aeron-chair/'

export const tracePath = (trace: TraceState): string => trace.path
