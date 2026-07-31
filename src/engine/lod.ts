import type { Object3D, PerspectiveCamera, Scene } from 'three'
import { CITY_RADIUS } from '../world/layout'
import { isDetail } from '../world/parts'

/**
 * Level of detail, keyed to how high the camera is.
 *
 * Buttresses, porches and collars are worth drawing when a reader is among the
 * buildings and worth nothing from the air, where they cost draw calls to
 * produce a few pixels of noise. Everything a district's *claim* depends on is
 * unmarked and therefore never culled — see `asDetail` in `world/parts.ts`.
 *
 * Altitude rather than per-object distance, deliberately: the city is read as a
 * whole from above and up close in walk mode, and switching each object
 * independently makes detail pop in and out along a moving front, which reads as
 * a glitch. One threshold for the whole city is both cheaper and calmer.
 */
export interface Lod {
  /** Applies the tier for the camera's current height. Cheap when unchanged. */
  update(camera: PerspectiveCamera): void
  /** Whether detail is currently drawn. For tests and the debug surface. */
  detailShown(): boolean
}

/**
 * The altitude at which detail stops being drawn, in city radii.
 *
 * A little above the framing `framingFor` uses for a single district, so that
 * looking *at* a district shows its detail and pulling back to see the whole city
 * drops it.
 */
const DETAIL_CEILING = CITY_RADIUS * 0.55

export function createLod(scene: Scene): Lod {
  // Collected once at build time. Walking the whole scene graph every frame to
  // find the detail meshes would cost more than drawing them.
  const detail: Object3D[] = []
  scene.traverse((object) => {
    if (isDetail(object)) detail.push(object)
  })

  let shown = true

  return {
    update(camera) {
      const wanted = camera.position.y <= DETAIL_CEILING
      if (wanted === shown) return
      shown = wanted
      for (const object of detail) object.visible = wanted
    },

    detailShown: () => shown,
  }
}
