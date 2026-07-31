import { describe, expect, it } from 'vitest'
import { CATALOGUE, archEntryId, isBuilding, lookup, search } from './catalogue'
import { MIDDLEWARE } from './middleware'

const DISTRICT_IDS = [
  'client-sky',
  'city-hall',
  'gateway',
  'middleware-row',
  'resolver-junction',
  'view-quarter',
  'template-works',
  'validation-hall',
  'auth-precinct',
  'admin-annex',
  'signals-tower',
  'orm-district',
  'migrations-yard',
  'harbor-wall',
  'static-depot',
  'cache-warehouse',
  'command-depot',
] as const

/** Things that are genuinely not Django code, and so have no module. */
const NOT_DJANGO = new Set(['client-sky', 'harbor-wall'])

describe('CATALOGUE', () => {
  it('covers every district', () => {
    for (const id of DISTRICT_IDS) {
      expect(lookup(id), id).toBeDefined()
    }
  })

  it('covers every arch', () => {
    for (const [index, entry] of MIDDLEWARE.entries()) {
      const catalogued = lookup(archEntryId(index))
      expect(catalogued, entry.name).toBeDefined()
      expect(catalogued?.symbols).toContain(entry.name)
    }
  })

  it('explains everything it lists', () => {
    // The exit test for M3: no building may be pickable and then have
    // nothing to say. A placeholder inspector is worse than no inspector.
    for (const entry of CATALOGUE) {
      expect(entry.summary.length, entry.id).toBeGreaterThan(30)
      expect(entry.spec, entry.id).toMatch(/^§/)
      expect(entry.name.length, entry.id).toBeGreaterThan(0)
    }
  })

  it('points Django things at Django modules', () => {
    for (const entry of CATALOGUE.filter(isBuilding)) {
      if (NOT_DJANGO.has(entry.id)) {
        expect(entry.module, entry.id).toBeNull()
        continue
      }
      expect(entry.module, entry.id).toMatch(/^django\//)
      expect(entry.symbols.length, entry.id).toBeGreaterThan(0)
    }
  })

  it('names real symbols rather than paraphrases', () => {
    // Internals-forward: an inspector that says "the router" instead of
    // URLResolver is the thing this project exists not to be.
    for (const entry of CATALOGUE) {
      for (const symbol of entry.symbols) {
        expect(symbol, `${entry.id}: ${symbol}`).toMatch(/^[A-Za-z_][\w.]*$/)
      }
    }
  })

  it('has no duplicate ids', () => {
    const ids = CATALOGUE.map((entry) => entry.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('search', () => {
  it('finds a district by name', () => {
    expect(search('harbor').map((entry) => entry.id)).toContain('harbor-wall')
  })

  it('finds a district by the Django symbol it models', () => {
    // Someone who has read the traceback searches for the class, not the
    // district name they have never heard of.
    expect(search('URLResolver').map((entry) => entry.id)).toContain(
      'resolver-junction',
    )
    expect(search('_fetch_all').map((entry) => entry.id)).toContain('orm-district')
  })

  it('ignores case', () => {
    expect(search('queryset').length).toBeGreaterThan(0)
  })

  it('returns everything for an empty query', () => {
    expect(search('')).toHaveLength(CATALOGUE.length)
  })

  it('returns nothing for a query that matches nothing', () => {
    expect(search('zzzzzznope')).toEqual([])
  })

  it('ranks a name match above a mention in the summary', () => {
    const results = search('middleware')
    expect(results[0]?.id).toMatch(/middleware-row|arch-/)
  })
})
