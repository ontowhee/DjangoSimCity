import { isLookupName, type LookupName } from './lookups'
import { MODELS, type ModelName, type Value } from './schema'

/**
 * `django.db.models.sql.query.Query` — the tree the compiler walks.
 *
 * A QuerySet holds one of these and clones it on every `filter()`. It is not
 * SQL and it does not know how to become SQL; `SQLCompiler` does that. Keeping
 * the two apart is the point of the district: the Query Assembly builds the
 * tree, and the Compiler Works casts it.
 *
 * Pure TypeScript — no three.js.
 */

export type Connector = 'AND' | 'OR'

/** One `field__lookup=value`, before any table is known. */
export interface Condition {
  /** `['category', 'name']` for `category__name__icontains`. */
  readonly path: readonly string[]
  readonly lookup: LookupName
  readonly value: unknown
}

/** `django.db.models.query_utils.Q`, and `WhereNode` once resolved. */
export interface QNode {
  readonly connector: Connector
  readonly negated: boolean
  readonly children: readonly (QNode | Condition)[]
}

export const isQNode = (node: QNode | Condition): node is QNode => 'children' in node

/**
 * `Query.solve_lookup_type()` — split a keyword argument into a path and a
 * lookup. The last segment is a lookup only if it is one; `category__name`
 * is a two-step path with an implicit `exact`, not a lookup called `name`.
 */
export function solveLookupType(keyword: string): Condition {
  const parts = keyword.split('__')
  const last = parts[parts.length - 1]!
  if (parts.length > 1 && isLookupName(last)) {
    return { path: parts.slice(0, -1), lookup: last, value: undefined }
  }
  return { path: parts, lookup: 'exact', value: undefined }
}

/** `Q(**kwargs)` — the leaves, ANDed together. */
export function Q(conditions: Readonly<Record<string, unknown>>): QNode {
  return {
    connector: 'AND',
    negated: false,
    children: Object.entries(conditions).map(([keyword, value]) => ({
      ...solveLookupType(keyword),
      value,
    })),
  }
}

export const orQ = (left: QNode, right: QNode): QNode => ({
  connector: 'OR',
  negated: false,
  children: [left, right],
})

export const andQ = (left: QNode, right: QNode): QNode => ({
  connector: 'AND',
  negated: false,
  children: [left, right],
})

export const notQ = (node: QNode): QNode => ({ ...node, negated: !node.negated })

export type JoinType = 'BASE' | 'INNER' | 'LOUTER'

/**
 * One entry in `Query.alias_map`: a `BaseTable` or a `Join`.
 *
 * The first use of a table is aliased to the table's own name; a second use
 * of the same table gets `T2`, `T3` and so on, exactly as
 * `Query.table_alias()` does it.
 */
export interface Alias {
  readonly alias: string
  readonly table: string
  readonly model: ModelName
  readonly join: JoinType
  /** Null on the base table. */
  readonly parentAlias: string | null
  readonly parentColumn: string | null
  readonly targetColumn: string | null
}

/** A condition once its path has been walked: it knows its alias and column. */
export interface ResolvedCondition {
  readonly alias: string
  readonly column: string
  readonly lookup: LookupName
  readonly value: unknown
  readonly path: readonly string[]
}

export interface ResolvedNode {
  readonly connector: Connector
  readonly negated: boolean
  readonly children: readonly (ResolvedNode | ResolvedCondition)[]
}

export const isResolvedNode = (
  node: ResolvedNode | ResolvedCondition,
): node is ResolvedNode => 'children' in node

/** Builds `alias_map` as paths are walked, reusing an alias where Django does. */
export class AliasMap {
  private readonly entries: Alias[] = []
  private readonly byTable = new Map<string, string[]>()

  constructor(base: ModelName) {
    const meta = MODELS[base]
    this.entries.push({
      alias: meta.table,
      table: meta.table,
      model: base,
      join: 'BASE',
      parentAlias: null,
      parentColumn: null,
      targetColumn: null,
    })
    this.byTable.set(meta.table, [meta.table])
  }

  list(): readonly Alias[] {
    return this.entries
  }

  baseAlias(): string {
    return this.entries[0]!.alias
  }

  modelOf(alias: string): ModelName {
    const entry = this.entries.find((candidate) => candidate.alias === alias)
    if (!entry) throw new Error(`Unknown alias ${alias}`)
    return entry.model
  }

  /**
   * `Query.join()` — reuse an existing alias for this table, or make one.
   *
   * Reuse is what keeps `filter(a__x=1, a__y=2)` to a single join.
   */
  join(parentAlias: string, parentColumn: string, target: ModelName): string {
    const meta = MODELS[target]
    const existing = this.entries.find(
      (entry) =>
        entry.parentAlias === parentAlias &&
        entry.parentColumn === parentColumn &&
        entry.table === meta.table,
    )
    if (existing) return existing.alias

    const used = this.byTable.get(meta.table)
    const alias = used ? `T${this.entries.length + 1}` : meta.table
    if (used) used.push(alias)
    else this.byTable.set(meta.table, [alias])

    this.entries.push({
      alias,
      table: meta.table,
      model: target,
      join: 'INNER',
      parentAlias,
      parentColumn,
      targetColumn: 'id',
    })
    return alias
  }

  /** `Query.promote_joins()` — INNER becomes LEFT OUTER. */
  promote(aliases: readonly string[]): void {
    for (let index = 0; index < this.entries.length; index += 1) {
      const entry = this.entries[index]!
      if (entry.join === 'INNER' && aliases.includes(entry.alias)) {
        this.entries[index] = { ...entry, join: 'LOUTER' }
      }
    }
  }

  /** Drop a join nothing refers to — `isnull` on a foreign key trims its own. */
  trim(alias: string): void {
    const index = this.entries.findIndex((entry) => entry.alias === alias)
    if (index > 0) this.entries.splice(index, 1)
  }
}

/**
 * `Query.setup_joins()` / `names_to_path()` — walk a path, adding joins.
 *
 * Returns the alias and column the final segment lives on, plus the aliases
 * the walk had to traverse.
 */
export function setupJoins(
  aliases: AliasMap,
  base: ModelName,
  path: readonly string[],
): { readonly alias: string; readonly column: string; readonly traversed: readonly string[] } {
  let alias = aliases.baseAlias()
  let model = base
  const traversed: string[] = []

  for (let index = 0; index < path.length; index += 1) {
    const name = path[index]!
    const fk = MODELS[model].foreignKeys[name]
    const last = index === path.length - 1

    if (!fk) {
      if (!MODELS[model].fields.includes(name)) {
        throw new Error(
          `Cannot resolve keyword '${name}' into field. Choices are: ${MODELS[model].fields.join(', ')}`,
        )
      }
      return { alias, column: name, traversed }
    }

    // The relation itself, with nothing after it: `category__isnull` asks
    // about the local column and needs no join at all.
    if (last) return { alias, column: fk.column, traversed }

    alias = aliases.join(alias, fk.column, fk.model)
    traversed.push(alias)
    model = fk.model
  }

  return { alias, column: 'id', traversed }
}

/**
 * `Query.add_q()` — resolve a Q tree against the schema, creating joins.
 *
 * Negation is carried down so an `exclude()` can promote the joins it
 * traverses. Whether it actually does depends on whether a row could be lost:
 * a non-null foreign key has nothing to rescue, so the join stays INNER.
 */
export function addQ(
  aliases: AliasMap,
  base: ModelName,
  node: QNode,
  negatedAbove = false,
): ResolvedNode {
  const negated = node.negated !== negatedAbove

  const children = node.children.map((child) => {
    if (isQNode(child)) return addQ(aliases, base, child, negated)

    const { alias, column, traversed } = setupJoins(aliases, base, child.path)

    // `category__isnull` resolved to the local column, so the join the walk
    // would have made is not needed. Django never creates it.
    if (child.lookup === 'isnull' && traversed.length === 0) {
      const fk = MODELS[base].foreignKeys[child.path[child.path.length - 1] ?? '']
      if (fk) aliases.trim(MODELS[fk.model].table)
    }

    return { alias, column, lookup: child.lookup, value: child.value, path: child.path }
  })

  return { connector: node.connector, negated: node.negated, children }
}

export interface OrderSpec {
  readonly alias: string
  readonly column: string
  readonly descending: boolean
}

export interface Slice {
  readonly low: number
  readonly high: number | null
}

/**
 * What `_fetch_all` builds out of the rows.
 *
 * `QuerySet._iterable_class` is swapped by `values()` and `values_list()`;
 * the SQL changes with it, because a values query selects named columns
 * rather than a model's whole field list.
 */
export type IterableClass =
  | 'ModelIterable'
  | 'ValuesIterable'
  | 'ValuesListIterable'
  | 'FlatValuesListIterable'

/** The `Query` object itself: everything the compiler needs and nothing more. */
export interface Query {
  readonly model: ModelName
  readonly aliases: readonly Alias[]
  readonly where: readonly ResolvedNode[]
  readonly selectRelated: readonly string[]
  readonly ordering: readonly OrderSpec[]
  readonly slice: Slice | null
  readonly aggregate: 'count' | 'exists' | null
  readonly params: readonly Value[]
  readonly iterableClass: IterableClass
  /**
   * The columns to select, when something has narrowed them: `values()`,
   * `only()` or `defer()`. Null means the model's whole field list.
   */
  readonly selectFields: readonly string[] | null
  /** `select_for_update()` — the lock clause the statement ends with. */
  readonly forUpdate: { readonly nowait: boolean; readonly skipLocked: boolean } | null
}
