import { describe, expect, it } from 'vitest'
import { CHECKOUT_FORM, createForm } from '../../sim/forms'
import { nestedAtomicFrames, traceRequest } from '../../sim'
import type { OrmAlias } from '../../core/types'
import { joinGraph } from './graph'
import { isNested, nestedStack } from './stack'
import { isEvaluated, palletsFor, rowLayout } from './rows'
import { failedFields, missingFromCleanedData, rackLayout, RACKS } from './rack'

/**
 * The shapes, asserted against the model they claim to draw.
 *
 * M14's exit condition is that each shape states its structure rather than
 * merely existing. These layouts are pure functions with no three.js precisely
 * so that is checkable — geometry built from a wrong layout would still render.
 */

const alias = (
  name: string,
  table: string,
  join: OrmAlias['join'],
  parentAlias: string | null = null,
  parentColumn: string | null = null,
): OrmAlias => ({ alias: name, table, join, parentAlias, parentColumn })

describe('joinGraph', () => {
  it('draws no edge at all for a single-table query', () => {
    const graph = joinGraph([alias('store_product', 'store_product', 'BASE')])
    expect(graph.nodes).toHaveLength(1)
    expect(graph.edges).toEqual([])
    expect(graph.depth).toBe(0)
  })

  it('takes every edge from parentAlias and never infers one', () => {
    // Two joins that both hang off the base is a different query from a two-hop
    // chain, and only parentAlias distinguishes them. If this ever started
    // chaining by array order, both would render as the chain.
    const fan = joinGraph([
      alias('store_order', 'store_order', 'BASE'),
      alias('store_customer', 'store_customer', 'INNER', 'store_order', 'customer_id'),
      alias('store_product', 'store_product', 'INNER', 'store_order', 'product_id'),
    ])
    expect(fan.edges.map((edge) => edge.from)).toEqual(['store_order', 'store_order'])
    expect(fan.depth).toBe(1)

    const chain = joinGraph([
      alias('store_orderitem', 'store_orderitem', 'BASE'),
      alias('store_order', 'store_order', 'INNER', 'store_orderitem', 'order_id'),
      alias('store_customer', 'store_customer', 'INNER', 'store_order', 'customer_id'),
    ])
    expect(chain.edges.map((edge) => edge.from)).toEqual([
      'store_orderitem',
      'store_order',
    ])
    expect(chain.depth).toBe(2)
  })

  it('carries the join kind onto the edge, not onto the node', () => {
    // INNER drops unmatched rows and LEFT OUTER keeps them with nulls. That is a
    // property of the *join*, so it has to live on the edge — putting it on the
    // table would say the table itself is outer, which means nothing.
    const graph = joinGraph([
      alias('store_order', 'store_order', 'BASE'),
      alias('store_orderitem', 'store_orderitem', 'LOUTER', 'store_order', 'id'),
    ])
    expect(graph.edges).toHaveLength(1)
    expect(graph.edges[0]!.join).toBe('LOUTER')
    expect(graph.edges[0]!.column).toBe('id')
  })

  it('gives the same table two plinths when it is joined twice', () => {
    // Django's T2/T3 aliases. One plinth would say the query touches one table
    // when it touches it twice, which is the misreading this shape exists to stop.
    const graph = joinGraph([
      alias('store_product', 'store_product', 'BASE'),
      alias('store_category', 'store_category', 'INNER', 'store_product', 'category_id'),
      alias('T3', 'store_category', 'INNER', 'store_product', 'category_id'),
    ])
    expect(graph.nodes).toHaveLength(3)
    expect(graph.nodes.filter((node) => node.duplicate).map((n) => n.alias)).toEqual(['T3'])
  })

  it('never separates two nodes at the same depth by nothing', () => {
    // Siblings that share a position are one plinth as far as the eye goes.
    const graph = joinGraph([
      alias('a', 'a', 'BASE'),
      alias('b', 'b', 'INNER', 'a', 'x'),
      alias('c', 'c', 'INNER', 'a', 'y'),
    ])
    const siblings = graph.nodes.filter((node) => node.depth === 1)
    expect(siblings).toHaveLength(2)
    expect(siblings[0]!.z).not.toBe(siblings[1]!.z)
  })

  it('matches the canonical trace, which is the query the city actually shows', () => {
    const trace = traceRequest('GET', '/p/aeron-chair/')
    const withOrm = trace.stages.filter((stage) => stage.orm)
    expect(withOrm.length).toBeGreaterThan(0)

    for (const stage of withOrm) {
      const graph = joinGraph(stage.orm!.aliases)
      // One node per row of alias_map, always. A graph that dropped or invented a
      // table would disagree with the SQL printed beside it.
      expect(graph.nodes, stage.symbol).toHaveLength(stage.orm!.aliases.length)
      // And never more edges than joins.
      const joins = stage.orm!.aliases.filter((entry) => entry.join !== 'BASE')
      expect(graph.edges.length, stage.symbol).toBeLessThanOrEqual(joins.length)
    }
  })
})

describe('rowLayout and _result_cache', () => {
  it('tells None apart from an empty list', () => {
    /*
     * The distinction the ORM District exists to teach. `_result_cache` is None
     * until the query runs; an evaluated query that matched nothing has an empty
     * list. Both draw zero pallets, so the *yard* has to carry the difference —
     * and code that collapses them here would make that impossible.
     */
    expect(palletsFor(null, 12)).toBe(0)
    expect(palletsFor(0, 12)).toBe(0)
    expect(isEvaluated(null)).toBe(false)
    expect(isEvaluated(0)).toBe(true)
  })

  it('never draws more pallets than the yard can hold', () => {
    expect(palletsFor(500, 12)).toBe(12)
    expect(palletsFor(4, 12)).toBe(4)
  })

  it('fills in a stable order, so a pallet never moves as more arrive', () => {
    // Pallets are revealed one at a time as the cache fills. If slot 3 moved when
    // slot 4 appeared, the fill would read as a reshuffle rather than an arrival.
    const four = rowLayout(4, 3, 2)
    const six = rowLayout(6, 3, 2)
    for (let i = 0; i < four.slots.length; i += 1) {
      expect(six.slots[i], `slot ${i}`).toEqual(four.slots[i])
    }
  })

  it('starts a new tier only once a tier is full', () => {
    const layout = rowLayout(7, 3, 2)
    expect(layout.perTier).toBe(6)
    expect(layout.slots.slice(0, 6).every((slot) => slot.tier === 0)).toBe(true)
    expect(layout.slots[6]!.tier).toBe(1)
  })

  it('draws nothing for a query that has not run', () => {
    expect(rowLayout(0, 3, 2).slots).toEqual([])
  })

  it('matches what the canonical trace reports', () => {
    // The city's own numbers, so the pallets cannot disagree with the ledger the
    // inspector prints beside them.
    const trace = traceRequest('GET', '/p/aeron-chair/')
    const evaluated = trace.stages
      .map((stage) => stage.orm?.resultCache)
      .filter((value): value is number => typeof value === 'number')
    expect(evaluated.length).toBeGreaterThan(0)
    for (const count of evaluated) {
      expect(palletsFor(count, 12)).toBeLessThanOrEqual(count)
    }
  })
})

describe('nestedStack', () => {
  it('contains every chamber strictly inside the one before it', () => {
    // The claim SPEC §3.6 makes: a savepoint is a marker *inside* a transaction,
    // not a step after it. Rolling back to one leaves the transaction open, and
    // two chambers side by side would say the opposite.
    for (const levels of [1, 2, 3, 5]) {
      const layout = nestedStack(levels, 4, 6)
      expect(layout.frames, `levels=${levels}`).toHaveLength(levels)
      expect(isNested(layout), `levels=${levels}`).toBe(true)
    }
  })

  it('never lets a chamber match its parent, however deep', () => {
    // Equal extents read as one thick wall and the containment disappears.
    const layout = nestedStack(6, 4, 6)
    for (let i = 1; i < layout.frames.length; i += 1) {
      expect(layout.frames[i]!.half).toBeLessThan(layout.frames[i - 1]!.half)
    }
  })

  it('draws nothing for no nesting at all', () => {
    expect(nestedStack(0, 4, 6).frames).toEqual([])
  })
})

describe('nestedAtomicFrames', () => {
  it('opens the outermost block with BEGIN and the rest with savepoints', () => {
    /*
     * The distinction the Atomic Airlock exists to show. Django's outermost
     * `atomic` is a real transaction; every block inside it is a savepoint, and
     * savepoints only get allocated once there is already a transaction to mark.
     */
    const frames = nestedAtomicFrames(3)
    expect(frames).toHaveLength(3)
    expect(frames[0]!.opens).toBe('BEGIN')
    expect(frames[0]!.savepoint).toBeNull()
    expect(frames[0]!.closes).toBe('COMMIT')

    for (const frame of frames.slice(1)) {
      expect(frame.opens.startsWith('SAVEPOINT ')).toBe(true)
      expect(frame.savepoint).not.toBeNull()
      expect(frame.closes).toBe(`RELEASE SAVEPOINT ${frame.savepoint}`)
    }
  })

  it('names savepoints the way Django does', () => {
    // `s{thread_ident}_x{n}`, quoted. The city models a single thread, so s1.
    const frames = nestedAtomicFrames(3)
    expect(frames[1]!.savepoint).toBe('"s1_x1"')
    expect(frames[2]!.savepoint).toBe('"s1_x2"')
  })

  it('reports depth in order, outermost first', () => {
    expect(nestedAtomicFrames(4).map((frame) => frame.depth)).toEqual([0, 1, 2, 3])
  })
})

describe('rackLayout', () => {
  const fields = CHECKOUT_FORM.fields.map((field) => field.name)

  it('lays every field in every rack, so the racks stay parallel', () => {
    const form = createForm(CHECKOUT_FORM, null)
    const layout = rackLayout({
      fields,
      cleanedData: form.cleanedData,
      errors: form.errors,
    })
    expect(layout.slots).toHaveLength(fields.length * RACKS.length)
    for (const rack of RACKS) {
      expect(layout.slots.filter((slot) => slot.rack === rack)).toHaveLength(fields.length)
    }
  })

  it('leaves a failing field absent from cleaned_data, and only that field', () => {
    /*
     * The whole point of the shape. Django *deletes* the key from cleaned_data
     * when a field fails, so the slot is empty rather than holding a null — and a
     * reader who has been bitten by `cleaned_data['x']` raising KeyError sees why
     * here. Asserted as an equality between two independently derived lists so it
     * cannot pass by both being empty.
     */
    const bad = createForm(CHECKOUT_FORM, {
      ...validPayload(),
      quantity: 'not-a-number',
    })
    expect(bad.isValid()).toBe(false)

    const layout = rackLayout({
      fields,
      cleanedData: bad.cleanedData,
      errors: bad.errors,
    })

    const failed = failedFields(layout).filter((name) => fields.includes(name))
    expect(failed).toContain('quantity')
    expect([...missingFromCleanedData(layout)].sort()).toEqual([...failed].sort())
  })

  it('fills every cleaned_data slot when the form validates', () => {
    const good = createForm(CHECKOUT_FORM, validPayload())
    expect(good.isValid()).toBe(true)

    const layout = rackLayout({
      fields,
      cleanedData: good.cleanedData,
      errors: good.errors,
    })
    expect(missingFromCleanedData(layout)).toEqual([])
    expect(failedFields(layout)).toEqual([])
  })

  it('collects every failure rather than stopping at the first', () => {
    // full_clean() runs every field. A rack showing one error when two fields
    // failed would teach fail-fast validation, which Django does not do.
    const twoBad = createForm(CHECKOUT_FORM, {
      ...validPayload(),
      quantity: 'nope',
      email: '',
    })
    const layout = rackLayout({
      fields,
      cleanedData: twoBad.cleanedData,
      errors: twoBad.errors,
    })
    expect(failedFields(layout).length).toBeGreaterThanOrEqual(2)
  })
})

/** A payload every field accepts, so a test can spoil exactly one thing. */
function validPayload(): Record<string, string> {
  const payload: Record<string, string> = {}
  for (const field of CHECKOUT_FORM.fields) {
    payload[field.name] = field.type === 'int' ? '2' : `${field.name}@example.com`
  }
  return payload
}
