import { Color, MeshStandardMaterial } from 'three'
import {
  MATERIALS,
  THEMES,
  type MaterialFamily,
  type PaletteToken,
  type ThemeMode,
} from '../core/theme'

/**
 * The only two materials the city is allowed to make.
 *
 * Before this module there were five hand-rolled `new MeshStandardMaterial`
 * sites across four world modules, each deciding for itself what a token looks
 * like as a surface. That is how a semantic palette stops being semantic: the
 * colour still means something but the *surface* drifts, so two buildings
 * asserting the same thing stop looking like they do.
 *
 * The numbers come from `core/theme.ts`, which owns them because it must not
 * import three.js — see CLAUDE.md → Rendering rules. This module is the only
 * place that turns them into a material.
 *
 * The family is stamped on the material's own `userData` rather than on the
 * mesh, so `applyTheme` can repaint correctly without every district module
 * having to remember to declare it.
 */

export interface MaterialOptions {
  readonly transparent?: boolean
  readonly opacity?: number
}

/**
 * The house default for a meaning material that does not state an intensity.
 *
 * Distinct from `MATERIALS.meaning.emissiveFloor`, which is the *rule* — the
 * minimum that still blooms. This is a taste decision and so lives with the
 * factory rather than with the numbers the rule is checked against.
 */
const NEON_DEFAULT = 1.6

function build(
  family: MaterialFamily,
  theme: ThemeMode,
  token: PaletteToken,
  emissiveIntensity: number,
  options: MaterialOptions,
): MeshStandardMaterial {
  const spec = MATERIALS[family]
  const color = THEMES[theme].colors[token]

  const material = new MeshStandardMaterial({
    color: new Color(color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    toneMapped: spec.toneMapped,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
  })

  /*
   * Set intensity explicitly even when there is no glow. three.js defaults
   * emissiveIntensity to 1 and relies on `emissive` being black to suppress it,
   * which means a material cannot be asked whether it is meant to glow — the
   * answer is spread across two properties. Stating both makes the family's
   * bloom behaviour readable off the material itself.
   */
  material.emissiveIntensity = emissiveIntensity
  if (emissiveIntensity > 0) material.emissive = new Color(color)

  material.userData.family = family
  material.userData.token = token
  return material
}

/**
 * Matte structure: roads, decks, shells, ground — built form that takes light.
 *
 * `glow` is optional and clamped to the family's ceiling, which sits below the
 * bloom threshold. That is deliberate: a structure material may glow faintly to
 * signal attention (the ORM District's works do) but can never bloom, so
 * attention and meaning never read as the same thing.
 */
export function mat(
  theme: ThemeMode,
  token: PaletteToken,
  glow = 0,
  options: MaterialOptions = {},
): MeshStandardMaterial {
  const { emissiveCeiling } = MATERIALS.structure
  return build('structure', theme, token, Math.min(glow, emissiveCeiling), options)
}

/**
 * Emissive meaning: flow, SQL, signals, errors — the things a reader must notice.
 *
 * Intensity is raised to the family's floor if a caller asks for less, because a
 * meaning material that does not bloom is indistinguishable from structure and
 * the semantic distinction silently disappears.
 */
export function neon(
  theme: ThemeMode,
  token: PaletteToken,
  intensity = NEON_DEFAULT,
  options: MaterialOptions = {},
): MeshStandardMaterial {
  const { emissiveFloor, emissiveCeiling } = MATERIALS.meaning
  const clamped = Math.min(Math.max(intensity, emissiveFloor), emissiveCeiling)
  return build('meaning', theme, token, clamped, options)
}

/** The family a material was built from, for `applyTheme` and for tests. */
export function familyOf(material: MeshStandardMaterial): MaterialFamily | undefined {
  const family = material.userData.family
  return family === 'structure' || family === 'meaning' ? family : undefined
}
