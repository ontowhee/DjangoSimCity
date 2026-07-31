/**
 * @local-space — offsets below are relative to the district's own group.
 *
 * What every district module is built out of.
 *
 * The convention: `build` returns one `Group`, named for the district and
 * positioned at the anchor `layout.ts` gives it, with every child placed
 * relative to that group. This is what makes coordinate literals inside a
 * district safe, and `world/anchoring.test.ts` is what makes the convention
 * true rather than merely intended.
 */
import { Group, type Mesh, type Scene } from 'three'
import type { PaletteToken, ThemeMode } from '../../core/theme'
import type { DistrictId } from '../../core/types'
import type { TracePlayer } from '../../sim/player'
import { DISTRICTS, type DistrictLayout, type Vec3Like } from '../layout'
import { DECK_HEIGHT, block, deck } from '../parts'

/** A building that reacts to the request standing in it. */
export interface DistrictAnimator {
  update(player: TracePlayer): void
  setTheme(mode: ThemeMode): void
}

export interface DistrictModule {
  build(theme: ThemeMode): Group
  /** Optional: returns null when the district is not in the scene. */
  animate?(scene: Scene): DistrictAnimator | null
}

/**
 * A district's root group — named, anchored, and floored.
 *
 * `withDeck` is false only for Client Sky, which floats above the city and has
 * no ground to stand a platform on.
 */
export function plot(
  id: DistrictId,
  theme: ThemeMode,
  withDeck = true,
): { group: Group; district: DistrictLayout } {
  const district = DISTRICTS[id]
  const group = new Group()
  group.name = id
  group.position.set(district.anchor.x, district.anchor.y, district.anchor.z)

  if (withDeck) {
    group.add(deck(theme, district.size.width, district.size.depth, district.token))
  }
  return { group, district }
}

/**
 * How tall a building on the deck may be without leaving the plot.
 *
 * `layout.ts`'s `height` is the envelope for the district as a whole, and the
 * deck consumes the bottom of it. Every module multiplies against this rather
 * than against `size.height`, because using the full height put ten districts
 * through their own ceiling — caught by `anchoring.test.ts`, which is the
 * containment half of what the local-space escape hatch pays for.
 */
export function envelope(district: DistrictLayout): number {
  return district.size.height - DECK_HEIGHT
}

/** An absolute layout slot expressed relative to its district's anchor. */
export function localTo(district: DistrictLayout, slot: Vec3Like): { x: number; z: number } {
  return { x: slot.x - district.anchor.x, z: slot.z - district.anchor.z }
}

/** A building standing on the deck rather than sunk into it. */
export function onDeck(
  theme: ThemeMode,
  x: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  token: PaletteToken,
  name?: string,
): Mesh {
  const mesh = block(theme, x, z, width, height, depth, name ? { token, name } : { token })
  mesh.position.y += DECK_HEIGHT
  return mesh
}

/**
 * A row of sheds across a district: the shape a depot takes.
 *
 * Used by the peripheral districts, which are real parts of Django that the
 * city deliberately keeps small — `staticfiles`, `caches`, `manage.py`. They
 * should read as service buildings, not as landmarks.
 */
export function shedRow(
  theme: ThemeMode,
  district: DistrictLayout,
  count: number,
  token: PaletteToken,
  heights: readonly number[],
): Group {
  const group = new Group()
  const usable = district.size.width * 0.78
  const pitch = usable / count
  const width = pitch * 0.66
  const depth = district.size.depth * 0.5

  for (let i = 0; i < count; i += 1) {
    const x = -usable / 2 + pitch * (i + 0.5)
    const height = district.size.height * (heights[i % heights.length] ?? 0.6)
    group.add(onDeck(theme, x, 0, width, height, depth, token))
  }
  return group
}
