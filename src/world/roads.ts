import { BoxGeometry, Group, Mesh } from 'three'
import type { ThemeMode } from '../core/theme'
import { ROUTES, type RouteId } from './layout'
import { mat } from './materials'

/**
 * The roads the request travels.
 *
 * Not decoration. Before these the city was a set of buildings on an empty
 * plane, and the *order* of the pipeline — the one thing the project exists to
 * teach — had to be inferred from where things happened to sit. A road asserts
 * the connection: the Boulevard runs the length of the chain, and the two spurs
 * leave View Quarter in opposite directions because a query and a render both
 * start from the same place.
 *
 * Geometry is derived entirely from `ROUTES`, so a district that moves takes its
 * road with it.
 */

export const ROADS_NAME = 'roads'

const WIDTH: Readonly<Record<RouteId, number>> = {
  // The Boulevard carries both lanes, inbound and outbound.
  boulevard: 11,
  'orm-spur': 6,
  'template-spur': 6,
  'harbor-spur': 6,
}

/*
 * Roads sit a hair above the ground plate. Coplanar surfaces fight for the depth
 * buffer and the result is a flickering stipple that looks like a driver bug.
 */
const LIFT = 0.03
const THICKNESS = 0.06

/**
 * Roads are chrome, which is what `brand.dark` is for — see SPEC.md §4.
 *
 * Not `structure`: that is the ground plate's own token, so the first version of
 * this drew every road in exactly the colour of the surface it lay on and the
 * whole feature was invisible. A road has to be distinguishable from the ground
 * to be a road at all, and it must not borrow a token that means something else,
 * because then the city would be asserting that the Boulevard is middleware or
 * SQL or a flow.
 */
const ROAD_TOKEN = 'brand.dark' as const

export function createRoads(theme: ThemeMode): Group {
  const group = new Group()
  group.name = ROADS_NAME

  for (const [id, points] of Object.entries(ROUTES) as [RouteId, typeof ROUTES[RouteId]][]) {
    const width = WIDTH[id]

    for (let i = 1; i < points.length; i += 1) {
      const from = points[i - 1]!
      const to = points[i]!
      const dx = to.x - from.x
      const dz = to.z - from.z
      const length = Math.hypot(dx, dz)
      if (length === 0) continue

      /*
       * Each segment is squared off and overlapped by half a width at both ends,
       * so a right-angle turn has no notch missing from its inside corner.
       */
      const mesh = new Mesh(
        new BoxGeometry(length + width, THICKNESS, width),
        mat(theme, ROAD_TOKEN),
      )
      mesh.position.set((from.x + to.x) / 2, LIFT, (from.z + to.z) / 2)
      mesh.rotation.y = -Math.atan2(dz, dx)
      mesh.userData.token = ROAD_TOKEN
      mesh.receiveShadow = true
      // Roads are not buildings: they must never win a pick over what stands on
      // them, and they say nothing the inspector could show.
      mesh.raycast = () => {}
      group.add(mesh)
    }
  }

  return group
}
