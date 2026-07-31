import { describe, expect, it } from 'vitest'
import { KNOBS, defaultSettings, knobFor, type Settings } from './settings'
import { createConnection, managerFor } from './orm'
import { traceRequest } from './trace'

/**
 * A knob nobody can feel is decoration.
 *
 * PGSimCity audited twenty-three configuration knobs and found ten that were
 * modelled wrongly. Every knob here has to change something a reader can
 * point at — a query that appears, a statement that changes, a ledger that
 * goes dark. Existence is not a test.
 */

const withSettings = (overrides: Partial<Settings>): Settings => ({
  ...defaultSettings(),
  ...overrides,
})

describe('every knob is a real setting', () => {
  it('names the Django setting it stands for', () => {
    for (const knob of KNOBS) {
      expect(knob.setting).toMatch(/^[A-Z_]+(\['[a-z]+'\]\['[A-Z_]+'\])?$/)
      expect(knob.module).toMatch(/^django\/.+\.py$/)
    }
  })

  it('says what changes when you turn it', () => {
    for (const knob of KNOBS) {
      expect(knob.observable.length).toBeGreaterThan(20)
    }
  })
})

describe('DEBUG', () => {
  it('is the only reason connection.queries has anything in it', () => {
    // The ledger board people rely on in development does not exist in
    // production. Worth being able to switch off and see.
    const loud = createConnection({ debug: true })
    const quiet = createConnection({ debug: false })

    const rows = managerFor('Order', quiet).all().toArray()
    managerFor('Order', loud).all().toArray()

    expect(rows.length).toBeGreaterThan(0)
    expect(quiet.queries).toEqual([])
    expect(loud.queries).toHaveLength(1)
  })

  it('is wired to the knob rather than to a literal', () => {
    expect(knobFor('DEBUG')?.apply(defaultSettings(), false).DEBUG).toBe(false)
  })
})

describe('ATOMIC_REQUESTS', () => {
  it('puts the whole view inside a transaction', () => {
    // BaseHandler.make_view_atomic wraps the view itself, so every query it
    // makes — and every one the template makes afterwards — is in one block.
    const wrapped = traceRequest('GET', '/p/aeron-chair/', withSettings({ ATOMIC_REQUESTS: true }))
    const symbols = wrapped.stages.map((stage) => stage.symbol)

    expect(symbols).toContain('BaseHandler.make_view_atomic')
    const open = symbols.indexOf('BaseHandler.make_view_atomic')
    const view = symbols.indexOf('product_detail')
    expect(open).toBeLessThan(view)
  })

  it('is off by default, and then the view is not wrapped', () => {
    const plain = traceRequest('GET', '/p/aeron-chair/')
    expect(plain.stages.map((stage) => stage.symbol)).not.toContain(
      'BaseHandler.make_view_atomic',
    )
  })

  it('commits after the response is built, not when the view returns', () => {
    const wrapped = traceRequest('GET', '/p/aeron-chair/', withSettings({ ATOMIC_REQUESTS: true }))
    const symbols = wrapped.stages.map((stage) => stage.symbol)
    const render = symbols.indexOf('NodeList.render')
    const commit = symbols.lastIndexOf('BaseHandler.make_view_atomic')
    expect(commit).toBeGreaterThan(render)
  })
})

describe('CONN_MAX_AGE', () => {
  it('closes the connection between requests when it is 0', () => {
    // The default. close_old_connections runs on request_started and
    // request_finished, and at 0 every request opens a new connection.
    const trace = traceRequest('GET', '/p/aeron-chair/', withSettings({ CONN_MAX_AGE: 0 }))
    const closes = trace.stages.filter((stage) => stage.symbol === 'close_old_connections')
    expect(closes).toHaveLength(2)
    expect(closes.every((stage) => stage.acts)).toBe(true)
  })

  it('keeps it open when it is not', () => {
    const trace = traceRequest('GET', '/p/aeron-chair/', withSettings({ CONN_MAX_AGE: 600 }))
    const closes = trace.stages.filter((stage) => stage.symbol === 'close_old_connections')
    expect(closes).toHaveLength(2)
    // Still traversed — the signal fires either way. It just does nothing.
    expect(closes.every((stage) => stage.acts)).toBe(false)
  })
})

describe('determinism', () => {
  it('produces an identical trace for identical settings', () => {
    const settings = withSettings({ ATOMIC_REQUESTS: true, CONN_MAX_AGE: 600 })
    expect(traceRequest('GET', '/p/aeron-chair/', settings)).toEqual(
      traceRequest('GET', '/p/aeron-chair/', settings),
    )
  })
})
