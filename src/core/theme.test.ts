import { describe, expect, it } from 'vitest'
import {
  BLOOM_THRESHOLD,
  MATERIALS,
  DEFAULT_THEME,
  PALETTE_TOKENS,
  RIGS,
  THEMES,
  type ThemeMode,
} from './theme'

const MODES: readonly ThemeMode[] = ['night', 'day']

describe('THEMES', () => {
  it('defines every documented token in every mode', () => {
    // A token present in one mode and missing in the other is a bug that only
    // shows up when someone toggles the theme. Catch it here instead.
    for (const mode of MODES) {
      expect(Object.keys(THEMES[mode].colors).sort()).toEqual(
        [...PALETTE_TOKENS].sort(),
      )
    }
  })

  it('uses valid 24-bit colour values throughout', () => {
    for (const mode of MODES) {
      for (const [token, value] of Object.entries(THEMES[mode].colors)) {
        expect(value, `${mode}.${token}`).toBeGreaterThanOrEqual(0x000000)
        expect(value, `${mode}.${token}`).toBeLessThanOrEqual(0xffffff)
      }
    }
  })

  it('renders lazy things colder than the things they become', () => {
    // Laziness is Django's defining trait, so `lazy` must read as unevaluated
    // next to the semantic colours it turns into. See SPEC.md §4.
    for (const mode of MODES) {
      const { lazy, sql, template } = THEMES[mode].colors
      expect(saturation(lazy), mode).toBeLessThan(saturation(sql))
      expect(saturation(lazy), mode).toBeLessThan(saturation(template))
    }
  })

  it('separates request and response flow colours', () => {
    // If these two read the same, the reversal — the whole lesson — vanishes.
    for (const mode of MODES) {
      const { 'flow.request': request, 'flow.response': response } =
        THEMES[mode].colors
      expect(request, mode).not.toBe(response)
    }
  })

  it('gives each mode its own background', () => {
    expect(THEMES.night.background).not.toBe(THEMES.day.background)
  })

  it('agrees with the document about which mode opens', async () => {
    /*
     * Two places name the default and they have to match. The stylesheet's base is
     * the night chrome with day as an override, so `index.html` carries the
     * attribute to stop the panels painting dark for a frame — and it is the only
     * thing that sets it at all if WebGL fails and the transcript fallback is what
     * a reader gets. A silent disagreement here shows up as a flash on load, which
     * nobody reports and everybody notices.
     */
    const html = await import('node:fs/promises').then((fs) =>
      fs.readFile(new URL('../../index.html', import.meta.url), 'utf8'),
    )
    const declared = html.match(/<html[^>]*\sdata-theme="([^"]+)"/)?.[1]
    expect(declared, 'index.html has no data-theme on <html>').toBeDefined()
    expect(declared).toBe(DEFAULT_THEME)
  })
})

/** WCAG relative luminance of a packed 0xRRGGBB value. */
function luminance(hex: number): number {
  const channel = (value: number): number => {
    const c = value / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  }
  return (
    0.2126 * channel((hex >> 16) & 0xff) +
    0.7152 * channel((hex >> 8) & 0xff) +
    0.0722 * channel(hex & 0xff)
  )
}

/** Contrast ratio between two packed colours, 1 (identical) to 21 (black/white). */
function contrast(a: number, b: number): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high! + 0.05) / (low! + 0.05)
}

/**
 * The floor every token has to clear against the ground it stands on.
 *
 * Not a WCAG text threshold — these are large filled solids, not body copy. It is
 * the point below which a building stops separating from the plate at a distance,
 * measured against the modes that were actually failing: `brand.dark` sat at 1.87
 * against the night ground and was effectively invisible, and it was also the road
 * colour.
 */
const MIN_CONTRAST = 3

describe('palette legibility', () => {
  it('separates every token from the ground in both modes', () => {
    /*
     * The bug this exists to prevent: a token tuned in one mode and never checked
     * in the other. `brand.dark` was the same hex in *both* themes, which cannot
     * work — it read 7.87 against a light ground and 1.87 against a dark one, so
     * every road and every unsemantic district vanished at night.
     */
    for (const mode of MODES) {
      const ground = THEMES[mode].colors.structure
      for (const token of PALETTE_TOKENS) {
        if (token === 'structure') continue
        const ratio = contrast(THEMES[mode].colors[token], ground)
        expect(ratio, `${mode}.${token} is ${ratio.toFixed(2)} against the ground`)
          .toBeGreaterThanOrEqual(MIN_CONTRAST)
      }
    }
  })

  it('keeps the two brand greens apart', () => {
    // They are used side by side — chrome against the active path — so if they
    // converge in one mode the distinction silently stops existing there.
    for (const mode of MODES) {
      const { 'brand.dark': dark, 'brand.light': light } = THEMES[mode].colors
      expect(contrast(dark, light), mode).toBeGreaterThan(1.5)
    }
  })

  it('does not reuse one hex across both modes for a token that needs value', () => {
    // A token whose value carries meaning against the ground cannot be a single
    // hex, because the two grounds sit at opposite ends of the range.
    expect(THEMES.night.colors.structure).not.toBe(THEMES.day.colors.structure)
    expect(THEMES.night.colors['brand.dark']).not.toBe(THEMES.day.colors['brand.dark'])
  })
})

describe('MATERIALS', () => {
  it('puts the bloom threshold above structure and below meaning', () => {
    // CLAUDE.md: only emissive intensity above 1.0 crosses the bloom threshold,
    // so glow carries information and is never decoration. That rule is only
    // worth stating if it cannot be violated, so assert the arithmetic: nothing
    // built by mat() can reach the threshold, and everything built by neon()
    // clears it. These are plain numbers precisely so this runs without a GPU.
    expect(MATERIALS.structure.emissiveCeiling).toBeLessThan(BLOOM_THRESHOLD)
    expect(MATERIALS.meaning.emissiveFloor).toBeGreaterThan(BLOOM_THRESHOLD)
  })

  it('makes structure matte and meaning unlit', () => {
    // Structure has to take the light to read as built form; meaning must not,
    // or tone mapping drags the semantic colour toward the rest of the scene.
    expect(MATERIALS.structure.roughness).toBeGreaterThan(0.5)
    expect(MATERIALS.structure.toneMapped).toBe(true)
    expect(MATERIALS.meaning.toneMapped).toBe(false)
  })

  it('keeps the palette readable without a renderer', async () => {
    // core/theme.ts is imported by sim/ and by headless tests. The moment it
    // pulls in three.js, the Django model stops being testable without a GPU.
    const source = await import('node:fs/promises').then((fs) =>
      fs.readFile(new URL('./theme.ts', import.meta.url), 'utf8'),
    )
    expect(source).not.toMatch(/from 'three'/)
  })
})

describe('RIGS', () => {
  it('gives the two modes different tone-mapping operators', () => {
    // SPEC.md §4.2: day uses Khronos PBR Neutral because ACES at daylight
    // exposure pulls saturated hues toward pastel — which is the one failure day
    // mode cannot afford, since hue and value are what carry meaning there.
    expect(RIGS.day.toneMapping).toBe('neutral')
    expect(RIGS.night.toneMapping).toBe('aces')
  })

  it('makes bloom load-bearing at night and nearly off by day', () => {
    // The two modes reach legibility by different means. If day leaned on bloom
    // it would be night mode with the lights up, and the distinction that makes
    // day forgiving to author under would be gone.
    expect(RIGS.day.bloom.strength).toBeLessThan(RIGS.night.bloom.strength / 3)
  })

  it('keys day warm and night cool', () => {
    const warmth = (hex: number): number => ((hex >> 16) & 0xff) - (hex & 0xff)
    expect(warmth(RIGS.day.key.color)).toBeGreaterThan(0)
    expect(warmth(RIGS.night.key.color)).toBeLessThan(0)
  })

  it('states haze in city radii so it cannot start inside the city', () => {
    // Aerial perspective is what makes a model read as a place, but the first
    // attempt hard-coded near = 220 world units against a city of radius 195 —
    // so the haze began among the buildings and greyed out the middle of it.
    // Expressed in radii, the near plane is provably outside the city and the
    // far plane provably beyond it.
    for (const mode of MODES) {
      const { nearRadii, farRadii } = RIGS[mode].fog
      expect(nearRadii, mode).toBeGreaterThan(1)
      expect(farRadii, mode).toBeGreaterThan(nearRadii)
    }
  })

  it('lights indirectly in both modes', () => {
    // An AmbientLight has no direction, so it gives MeshStandardMaterial no
    // specular and no form. Every mode must get its indirect light from an
    // environment map instead — see SPEC.md §4.2.
    for (const mode of MODES) {
      expect(RIGS[mode].envIntensity, mode).toBeGreaterThan(0)
    }
  })

  it('states a full rig for every mode', async () => {
    expect(Object.keys(RIGS).sort()).toEqual([...MODES].sort())
  })

  it('still has no renderer import after all that', async () => {
    // core/theme.ts is imported by sim/ and by headless tests. The moment it
    // pulls in three.js, the Django model stops being testable without a GPU.
    const source = await import('node:fs/promises').then((fs) =>
      fs.readFile(new URL('./theme.ts', import.meta.url), 'utf8'),
    )
    expect(source).not.toMatch(/from 'three'/)
  })
})

/** HSL saturation of a packed 0xRRGGBB value, 0..1. */
function saturation(hex: number): number {
  const r = ((hex >> 16) & 0xff) / 255
  const g = ((hex >> 8) & 0xff) / 255
  const b = (hex & 0xff) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const lightness = (max + min) / 2
  if (max === min) return 0
  return lightness > 0.5
    ? (max - min) / (2 - max - min)
    : (max - min) / (max + min)
}
