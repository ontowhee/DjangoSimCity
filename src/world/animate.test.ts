import { describe, expect, it } from 'vitest'
import { Color, type Mesh, type MeshStandardMaterial } from 'three'
import { DEFAULT_THEME, THEMES } from '../core/theme'
import { createTracePlayer, traceRequest } from '../sim'
import { createAnimators } from './animate'
import { ORM_WORKS } from './layout'
import { createCity } from './scene'

/**
 * SPEC.md §3.6.1 calls this "the single best animation in the project":
 * chain operations and watch the yard build with zero outbound traffic, then
 * iterate and watch _result_cache fill, then iterate again and watch nothing
 * happen. None of it existed — the mote was the only thing in the city that
 * moved. These tests are what stop it from silently going away again.
 */

const trace = traceRequest('GET', '/p/aeron-chair/')

function harness() {
  const scene = createCity(DEFAULT_THEME)
  const animators = createAnimators(scene)
  const player = createTracePlayer(trace)

  const meshOf = (name: string): Mesh => {
    const found = scene.getObjectByName(name)
    if (!found) throw new Error(`No mesh named ${name}`)
    return found as Mesh
  }
  const colorOf = (name: string): Color =>
    (meshOf(name).material as MeshStandardMaterial).color

  const at = (symbol: string): void => {
    const index = trace.stages.findIndex((stage) => stage.symbol === symbol)
    if (index < 0) throw new Error(`No stage ${symbol}`)
    player.seek(index)
    for (const animator of animators.all()) animator.update(player)
  }

  return { scene, animators, player, meshOf, colorOf, at }
}

const LAZY = new Color(THEMES[DEFAULT_THEME].colors.lazy)
const SQL = new Color(THEMES[DEFAULT_THEME].colors.sql)

const near = (a: Color, b: Color): boolean =>
  Math.abs(a.r - b.r) < 0.02 && Math.abs(a.g - b.g) < 0.02 && Math.abs(a.b - b.b) < 0.02

describe('the QuerySet Yard fills, and only once', () => {
  it('stays cold while the query is being built', () => {
    // Three stops and nothing has left the city. The yard must look like it.
    const { colorOf, at } = harness()

    at('BaseManager.get_queryset')
    expect(near(colorOf('queryset-yard'), LAZY)).toBe(true)

    at('QuerySet._chain')
    expect(near(colorOf('queryset-yard'), LAZY)).toBe(true)

    at('Query.add_q')
    expect(near(colorOf('queryset-yard'), LAZY)).toBe(true)
  })

  it('fills when _fetch_all runs', () => {
    // _result_cache is no longer None. Evaluation is a visible transition.
    const { colorOf, at } = harness()
    at('QuerySet._fetch_all')
    expect(near(colorOf('queryset-yard'), SQL)).toBe(true)
  })

  it('stays warm afterwards, because the cache does', () => {
    // The second pass over the same QuerySet costs nothing, so nothing about
    // the yard may go back to looking unevaluated.
    const { colorOf, at } = harness()
    at('QuerySet._fetch_all')
    at('NodeList.render')
    expect(near(colorOf('queryset-yard'), SQL)).toBe(true)
  })

  it('is cold again for a request that has not reached the ORM', () => {
    const { colorOf, at } = harness()
    at('URLResolver.resolve')
    expect(near(colorOf('queryset-yard'), LAZY)).toBe(true)
  })
})

describe('the frame loop allocates nothing', () => {
  it('reuses the same material and colour objects across frames', () => {
    // CLAUDE.md: allocate at build time, mutate at frame time. A new Color
    // per work per frame is hundreds of objects a second in this district.
    const { scene, animators, player, meshOf } = harness()
    const material = meshOf('queryset-yard').material as MeshStandardMaterial
    const color = material.color

    for (let index = 0; index < trace.stages.length; index += 1) {
      player.seek(index)
      for (const animator of animators.all()) animator.update(player)
    }

    expect(meshOf('queryset-yard').material as MeshStandardMaterial).toBe(material)
    expect((meshOf('queryset-yard').material as MeshStandardMaterial).color).toBe(color)

    // Every work is still present and still its own object. Asserted by name
    // rather than by counting children, because the district now also carries a
    // deck — counting would have made adding the floor look like losing a work.
    const orm = scene.getObjectByName('orm-district')!
    for (const name of ORM_WORKS) {
      expect(orm.getObjectByName(name), name).toBeDefined()
    }
  })
})

describe('_result_cache fills as pallets', () => {
  /** How many cache pallets are visible right now. */
  const shown = (scene: ReturnType<typeof createCity>): number => {
    let count = 0
    scene.traverse((object) => {
      const slot = object.userData.slot
      if (typeof slot === 'string' && slot.startsWith('result-cache:') && object.visible) {
        count += 1
      }
    })
    return count
  }

  it('shows nothing while the query is still being built', () => {
    // A QuerySet holds nothing. _result_cache is None, not an empty list, and the
    // yard has to be empty or the whole laziness lesson is undone.
    const { scene, at } = harness()
    at('Query.add_q')
    expect(shown(scene)).toBe(0)
  })

  it('fills to the row count the trace reports', () => {
    /*
     * Not to an arbitrary number: the pallets have to agree with the ledger the
     * inspector prints beside them. Taken from the trace's own snapshot so the two
     * cannot drift.
     */
    const { scene, at } = harness()
    at('QuerySet._fetch_all')

    const snapshot = trace.stages
      .map((stage) => stage.orm)
      .filter((orm) => orm && orm.resultCache !== null)
      .at(0)
    expect(snapshot, 'no stage reports a filled _result_cache').toBeDefined()
    expect(shown(scene)).toBe(snapshot!.resultCache)
  })

  it('does not empty again when the request moves on', () => {
    // The second pass over the same QuerySet costs nothing *because* the rows are
    // still there. Clearing them would say the cache had been discarded.
    const { scene, at } = harness()
    at('QuerySet._fetch_all')
    const filled = shown(scene)
    at('NodeList.render')
    expect(shown(scene)).toBe(filled)
  })
})

describe('wiring', () => {
  it('registers an animator under the district it drives', () => {
    // An unimported module is not delivered. The registry is how main.ts
    // finds these without knowing what is in the world.
    const { animators } = harness()
    expect(animators.ids()).toContain('orm-district')
  })

  it('follows the theme, so a repaint does not strand a warm building', () => {
    const { colorOf, animators, player, at } = harness()
    at('QuerySet._fetch_all')

    for (const animator of animators.all()) animator.setTheme('day')
    for (const animator of animators.all()) animator.update(player)

    expect(near(colorOf('queryset-yard'), new Color(THEMES.day.colors.sql))).toBe(true)
  })
})
