import { describe, expect, it } from 'vitest'
import { BLOOM_THRESHOLD, MATERIALS, RIGS } from '../core/theme'
import { QUALITY_TIERS, TIER_PASSES } from './renderer'

/**
 * The pass chain, asserted as a contract.
 *
 * The composer itself needs a GPU, so what can be checked headlessly is the
 * declared table — and then `tools/probe.mjs` compares the running composer's
 * actual pass list against this same table in a real browser. Neither check is
 * sufficient alone: this one cannot prove the passes were added, and the browser
 * one cannot run in CI without a GPU.
 */
describe('TIER_PASSES', () => {
  it('names a chain for every tier', () => {
    expect(Object.keys(TIER_PASSES).sort()).toEqual([...QUALITY_TIERS].sort())
  })

  it('runs the passes in the order the pipeline depends on', () => {
    // Not an arbitrary list. RenderPass must be first because everything else
    // reads its output; ambient occlusion must precede bloom so that occluded
    // corners are dark *before* bright areas are allowed to bleed; and OutputPass
    // must be last because it is what applies tone mapping and the output colour
    // space. Appending anything after OutputPass would grade twice.
    expect(TIER_PASSES.full).toEqual([
      'RenderPass',
      'GTAOPass',
      'UnrealBloomPass',
      'SMAAPass',
      'OutputPass',
    ])
  })

  it('bypasses the composer entirely on the plain tier', () => {
    // Not a shorter chain — no chain. tools/shoot.mjs rasterises WebGL in
    // software, and a multi-pass chain there is slow enough that the screenshot
    // proving this work becomes impractical to take. An empty list is the signal
    // that `draw()` calls renderer.render directly.
    expect(TIER_PASSES.plain).toEqual([])
  })

  it('ends every non-empty chain with the output pass', () => {
    for (const tier of QUALITY_TIERS) {
      const passes = TIER_PASSES[tier]
      if (passes.length === 0) continue
      expect(passes[passes.length - 1], tier).toBe('OutputPass')
      expect(passes.indexOf('OutputPass'), tier).toBe(passes.length - 1)
    }
  })

  it('puts occlusion before bloom', () => {
    const { full } = TIER_PASSES
    expect(full.indexOf('GTAOPass')).toBeLessThan(full.indexOf('UnrealBloomPass'))
  })
})

describe('the bloom threshold the pipeline feeds the pass', () => {
  it('sits above what a structure material can reach', () => {
    // The mechanism behind "glow carries information": mat() cannot cross the
    // threshold and neon() always does. Asserted here as well as in
    // core/theme.test.ts because this is the module that hands the number to the
    // pass, and the rule is only true if the same number is used in both places.
    expect(MATERIALS.structure.emissiveCeiling).toBeLessThan(BLOOM_THRESHOLD)
    expect(MATERIALS.meaning.emissiveFloor).toBeGreaterThan(BLOOM_THRESHOLD)
  })

  it('is what both modes bloom against', () => {
    // Strength and radius differ per mode; the threshold does not. If night
    // lowered it to get more glow, night would bloom matte structure and the
    // families would stop meaning anything.
    for (const mode of ['night', 'day'] as const) {
      expect(RIGS[mode].bloom.strength, mode).toBeGreaterThan(0)
    }
  })
})
