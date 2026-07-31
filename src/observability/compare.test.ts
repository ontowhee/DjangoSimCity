import { describe, expect, it } from 'vitest'
import {
  GROUND_TRUTH_PATH,
  diffGroundTruth,
  modeledFacts,
  summarise,
} from './compare'
import { RECORDED_GROUND_TRUTH } from './recorded'

const modeled = modeledFacts(GROUND_TRUTH_PATH)

describe('the model against reality', () => {
  it('agrees with a real Django 6.0 run in every respect', () => {
    // The strongest claim this project makes. If it ever fails, the city is
    // lying and the city is what changes — not this test.
    expect(diffGroundTruth(RECORDED_GROUND_TRUTH, modeled)).toEqual([])
  })

  it('lists the same middleware, in the same order', () => {
    expect(modeled.middleware).toEqual(RECORDED_GROUND_TRUTH.middleware)
  })

  it('resolves to the same view, by the same name and route', () => {
    expect(modeled.urlName).toBe(RECORDED_GROUND_TRUTH.urlName)
    expect(modeled.route).toBe(RECORDED_GROUND_TRUTH.route)
    expect(modeled.kwargs).toEqual(RECORDED_GROUND_TRUTH.kwargs)
  })

  it('models the Django series it says it models', () => {
    expect(RECORDED_GROUND_TRUTH.version.startsWith(modeled.version)).toBe(true)
  })
})

describe('the compiled SQL, character for character', () => {
  it('produces the same statement Django produces, for every view that queries', () => {
    // The strongest claim available. Everywhere else the two sides are
    // compared on structure; here they are compared on the exact string
    // SQLCompiler.as_sql() returns, including quoting, column order, and
    // where the %s placeholders fall.
    expect(diffGroundTruth(RECORDED_GROUND_TRUTH, modeled)).toEqual([])

    for (const [view, real] of Object.entries(RECORDED_GROUND_TRUTH.compiled)) {
      expect(modeled.compiled[view], `no modelled query for ${view}`).toBeDefined()
      expect(modeled.compiled[view]?.sql, view).toBe(real.sql)
      expect(modeled.compiled[view]?.params, view).toEqual(real.params)
    }
  })

  it('covers every view the city says makes a query', () => {
    // A view whose SQL is never checked is a claim nobody verified.
    expect(Object.keys(modeled.compiled).sort()).toEqual(
      Object.keys(RECORDED_GROUND_TRUTH.compiled).sort(),
    )
  })

  it('reports a statement that drifts, rather than passing quietly', () => {
    const drifted = {
      ...RECORDED_GROUND_TRUTH,
      compiled: {
        ...RECORDED_GROUND_TRUTH.compiled,
        product_detail: { sql: 'SELECT * FROM "store_product"', params: ['aeron-chair'] },
      },
    }
    expect(diffGroundTruth(drifted, modeled).map((d) => d.field)).toContain(
      'as_sql() · product_detail',
    )
  })

  it('reports a parameter that drifts', () => {
    const drifted = {
      ...RECORDED_GROUND_TRUTH,
      compiled: {
        ...RECORDED_GROUND_TRUTH.compiled,
        product_detail: {
          sql: RECORDED_GROUND_TRUTH.compiled.product_detail!.sql,
          params: ['something-else'],
        },
      },
    }
    expect(diffGroundTruth(drifted, modeled).map((d) => d.field)).toContain(
      'as_sql() params · product_detail',
    )
  })

  it('keeps parameters out of the statements it compares', () => {
    for (const [view, compiled] of Object.entries(RECORDED_GROUND_TRUTH.compiled)) {
      for (const param of compiled.params) {
        expect(compiled.sql, view).not.toContain(param)
      }
    }
  })
})

describe('what Django actually ran', () => {
  it('records the statements the request issued', () => {
    // connection.queries is the interpolated form — what the cursor saw, not
    // what the compiler produced. Both are worth having, and they are not
    // the same thing.
    expect(RECORDED_GROUND_TRUTH.queries.length).toBeGreaterThan(0)
    expect(RECORDED_GROUND_TRUTH.queries.some((sql) => sql.includes('store_product'))).toBe(true)
  })
})

describe('diffGroundTruth', () => {
  it('reports a middleware that reality does not have', () => {
    const differences = diffGroundTruth(
      { ...RECORDED_GROUND_TRUTH, middleware: ['django.middleware.gzip.GZipMiddleware'] },
      modeled,
    )
    expect(differences.map((d) => d.field)).toContain('MIDDLEWARE')
  })

  it('reports middleware listed in a different order', () => {
    // Order is the whole lesson, so a reordering must not pass as a match.
    const reversed = [...RECORDED_GROUND_TRUTH.middleware].reverse()
    const differences = diffGroundTruth(
      { ...RECORDED_GROUND_TRUTH, middleware: reversed },
      modeled,
    )
    expect(differences).toHaveLength(1)
  })

  it('reports a resolver disagreement', () => {
    const differences = diffGroundTruth(
      { ...RECORDED_GROUND_TRUTH, urlName: 'something-else' },
      modeled,
    )
    expect(differences[0]?.field).toBe('ResolverMatch.url_name')
    expect(differences[0]?.modeled).toBe('product-detail')
    expect(differences[0]?.real).toBe('something-else')
  })

  it('ignores the patch version', () => {
    // The city models 6.0, not 6.0.7 specifically.
    expect(
      diffGroundTruth({ ...RECORDED_GROUND_TRUTH, version: '6.0.99' }, modeled),
    ).toEqual([])
  })

  it('reports a major version change', () => {
    const differences = diffGroundTruth(
      { ...RECORDED_GROUND_TRUTH, version: '7.1.0' },
      modeled,
    )
    expect(differences.map((d) => d.field)).toContain('django version')
  })
})

describe('summarise', () => {
  it('says so plainly when everything matches', () => {
    expect(summarise([])).toContain('matches')
  })

  it('admits the model is wrong when it is', () => {
    expect(summarise([{ field: 'x', modeled: 'a', real: 'b' }])).toContain(
      'the model is wrong',
    )
  })
})
