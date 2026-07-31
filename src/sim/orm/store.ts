import { testLookup } from './lookups'
import type { Plan } from './compiler'
import { isResolvedNode, type ResolvedCondition, type ResolvedNode } from './query'
import { FIXTURES, TABLES, type Row, type Value } from './schema'

/**
 * Everything past the Harbor Wall, standing in for the database.
 *
 * It is handed the same `Plan` the SQL was rendered from, and returns flat
 * positional tuples — one value per entry in `plan.columns` — which is what a
 * cursor actually gives back. Deriving the string and the rows from one
 * description is what stops the SQL on screen from becoming decoration.
 */

/** One candidate row, keyed by the alias each part came in through. */
type Bundle = ReadonlyMap<string, Row | null>

function matches(node: ResolvedNode | ResolvedCondition, bundle: Bundle): boolean {
  if (!isResolvedNode(node)) {
    const row = bundle.get(node.alias)
    const left = row ? (row[node.column] ?? null) : null
    return testLookup(node.lookup, left, node.value)
  }

  const results = node.children.map((child) => matches(child, bundle))
  const combined =
    node.connector === 'OR' ? results.some(Boolean) : results.every(Boolean)
  return node.negated ? !combined : combined
}

export function runPlan(plan: Plan): readonly (readonly Value[])[] {
  const { query } = plan
  const base = query.aliases[0]!

  let bundles: Bundle[] = FIXTURES[query.model].map((row) => new Map([[base.alias, row]]))

  for (const alias of query.aliases.slice(1)) {
    const target = TABLES.get(alias.table)
    if (!target) continue
    const candidates = FIXTURES[target]

    bundles = bundles.flatMap((bundle) => {
      const parent = bundle.get(alias.parentAlias ?? '')
      const key = parent ? (parent[alias.parentColumn ?? ''] ?? null) : null
      const match = candidates.find((row) => (row[alias.targetColumn ?? 'id'] ?? null) === key)

      // INNER drops the row when there is no match; LEFT OUTER keeps it and
      // fills the far side with nulls. That difference is what promotion is
      // for, and why it changes results rather than only the SQL.
      if (!match) return alias.join === 'INNER' ? [] : [new Map(bundle).set(alias.alias, null)]
      return [new Map(bundle).set(alias.alias, match)]
    })
  }

  bundles = bundles.filter((bundle) => query.where.every((node) => matches(node, bundle)))

  for (const spec of [...query.ordering].reverse()) {
    bundles = [...bundles].sort((left, right) => {
      const a = left.get(spec.alias)?.[spec.column] ?? ''
      const b = right.get(spec.alias)?.[spec.column] ?? ''
      const order = a === b ? 0 : a < b ? -1 : 1
      return spec.descending ? -order : order
    })
  }

  if (query.aggregate === 'count') return [[bundles.length]]
  if (query.aggregate === 'exists') return bundles.length > 0 ? [[1]] : []

  if (query.slice) {
    bundles = bundles.slice(query.slice.low, query.slice.high ?? undefined)
  }

  return bundles.map((bundle) =>
    plan.columns.map((ref) => bundle.get(ref.alias)?.[ref.column] ?? null),
  )
}

/** Slices one flat row into `{column: value}` for a single select group. */
export function hydrate(
  plan: Plan,
  row: readonly Value[],
  group: { readonly start: number; readonly length: number },
): Row {
  const fields: Record<string, Value> = {}
  for (let index = 0; index < group.length; index += 1) {
    const ref = plan.columns[group.start + index]!
    fields[ref.column] = row[group.start + index] ?? null
  }
  return fields
}
