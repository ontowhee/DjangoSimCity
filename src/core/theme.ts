/**
 * The semantic palette. See SPEC.md §4.
 *
 * Colour means something or it is not used. Night mode is matte structure with
 * neon meaning; day mode is saturated hue and value. Both modes must define
 * every token — a token missing from one mode is a bug nobody sees until
 * someone toggles the theme.
 */

export const PALETTE_TOKENS = [
  /** The ground plate. Matte structure — it must never compete with meaning. */
  'structure',
  'brand.dark',
  'brand.light',
  'flow.request',
  'flow.response',
  'middleware',
  'sql',
  'template',
  'auth',
  'signal',
  'migration',
  'error',
  /** Unevaluated things: cold QuerySets, SimpleLazyObject, unbound forms. */
  'lazy',
] as const

export type PaletteToken = (typeof PALETTE_TOKENS)[number]
export type ThemeMode = 'night' | 'day'

export interface Theme {
  readonly background: number
  readonly colors: Readonly<Record<PaletteToken, number>>
}

/*
 * Night is not day with the lights off. Its ground is near the bottom of the
 * value range, so every token has to be *lighter* than it — and a token that
 * happens to work on a light plate will disappear on a dark one. Every value
 * below is measured against `structure` by `theme.test.ts`, which fails the build
 * under a contrast of 3.
 */
const NIGHT: Theme = {
  background: 0x0b0f0d,
  colors: {
    /*
     * Lifted from 0x05130e, which was so near black that a building's shadowed
     * faces merged into the plate and the city lost its silhouette. Still the
     * darkest thing in the mode, and still never competing with meaning.
     */
    structure: 0x0d1714,
    /*
     * A lighter green than day's. This token used to be one hex shared by both
     * modes, which is impossible: at 0x0c4b33 it scored 7.87 on the day plate and
     * 1.87 on the night one, so every road and every district without a semantic
     * of its own was invisible after dark.
     */
    'brand.dark': 0x2f8f68,
    'brand.light': 0x5fcfa2,
    'flow.request': 0x7dd3fc,
    'flow.response': 0xa5f3b0,
    middleware: 0xa78bfa,
    sql: 0xfbbf24,
    template: 0x22d3ee,
    auth: 0x60a5fa,
    signal: 0xf472b6,
    migration: 0xfb923c,
    error: 0xef4444,
    // Lifted too: `lazy` carries the QuerySet Yard, the Cache Warehouse and the
    // form's declared fields, so it is a colour a reader has to be able to find.
    lazy: 0x7d8ca3,
  },
}

/*
 * Day inverts the problem: the plate is near the top of the range, so every token
 * has to be *darker* than it. Four were too light to hold their own against it —
 * `lazy` at 1.99 was the worst, and it is the token the QuerySet Yard uses to say
 * "nothing has happened here yet", which is the city's most important state.
 */
const DAY: Theme = {
  background: 0xeef2f0,
  colors: {
    structure: 0xdbe5e0,
    'brand.dark': 0x0c4b33,
    'brand.light': 0x1f7a58,
    'flow.request': 0x0284c7,
    'flow.response': 0x15803d,
    middleware: 0x7c3aed,
    sql: 0xb45309,
    template: 0x0e7490,
    auth: 0x2563eb,
    signal: 0xdb2777,
    migration: 0xc2410c,
    error: 0xdc2626,
    lazy: 0x64748b,
  },
}

export const THEMES: Readonly<Record<ThemeMode, Theme>> = { night: NIGHT, day: DAY }

/**
 * Day, so the city opens in the mode that is easiest to read cold.
 *
 * Day's legibility rests on hue and value, which work whatever the reader's screen
 * and surroundings are doing. Night's rests on bloom and emissive discipline, and
 * it is the better-looking mode once someone has chosen it — but a first
 * impression should not depend on the viewer having a dark room and a good panel.
 *
 * `index.html` carries `data-theme="day"` to match. The stylesheet's base is the
 * night chrome with day as an override, so without that attribute the panels would
 * paint dark for one frame before the first script ran.
 */
export const DEFAULT_THEME: ThemeMode = 'day'

/**
 * The bloom threshold.
 *
 * Fed to the bloom pass, where it is a *luminance* cut on the rendered HDR
 * colour rather than a read of `emissiveIntensity` directly. The two families'
 * ceilings in `MATERIALS` are chosen against it: a structure surface lit by the
 * environment map stays below this luminance, and a meaning surface — unlit by
 * tone mapping, emissive above 1 — clears it. That is the mechanism behind
 * "glow carries information": see CLAUDE.md → Rendering rules and SPEC.md §4.1.
 */
export const BLOOM_THRESHOLD = 1

export type MaterialFamily = 'structure' | 'meaning'

/**
 * What a material is made of, as numbers.
 *
 * These live here rather than beside the factories in `world/materials.ts`
 * because this module must not import three.js — `sim/` and every headless
 * test read the palette, and the moment three.js arrives the Django model
 * stops being testable without a GPU. So: numbers here, meshes there.
 *
 * `emissiveCeiling` and `emissiveFloor` are the two halves of the bloom rule.
 * A structure material may glow faintly to signal attention — the ORM
 * District's works do, at 0.55 — but it can never reach the threshold, so
 * attention and meaning stay visually distinct.
 */
export interface MaterialSpec {
  readonly roughness: number
  readonly metalness: number
  /** Highest emissive a structure material may use. Below BLOOM_THRESHOLD. */
  readonly emissiveCeiling: number
  /** Lowest emissive a meaning material may use. Above BLOOM_THRESHOLD. */
  readonly emissiveFloor: number
  /**
   * Whether tone mapping applies. Meaning opts out: ACES and PBR Neutral both
   * pull saturated emissives toward the rest of the scene, which is the one
   * thing a semantic colour must not do.
   */
  readonly toneMapped: boolean
}

export const MATERIALS: Readonly<Record<MaterialFamily, MaterialSpec>> = {
  structure: {
    roughness: 0.82,
    metalness: 0.04,
    emissiveCeiling: 0.9,
    emissiveFloor: 0,
    toneMapped: true,
  },
  meaning: {
    roughness: 0.35,
    metalness: 0,
    emissiveCeiling: 3,
    /*
     * Just above the threshold, not a house style. The floor exists to
     * guarantee a meaning material blooms at all; choosing how brightly is the
     * caller's business. Setting it higher would silently overwrite authored
     * intensities — the mote's 1.2 is deliberate and already clears the bar.
     */
    emissiveFloor: 1.05,
    toneMapped: false,
  },
}

/**
 * Tone-mapping operators, named rather than imported.
 *
 * `engine/renderer.ts` resolves these to three.js constants. Naming them keeps
 * this module free of three.js, which is the whole reason the numbers live here.
 */
export type ToneMappingName = 'aces' | 'neutral'

/** How one mode is lit and graded. See SPEC.md §4.2. */
export interface RigSpec {
  readonly toneMapping: ToneMappingName
  readonly exposure: number
  /** Strength of the generated environment map — the indirect light. */
  readonly envIntensity: number
  /** The sun. Direction comes from `layout.ts`; only look lives here. */
  readonly key: { readonly color: number; readonly intensity: number }
  /** Bounce, filling the shadows the key leaves. */
  readonly fill: { readonly color: number; readonly intensity: number }
  readonly bloom: { readonly strength: number; readonly radius: number }
  /**
   * Aerial perspective, in multiples of the city's own radius.
   *
   * Not in world units: `layout.ts` owns how big the city is, and this module
   * must not import it. Hard-coded distances were how the first attempt put the
   * near plane of the haze *inside* the city and greyed out the middle of it.
   * `world/sky.ts` resolves these against `CITY_RADIUS`.
   */
  readonly fog: {
    readonly color: number
    readonly nearRadii: number
    readonly farRadii: number
  }
  /** The dome's two stops. */
  readonly sky: { readonly horizon: number; readonly zenith: number }
}

/**
 * The two rigs.
 *
 * These are genuinely different pipelines rather than one turned up or down,
 * and each reaches legibility its own way. Night is matte structure under a cool
 * key with neon meaning, and its bloom is load-bearing. Day is a low warm sun
 * with long shadows where saturated hue and value do the work, and its bloom is
 * almost off — which is why day is the more forgiving of the two to author new
 * geometry under, and why M12 tunes it first.
 */
export const RIGS: Readonly<Record<ThemeMode, RigSpec>> = {
  night: {
    toneMapping: 'aces',
    exposure: 1.15,
    /*
     * Dimmer than day, because at night the environment places objects in space
     * without competing with the emissive that carries meaning — but not as dim
     * as that principle alone would suggest. Almost nothing in the city uses
     * neon() yet, so a rig tuned purely for "matte structure, neon meaning" leaves
     * night mostly dark — and it has to stand on its own, because a reader who
     * switches to it has chosen it deliberately and should not be punished. Lower
     * these again as more of the city gets things that are meant to glow; until
     * then the structure carries legibility by itself.
     */
    envIntensity: 0.46,
    key: { color: 0x9fc4ff, intensity: 1.45 },
    fill: { color: 0x3d5f85, intensity: 0.5 },
    bloom: { strength: 0.85, radius: 0.55 },
    fog: { color: 0x0b0f0d, nearRadii: 1.1, farRadii: 3.4 },
    sky: { horizon: 0x142020, zenith: 0x05080b },
  },
  day: {
    toneMapping: 'neutral',
    exposure: 1.05,
    /*
     * Held back deliberately. The ground is a 306 x 242 plate facing straight
     * up, so it collects more indirect light than anything else in the city; at
     * full strength with a blue-ish sky it turned pale blue and read as haze
     * rather than as ground. The key does the shaping, the environment only
     * keeps shadowed faces from going dead.
     */
    envIntensity: 0.62,
    key: { color: 0xfff1d6, intensity: 2.9 },
    // Barely tinted. A saturated fill on up-facing surfaces is the same wash by
    // another route.
    fill: { color: 0xe4edf5, intensity: 0.32 },
    // Nearly off. Present only so a meaning material still reads as lit rather
    // than merely bright; remove it and neon stops being distinguishable in day.
    bloom: { strength: 0.14, radius: 0.3 },
    fog: { color: 0xd9e4e8, nearRadii: 1.5, farRadii: 4.2 },
    sky: { horizon: 0xeaf1f5, zenith: 0x7ea9cf },
  },
}
