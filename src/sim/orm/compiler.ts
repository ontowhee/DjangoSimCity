import { renderLookup } from './lookups'
import { isResolvedNode, type Alias, type Query, type ResolvedCondition, type ResolvedNode } from './query'
import { MODELS, type ModelName, type Value } from './schema'

/**
 * `django.db.models.sql.compiler.SQLCompiler` — the Query, cast into SQL.
 *
 * The stations below run in the order Django runs them. That order is not a
 * presentation choice: `pre_sql_setup` has to resolve the select list and the
 * ordering before `as_sql` can put a string together, and `results_iter`
 * cannot run before `execute_sql`. Reordering them for a nicer animation
 * would be the same class of lie as running middleware forwards on the way
 * out. See SPEC.md §3.6.2.
 */

export const COMPILER_STATIONS = [
  'SQLCompiler.pre_sql_setup',
  'SQLCompiler.get_select',
  'SQLCompiler.get_from_clause',
  'SQLCompiler.get_group_by',
  'SQLCompiler.get_order_by',
  'SQLCompiler.as_sql',
  'SQLCompiler.execute_sql',
  'SQLCompiler.results_iter',
  'SQLCompiler.apply_converters',
] as const

export type CompilerStation = (typeof COMPILER_STATIONS)[number]

/** Which compiler a query needs. `Query.get_compiler()` picks one. */
export type CompilerName =
  | 'SQLCompiler'
  | 'SQLInsertCompiler'
  | 'SQLUpdateCompiler'
  | 'SQLDeleteCompiler'
  | 'SQLAggregateCompiler'

export interface ColumnRef {
  readonly alias: string
  readonly column: string
}

/**
 * Which slice of a flat row belongs to which model.
 *
 * The cursor returns positional tuples, not dictionaries. `ModelIterable`
 * slices each one by the ranges `get_select()` recorded and hands every slice
 * to the right model. This is that record.
 */
export interface SelectGroup {
  readonly model: ModelName
  /** null for the base model; otherwise the relation that pulled it in. */
  readonly relation: string | null
  readonly start: number
  readonly length: number
}

export interface CompiledQuery {
  readonly sql: string
  readonly params: readonly Value[]
}

/** Everything `pre_sql_setup` worked out, kept so the panel can show it. */
export interface Plan {
  readonly model: ModelName
  readonly compiler: CompilerName
  readonly aliases: readonly Alias[]
  readonly columns: readonly ColumnRef[]
  readonly groups: readonly SelectGroup[]
  readonly query: Query
}

const quote = (ref: ColumnRef): string => `"${ref.alias}"."${ref.column}"`

/** `SQLCompiler.get_select()` — the columns, and who each one belongs to. */
function getSelect(query: Query): { columns: ColumnRef[]; groups: SelectGroup[] } {
  const meta = MODELS[query.model]
  const base = query.aliases[0]!

  const fields = query.selectFields ?? meta.fields
  const columns: ColumnRef[] = fields.map((column) => ({ alias: base.alias, column }))
  const groups: SelectGroup[] = [
    { model: meta.name, relation: null, start: 0, length: columns.length },
  ]

  // select_related widens the select list; the join it needs is already in
  // alias_map. The extra columns are the whole reason the join is worth it.
  for (const name of query.selectRelated) {
    const fk = meta.foreignKeys[name]
    if (!fk) continue
    const target = MODELS[fk.model]
    const alias = query.aliases.find(
      (entry) => entry.parentColumn === fk.column && entry.table === target.table,
    )
    if (!alias) continue

    groups.push({
      model: target.name,
      relation: name,
      start: columns.length,
      length: target.fields.length,
    })
    columns.push(...target.fields.map((column) => ({ alias: alias.alias, column })))
  }

  return { columns, groups }
}

/** `SQLCompiler.get_from_clause()` — the base table and every join, in order. */
function getFromClause(query: Query): string[] {
  const base = query.aliases[0]!
  const clauses = [`"${base.table}"`]

  for (const alias of query.aliases.slice(1)) {
    const keyword = alias.join === 'LOUTER' ? 'LEFT OUTER JOIN' : 'INNER JOIN'
    const named = alias.alias === alias.table ? `"${alias.table}"` : `"${alias.table}" ${alias.alias}`
    clauses.push(
      `${keyword} ${named} ON ("${alias.parentAlias}"."${alias.parentColumn}" = ` +
        `"${alias.alias}"."${alias.targetColumn}")`,
    )
  }

  return clauses
}

/** `WhereNode.as_sql()` — the tree, flattened, parameters kept to one side. */
function whereSql(
  node: ResolvedNode | ResolvedCondition,
  params: Value[],
): string {
  if (!isResolvedNode(node)) {
    const rendered = renderLookup(node.lookup, quote(node), node.value)
    params.push(...rendered.params)
    return rendered.sql
  }

  const parts = node.children.map((child) => whereSql(child, params)).filter(Boolean)
  if (parts.length === 0) return ''

  const joined = parts.length === 1 ? parts[0]! : `(${parts.join(` ${node.connector} `)})`
  return node.negated ? `NOT (${parts.length === 1 ? parts[0]! : joined})` : joined
}

/** `SQLCompiler.get_order_by()`. Dropped entirely for an aggregate. */
function getOrderBy(query: Query): string[] {
  if (query.aggregate !== null) return []
  return query.ordering.map(
    (spec) => `${quote(spec)} ${spec.descending ? 'DESC' : 'ASC'}`,
  )
}

/** `Query.get_compiler()` — hands back the compiler this query needs. */
export function getCompiler(query: Query): Plan {
  const { columns, groups } = getSelect(query)
  return {
    model: query.model,
    compiler: query.aggregate === null ? 'SQLCompiler' : 'SQLAggregateCompiler',
    aliases: query.aliases,
    columns,
    groups,
    query,
  }
}

/**
 * `SQLCompiler.as_sql()` — returns `(sql, params)`, never one interpolated
 * into the other. That separation is what makes Django resistant to SQL
 * injection, and it is why the anatomy panel draws them in two lanes.
 */
export function asSql(plan: Plan): CompiledQuery {
  const { query } = plan
  const params: Value[] = []

  // values() and values_list() alias every column; a model query does not.
  const named = query.iterableClass !== 'ModelIterable'
  const select =
    query.aggregate === 'count'
      ? 'COUNT(*) AS "__count"'
      : query.aggregate === 'exists'
        ? '1 AS "a"'
        : plan.columns
            .map((ref) => (named ? `${quote(ref)} AS "${ref.column}"` : quote(ref)))
            .join(', ')

  const where = query.where.map((node) => whereSql(node, params)).filter(Boolean)
  const ordering = getOrderBy(query)

  // exists() asks the smallest possible question; a slice asks for a window.
  const limit =
    query.aggregate === 'exists'
      ? 'LIMIT 1'
      : query.slice && query.slice.high !== null
        ? `LIMIT ${query.slice.high - query.slice.low}`
        : ''
  const offset = query.slice && query.slice.low > 0 ? `OFFSET ${query.slice.low}` : ''

  // `SELECT ... FOR UPDATE`. Rendered as PostgreSQL renders it — see the
  // disclosure in SPEC.md §6: sqlite3 has no row locks at all, so it emits
  // nothing here and the contention scenario would be a no-op.
  const forUpdate = query.forUpdate
    ? `FOR UPDATE${query.forUpdate.nowait ? ' NOWAIT' : ''}${
        query.forUpdate.skipLocked ? ' SKIP LOCKED' : ''
      }`
    : ''

  const sql = [
    `SELECT ${select}`,
    `FROM ${getFromClause(query).join(' ')}`,
    where.length ? `WHERE ${where.join(' AND ')}` : '',
    ordering.length ? `ORDER BY ${ordering.join(', ')}` : '',
    limit,
    offset,
    forUpdate,
  ]
    .filter(Boolean)
    .join(' ')

  return { sql, params }
}
