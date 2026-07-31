import type { OrmAlias } from '../../core/types'

/**
 * `Query.alias_map`, laid out as the graph it actually is.
 *
 * A pure function from the structure to local positions, with no three.js — so
 * the *algorithm* is testable, which is what lets M14's exit condition be "the
 * edge count and join kinds match `alias_map`" rather than "some geometry
 * exists". `world/districts/orm.ts` turns these coordinates into meshes.
 *
 * Every edge comes from `parentAlias`. Nothing here infers which table a join
 * hangs off: a guessed edge would be a confident, wrong statement about the
 * query, and the reader has no way to tell it apart from a true one.
 */

export interface GraphNode {
  readonly alias: string
  readonly table: string
  /** Hops from the base table. 0 is the base. */
  readonly depth: number
  /** Local offsets, in units. The caller scales and positions. */
  readonly x: number
  readonly z: number
  /**
   * A second alias onto a table already in the map.
   *
   * Django spells these `T2`, `T3` and so on, and they are the thing people
   * misread most often: the same table joined twice is two rows in `alias_map`
   * and has to be two plinths, or the query looks like it touches one table when
   * it touches it twice.
   */
  readonly duplicate: boolean
}

export interface GraphEdge {
  readonly from: string
  readonly to: string
  readonly join: 'INNER' | 'LOUTER'
  /** The column the join is on, for the label. */
  readonly column: string | null
}

export interface GraphLayout {
  readonly nodes: readonly GraphNode[]
  readonly edges: readonly GraphEdge[]
  /** Deepest chain in the graph, so the caller can size the plot. */
  readonly depth: number
}

/** Spacing between hops, and between siblings at the same depth. */
const HOP = 1
const SIBLING = 1

export function joinGraph(aliases: readonly OrmAlias[]): GraphLayout {
  const byAlias = new Map(aliases.map((entry) => [entry.alias, entry]))

  /* Hops from the base, walked through parentAlias. */
  const depths = new Map<string, number>()
  const depthOf = (alias: string, guard = 0): number => {
    const cached = depths.get(alias)
    if (cached !== undefined) return cached

    const entry = byAlias.get(alias)
    // A cycle cannot happen in a real alias_map, but a malformed one must not
    // hang the renderer.
    if (!entry || entry.parentAlias === null || guard > aliases.length) {
      depths.set(alias, 0)
      return 0
    }
    const depth = depthOf(entry.parentAlias, guard + 1) + 1
    depths.set(alias, depth)
    return depth
  }

  const perDepth = new Map<number, number>()
  const seenTables = new Set<string>()

  const nodes: GraphNode[] = aliases.map((entry) => {
    const depth = depthOf(entry.alias)
    const rank = perDepth.get(depth) ?? 0
    perDepth.set(depth, rank + 1)

    const duplicate = seenTables.has(entry.table)
    seenTables.add(entry.table)

    return {
      alias: entry.alias,
      table: entry.table,
      depth,
      // Depth runs along x, siblings fan out along z. The base sits at the
      // origin so the graph reads outward from the table the query is *of*.
      x: depth * HOP,
      z: rank * SIBLING,
      duplicate,
    }
  })

  const edges: GraphEdge[] = []
  for (const entry of aliases) {
    if (entry.parentAlias === null) continue
    // BASE is not a join, so it can never be an edge kind.
    if (entry.join === 'BASE') continue
    edges.push({
      from: entry.parentAlias,
      to: entry.alias,
      join: entry.join,
      column: entry.parentColumn,
    })
  }

  return {
    nodes,
    edges,
    depth: nodes.reduce((deepest, node) => Math.max(deepest, node.depth), 0),
  }
}
