import { describe, expect, it } from 'vitest'
import { Box3, Raycaster } from 'three'
import { DISTRICTS, ROUTES, boundsOf, type RouteId } from './layout'
import { ROADS_NAME, createRoads } from './roads'
import { createCity } from './scene'

/**
 * Roads are claims about which parts of Django talk to which.
 *
 * So they are asserted the way the rest of the geometry is: a road that stopped
 * short of the district it names, or that stopped moving when a district moved,
 * would quietly teach the wrong pipeline.
 */

describe('ROUTES', () => {
  it('runs the Boulevard the length of the spine', () => {
    const start = ROUTES.boulevard[0]!
    const end = ROUTES.boulevard.at(-1)!
    // West of the Gateway, east of View Quarter: the request enters before the
    // first arch and leaves after the view, so the road has to outrun both.
    expect(start.x).toBeLessThan(boundsOf(DISTRICTS.gateway).minX)
    expect(end.x).toBeGreaterThan(boundsOf(DISTRICTS['view-quarter']).maxX)
  })

  it('sends both spurs out of View Quarter, in opposite directions', () => {
    // A query and a render start from the same place. That shared origin is the
    // teaching point, so it is asserted rather than left to the eye.
    const view = DISTRICTS['view-quarter']
    for (const id of ['orm-spur', 'template-spur'] as const) {
      expect(ROUTES[id][0]!.x, id).toBeCloseTo(view.anchor.x)
      expect(ROUTES[id][0]!.z, id).toBeCloseTo(view.anchor.z)
    }
    const orm = ROUTES['orm-spur'].at(-1)!
    const template = ROUTES['template-spur'].at(-1)!
    expect(Math.sign(orm.z - view.anchor.z)).toBe(-Math.sign(template.z - view.anchor.z))
  })

  it('ends every route on the district it names', () => {
    const destination: Readonly<Record<RouteId, keyof typeof DISTRICTS>> = {
      boulevard: 'view-quarter',
      'orm-spur': 'orm-district',
      'template-spur': 'template-works',
      'harbor-spur': 'harbor-wall',
    }
    for (const [id, target] of Object.entries(destination) as [
      RouteId,
      keyof typeof DISTRICTS,
    ][]) {
      const last = ROUTES[id].at(-1)!
      const bounds = boundsOf(DISTRICTS[target])
      const insideX = last.x >= bounds.minX - 6 && last.x <= bounds.maxX + 6
      const insideZ = last.z >= bounds.minZ - 6 && last.z <= bounds.maxZ + 6
      expect(insideX && insideZ, `${id} does not reach ${target}`).toBe(true)
    }
  })

  it('stays on the ground', () => {
    for (const points of Object.values(ROUTES)) {
      for (const point of points) expect(point.y).toBe(0)
    }
  })
})

describe('createRoads', () => {
  const roads = createRoads('night')

  it('draws a segment for every leg of every route', () => {
    const legs = Object.values(ROUTES).reduce((total, points) => total + points.length - 1, 0)
    expect(roads.children).toHaveLength(legs)
  })

  it('lays the roadway flat and just clear of the ground', () => {
    const box = new Box3().setFromObject(roads)
    // Above the plate so it does not fight for the depth buffer, and thin enough
    // that nothing appears to be standing on a kerb.
    expect(box.min.y).toBeGreaterThan(0)
    expect(box.max.y).toBeLessThan(0.2)
  })

  it('is scenery: it says nothing and cannot be picked', () => {
    const raycaster = new Raycaster()
    for (const child of roads.children) {
      expect(child.name).toBe('')
      // A road winning a pick over the building standing on it would be worse
      // than no roads at all, so raycast is stubbed out. Calling it must record
      // no intersections at all.
      const hits: unknown[] = []
      child.raycast(raycaster, hits as never)
      expect(hits).toEqual([])
    }
  })

  it('is actually in the city', () => {
    // Wiring counts. A road module nothing imports is not delivered.
    expect(createCity('night').getObjectByName(ROADS_NAME)).toBeDefined()
  })
})
