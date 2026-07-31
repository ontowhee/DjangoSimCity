/**
 * @local-space — every offset here is relative to the caller's own group.
 *
 * The pieces districts are built from.
 *
 * Before this module each district module privately re-invented `block()` and
 * its own material call, which is how the same palette token ends up looking
 * like two different surfaces in two districts. Nothing here knows where it is
 * in the city: callers position the group, `layout.ts` says where.
 */
import { BoxGeometry, Group, Mesh, type MeshStandardMaterial, type Object3D } from 'three'
import type { PaletteToken, ThemeMode } from '../core/theme'
import { mat } from './materials'

/** How tall a district's deck stands above the ground plate. */
export const DECK_HEIGHT = 0.5

/** How far a deck is inset from its plot edge, so districts read as separate. */
export const DECK_INSET = 1.5

/** The lip around a deck, which is what makes its edge legible from above. */
const KERB_HEIGHT = 0.35
const KERB_WIDTH = 0.7

export interface BlockOptions {
  readonly token: PaletteToken
  /** Faint glow for attention. Clamped below the bloom threshold by `mat`. */
  readonly glow?: number
  readonly name?: string
}

/**
 * A box resting on the surface below it, centred on `x`/`z`.
 *
 * Takes the *base* rather than the centre because every caller was writing
 * `height / 2` and one of them was eventually going to get it wrong.
 */
export function block(
  theme: ThemeMode,
  x: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  options: BlockOptions,
): Mesh {
  const mesh = new Mesh(
    new BoxGeometry(width, height, depth),
    mat(theme, options.token, options.glow ?? 0),
  )
  mesh.position.set(x, height / 2, z)
  mesh.userData.token = options.token
  if (options.name) mesh.name = options.name
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/**
 * A district's floor: a low platform with a legible edge.
 *
 * This is the shape that replaced rendering a district as one solid box at its
 * own full height. A block that tall *is* the district's contents as far as the
 * eye is concerned — it hides whatever stands on it, which is why the city read
 * as a massing study. A deck asserts the same footprint and leaves the machinery
 * visible. `layout.ts`'s `height` becomes the envelope buildings may occupy.
 *
 * The kerb matters more than it looks: an unedged slab of the district's own
 * colour blends into the ground plate at a distance, and the district stops
 * reading as a place with a boundary.
 */
export function deck(
  theme: ThemeMode,
  width: number,
  depth: number,
  token: PaletteToken,
): Group {
  const group = new Group()

  const innerWidth = Math.max(width - DECK_INSET * 2, width * 0.5)
  const innerDepth = Math.max(depth - DECK_INSET * 2, depth * 0.5)

  const slab = new Mesh(
    new BoxGeometry(innerWidth, DECK_HEIGHT, innerDepth),
    mat(theme, 'structure'),
  )
  slab.position.set(0, DECK_HEIGHT / 2, 0)
  slab.userData.token = 'structure'
  slab.receiveShadow = true
  group.add(slab)

  // Four lips in the district's own colour, so the edge carries the meaning and
  // the floor stays neutral underfoot.
  const rail = (w: number, d: number, x: number, z: number): Mesh => {
    const mesh = new Mesh(new BoxGeometry(w, KERB_HEIGHT, d), mat(theme, token))
    mesh.position.set(x, DECK_HEIGHT + KERB_HEIGHT / 2, z)
    mesh.userData.token = token
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  }

  const halfW = innerWidth / 2 - KERB_WIDTH / 2
  const halfD = innerDepth / 2 - KERB_WIDTH / 2
  group.add(rail(innerWidth, KERB_WIDTH, 0, -halfD))
  group.add(rail(innerWidth, KERB_WIDTH, 0, halfD))
  group.add(rail(KERB_WIDTH, innerDepth, -halfW, 0))
  group.add(rail(KERB_WIDTH, innerDepth, halfW, 0))

  return group
}

/** The material a mesh was built with, for animators that repaint one. */
export function materialOf(mesh: Mesh): MeshStandardMaterial {
  return mesh.material as MeshStandardMaterial
}

/**
 * Marks a mesh as detail: worth drawing up close, not worth it from the air.
 *
 * Only for geometry that genuinely adds nothing at a distance — a buttress, a
 * porch, a collar on a mast. Never for anything a district's claim depends on.
 * Culling the seven arches of Middleware Row would be a legibility bug dressed
 * as an optimisation, so they are not marked and cannot be.
 */
export function asDetail<T extends Object3D>(object: T): T {
  object.userData.detail = true
  return object
}

/** Whether a mesh was marked detail. Read by `engine/lod.ts`. */
export function isDetail(object: Object3D): boolean {
  return object.userData.detail === true
}
