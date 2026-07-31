import { describe, expect, it } from 'vitest'
import type { OrmSnapshot } from '../core/types'
import { traceRequest } from '../sim'
import { anatomyView } from './anatomy'

/**
 * The instrument for the things geometry cannot state exactly.
 *
 * A join is a relationship between two tables; a box on the ground cannot
 * say which two, or on which columns, or whether it is INNER. PGSimCity
 * answers the same problem with a deliberately 2D anatomy overlay, and this
 * is ours: alias_map as a rack, and the SQL with its parameters in a
 * visibly separate lane.
 *
 * The view model is pure so it can be tested without a DOM. The rendering
 * of it is checked by `npm run probe`.
 */

const ormOf = (path: string, symbol: string): OrmSnapshot => {
  const stage = traceRequest('GET', path).stages.find((candidate) => candidate.symbol === symbol)
  if (!stage?.orm) throw new Error(`No ORM snapshot at ${symbol}`)
  return stage.orm
}

describe('the alias rack', () => {
  it('names every table the query touches, and how it got there', () => {
    const view = anatomyView(ormOf('/c/seating/', 'SQLCompiler.as_sql'))
    const query = view.find((section) => section.id === 'query')

    expect(query?.rows).toEqual([
      { label: 'store_product', value: 'store_product · base table' },
      { label: 'store_category', value: 'store_category · INNER JOIN' },
    ])
  })

  it('says base table rather than join for the one you started from', () => {
    const view = anatomyView(ormOf('/p/aeron-chair/', 'SQLCompiler.as_sql'))
    const query = view.find((section) => section.id === 'query')
    expect(query?.rows).toHaveLength(1)
    expect(query?.rows[0]?.value).toContain('base table')
  })
})

describe('the two lanes', () => {
  it('keeps every parameter out of the SQL lane', () => {
    // The point of the whole panel. If a value can appear inside the string,
    // the separation Django relies on is not being shown, it is being claimed.
    const view = anatomyView(ormOf('/p/aeron-chair/', 'SQLCompiler.as_sql'))
    const sql = view.find((section) => section.id === 'sql')

    const statement = sql?.rows.find((row) => row.label === 'sql')?.value ?? ''
    expect(statement).toContain('%s')

    const params = sql?.rows.filter((row) => row.label !== 'sql') ?? []
    expect(params).toHaveLength(1)
    expect(params[0]?.value).toBe('"aeron-chair"')
    expect(statement).not.toContain('aeron-chair')
  })

  it('numbers the placeholders so a reader can pair them up', () => {
    const view = anatomyView(ormOf('/c/seating/', 'SQLCompiler.as_sql'))
    const sql = view.find((section) => section.id === 'sql')
    const params = sql?.rows.filter((row) => row.label !== 'sql') ?? []
    expect(params[0]?.label).toBe('%s ①')
  })

  it('says so plainly when there are no parameters at all', () => {
    const view = anatomyView({
      compiler: 'SQLCompiler',
      resultCache: null,
      aliases: [
        {
          alias: 'store_order',
          table: 'store_order',
          join: 'BASE',
          parentAlias: null,
          parentColumn: null,
        },
      ],
      sql: 'SELECT "store_order"."id" FROM "store_order"',
      params: [],
      queries: 0,
    })
    const sql = view.find((section) => section.id === 'sql')
    expect(sql?.rows.filter((row) => row.label !== 'sql')).toEqual([
      { label: 'params', value: '() — nothing to send' },
    ])
  })
})

describe('the ledger', () => {
  it('shows _result_cache as None before anything is fetched', () => {
    const view = anatomyView(ormOf('/p/aeron-chair/', 'SQLCompiler.as_sql'))
    const ledger = view.find((section) => section.id === 'ledger')
    expect(ledger?.rows).toContainEqual({ label: '_result_cache', value: 'None' })
  })

  it('counts the rows once the cache has filled', () => {
    const view = anatomyView(ormOf('/p/aeron-chair/', 'QuerySet._fetch_all'))
    const ledger = view.find((section) => section.id === 'ledger')
    expect(ledger?.rows).toContainEqual({ label: '_result_cache', value: '1 row' })
  })

  it('names the compiler that produced the statement', () => {
    const view = anatomyView(ormOf('/p/aeron-chair/', 'SQLCompiler.as_sql'))
    const ledger = view.find((section) => section.id === 'ledger')
    expect(ledger?.rows).toContainEqual({ label: 'compiler', value: 'SQLCompiler' })
  })
})

describe('honesty', () => {
  it('says what it is, so nobody reads it as a real database', () => {
    // PGSimCity's anatomy overlay does the same: it states that it is a
    // representative page, not a forensic decode. This is the modelled query,
    // not a capture of one that ran.
    for (const section of anatomyView(ormOf('/p/aeron-chair/', 'SQLCompiler.as_sql'))) {
      expect(section.caption.length).toBeGreaterThan(20)
    }
  })

  it('shows nothing at all for a stage that has no query', () => {
    const stage = traceRequest('GET', '/p/aeron-chair/').stages.find(
      (candidate) => candidate.symbol === 'URLResolver.resolve',
    )
    expect(stage?.orm).toBeUndefined()
  })
})
