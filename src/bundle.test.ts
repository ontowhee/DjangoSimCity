import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const DIST = join(ROOT, 'dist')
const ASSETS = join(DIST, 'assets')

beforeAll(() => {
  if (!existsSync(ASSETS)) {
    execFileSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'ignore' })
  }
}, 180_000)

interface Chunk {
  readonly name: string
  readonly source: string
  readonly bytes: number
}

const chunks = (): Chunk[] =>
  readdirSync(ASSETS)
    .filter((name) => name.endsWith('.js'))
    .map((name) => {
      const source = readFileSync(join(ASSETS, name), 'utf8')
      return { name, source, bytes: source.length }
    })

/**
 * What a visitor downloads before anything is rendered.
 *
 * Taken from the built index.html rather than guessed, so this keeps working
 * if the chunking strategy changes.
 */
function entryChunk(): Chunk {
  const html = readFileSync(join(DIST, 'index.html'), 'utf8')
  const match = html.match(/src="[^"]*assets\/([^"]+\.js)"/)
  expect(match, 'no module script found in dist/index.html').toBeTruthy()

  const entry = chunks().find((chunk) => chunk.name === match![1])
  expect(entry, `entry chunk ${match![1]} not found`).toBeDefined()
  return entry!
}

describe('what a visitor downloads', () => {
  it('does not include Pyodide', () => {
    // A regression here costs every visitor tens of megabytes for a feature
    // most of them have not asked for. See CLAUDE.md.
    const entry = entryChunk()
    expect(entry.source).not.toContain('pyodide')
    expect(entry.source).not.toContain('loadPyodide')
  })

  it('does not include the Python that configures Django', () => {
    // Matched on strings unique to the loader. Note that "django.setup()"
    // would be a false positive: the city labels a building with it.
    const entry = entryChunk()
    expect(entry.source).not.toContain('micropip')
    expect(entry.source).not.toContain('django_simcity_urls')
    expect(entry.source).not.toContain('settings.configure')
  })

  it('stays within reach of a cold cache', () => {
    // three.js is most of it. If this creeps, something large has been
    // imported eagerly that should have been lazy.
    expect(entryChunk().bytes).toBeLessThan(1_200_000)
  })

  it('ships the city itself', () => {
    // Guards the assertions above against passing because nothing was built.
    const entry = entryChunk()
    expect(entry.source).toContain('middleware-row')
    expect(entry.source).toContain('URLResolver.resolve')
  })
})

describe('the ground truth chunk', () => {
  it('is built, but separately', () => {
    // Split out means fetched on click. Present in the build, absent from
    // the page until someone asks the question.
    const lazy = chunks().filter((chunk) => chunk.source.includes('loadPyodide'))
    expect(lazy, 'no chunk contains the Pyodide loader').toHaveLength(1)
    expect(lazy[0]!.name).not.toBe(entryChunk().name)
  })

  it('is small, because it only fetches the real thing', () => {
    const lazy = chunks().find((chunk) => chunk.source.includes('loadPyodide'))!
    expect(lazy.bytes).toBeLessThan(50_000)
  })

  it('carries the store models, and the entry does not', () => {
    // The Python that declares the six models belongs with the runtime that
    // imports it. It is a couple of kilobytes, but the rule is the rule: it
    // is only useful to someone who asked to run real Django.
    const entry = entryChunk()
    expect(entry.source).not.toContain('DJANGO_ALLOW_ASYNC_UNSAFE')
    expect(entry.source).not.toContain('models.SlugField')

    const lazy = chunks().find((chunk) => chunk.source.includes('loadPyodide'))!
    expect(lazy.source).toContain('models.SlugField')
    expect(lazy.source).toContain('AUTH_USER_MODEL')
  })
})
