import type { Scene } from 'three'
import { createRegistry, type Registry } from '../core/registry'
import type { DistrictId } from '../core/types'
import { DISTRICT_MODULES, type DistrictAnimator } from './districts'

/**
 * Every animator in the city, keyed by the district it drives.
 *
 * `main.ts` walks this in the frame loop without knowing what is in it, which is
 * what the registry is for.
 *
 * The animators themselves live with the geometry they drive, in
 * `world/districts/`. They used to live here, all of them together, reaching
 * into districts built by other modules to find the meshes they needed — so a
 * district's shape and its behaviour were two files apart and neither mentioned
 * the other. A module that builds a thing is the module that knows how it moves.
 */
export function createAnimators(scene: Scene): Registry<DistrictAnimator> {
  const registry = createRegistry<DistrictAnimator>('district animator')

  for (const [id, module] of Object.entries(DISTRICT_MODULES)) {
    const animator = module.animate?.(scene)
    if (animator) registry.register(id as DistrictId, animator)
  }

  return registry
}

export type { DistrictAnimator }
