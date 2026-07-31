import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CATALOGUE, docsUrl, isBuilding, search, sourceUrl } from './catalogue'
import { DISCLOSURES, disclosureFor } from './disclosures'
import { KNOBS } from './settings'
import { traceRequest } from './trace'

/**
 * The rule with teeth.
 *
 * CLAUDE.md says never to guess a symbol, and CONTRIBUTING.md says a building
 * is a factual claim about the Django source. Neither had anything enforcing
 * it: an entry could name a class that does not exist and nothing would fail.
 *
 * These tests make the claim checkable. Every symbol a building names must
 * come with a way for a reader to go and look — a source file and a page of
 * documentation, both pinned to the modelled version, so that a Django
 * version bump is an audit rather than a string edit.
 */

const cited = CATALOGUE.filter((entry) => entry.symbols.length > 0)

describe('every building cites its source', () => {
  it('names a Python module for every symbol it claims', () => {
    const uncited = cited.filter((entry) => entry.module === null).map((entry) => entry.id)
    expect(uncited).toEqual([])
  })

  it('names a documentation page for every symbol it claims', () => {
    const undocumented = cited
      .filter((entry) => (entry.docs ?? []).length === 0)
      .map((entry) => entry.id)
    expect(undocumented).toEqual([])
  })

  it('points at a real Django module path rather than a paraphrase', () => {
    for (const entry of cited) {
      expect(entry.module).toMatch(/^django\/[\w/]+\.py$/)
    }
  })

  it('stores documentation as paths, so the version lives in one place', () => {
    // A full URL in an entry is a version that can drift on its own. Paths
    // are relative and the version is applied once, by docsUrl().
    for (const entry of CATALOGUE) {
      for (const path of entry.docs ?? []) {
        expect(path).not.toMatch(/^https?:/)
        expect(path.startsWith('/')).toBe(false)
        expect(path.endsWith('/')).toBe(true)
      }
    }
  })
})

describe('every citation is pinned to the modelled version', () => {
  it('sends source links to the branch the city models', () => {
    // Not `main`. The city models 6.0, so a reader following a link must
    // land on 6.0 — otherwise the citation quietly stops being evidence.
    expect(sourceUrl('django/db/models/query.py')).toBe(
      'https://github.com/django/django/blob/stable/6.0.x/django/db/models/query.py',
    )
  })

  it('sends documentation links to the version the city models', () => {
    expect(docsUrl('ref/models/querysets/')).toBe(
      'https://docs.djangoproject.com/en/6.0/ref/models/querysets/',
    )
  })

  it('pins every entry, not just the ones spot-checked above', () => {
    for (const entry of CATALOGUE) {
      if (entry.module !== null) {
        expect(sourceUrl(entry.module)).toContain('/blob/stable/6.0.x/')
      }
      for (const path of entry.docs ?? []) {
        expect(docsUrl(path)).toContain('/en/6.0/')
      }
    }
  })
})

describe('SPEC.md §6 is mirrored in-app', () => {
  /** The numbered disclosures, read straight out of the document. */
  const fromSpec = (): readonly string[] => {
    const spec = readFileSync(new URL('../../SPEC.md', import.meta.url), 'utf8')
    const section = spec.slice(spec.indexOf('## 6. Disclosed simplifications'))
    const body = section.slice(0, (section.indexOf('\n## ', 1) + 1 || section.length + 1) - 1)
    return [...body.matchAll(/^\d+\.\s+\*\*(.+?)\*\*/gm)].map((match) => match[1]!)
  }

  it('carries every simplification the document discloses', () => {
    // SPEC.md §6 opens with "Maintained here and mirrored in-app". It was not
    // mirrored anywhere; the promise was the only thing keeping it true.
    expect(DISCLOSURES.map((disclosure) => disclosure.title)).toEqual(fromSpec())
  })

  it('says something about each one, not just its headline', () => {
    for (const disclosure of DISCLOSURES) {
      expect(disclosure.detail.length).toBeGreaterThan(20)
    }
  })

  it('puts every disclosure where someone can actually find it', () => {
    // Mirrored in-app means reachable, not merely present in a module. A
    // disclosure nobody can search for is not disclosed.
    for (const disclosure of DISCLOSURES) {
      const term = disclosure.title.split(' ')[0]!.replace(/[^A-Za-z]/g, '')
      const found = search(term).some((entry) => entry.spec === '§6')
      expect(found, `searching "${term}" surfaces no disclosure`).toBe(true)
    }
  })

  it('does not ask the city to build geometry for a disclosure', () => {
    // Notes are not buildings. The no-orphans test would otherwise demand a
    // mesh named `disclosure-3`.
    for (const entry of CATALOGUE.filter((candidate) => candidate.spec === '§6')) {
      expect(isBuilding(entry)).toBe(false)
    }
  })

  it('names the simplification at the district where it is felt', () => {
    // Concurrency is flattened in the Client Sky, and the database is opaque
    // at the Harbor Wall. Standing there should say so.
    expect(disclosureFor('client-sky')?.detail).toContain('One request')
    expect(disclosureFor('harbor-wall')?.detail).toContain('PGSimCity')
    expect(disclosureFor('view-quarter')).toBeUndefined()
  })
})

describe('the city uses Django\'s own words', () => {
  it('never calls a non-middleware stage a middleware', () => {
    // CLAUDE.md's vocabulary rule, enforced. The timeline once described
    // QuerySet._chain as "this middleware does nothing here", which is two
    // wrong words in a district that has neither.
    const trace = traceRequest('GET', '/p/aeron-chair/')
    for (const stage of trace.stages) {
      if (stage.district === 'middleware-row') continue
      expect(JSON.stringify(stage.detail).toLowerCase()).not.toContain('middleware')
    }
  })

  it('keeps Manager and QuerySet as different buildings', () => {
    // Product.objects is a Manager. Product.objects.all() is a QuerySet. A
    // single building called "QuerySet" would blur them.
    const ids = CATALOGUE.filter((entry) => entry.district === 'orm-district').map((e) => e.id)
    expect(ids).toContain('manager-gatehouse')
    expect(ids).toContain('queryset-yard')
  })
})

describe('every knob can be felt', () => {
  it('is reachable by the name someone read in a settings file', () => {
    // A knob nobody can find is decoration, and PGSimCity's audit found ten
    // that were modelled wrongly precisely because nothing exercised them.
    for (const knob of KNOBS) {
      expect(search(knob.name).length, `searching "${knob.name}" finds nothing`).toBeGreaterThan(0)
    }
  })

  it('describes what changes, not that it exists', () => {
    for (const knob of KNOBS) {
      expect(knob.observable).not.toMatch(/^(enables|disables|turns on|sets)/i)
      expect(knob.observable.length).toBeGreaterThan(40)
    }
  })

  it('cites the module that reads it', () => {
    for (const knob of KNOBS) {
      expect(sourceUrl(knob.module)).toContain('/blob/stable/6.0.x/django/')
    }
  })
})
