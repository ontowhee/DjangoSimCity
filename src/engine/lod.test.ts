import { describe, expect, it } from 'vitest'
import { PerspectiveCamera } from 'three'
import { MIDDLEWARE } from '../sim'
import { CITY_RADIUS } from '../world/layout'
import { isDetail } from '../world/parts'
import { createCity } from '../world/scene'
import { createLod } from './lod'

const city = createCity('night')

/** A camera at a given height, looking at the city. */
function at(height: number): PerspectiveCamera {
  const camera = new PerspectiveCamera()
  camera.position.set(0, height, 0)
  return camera
}

describe('createLod', () => {
  it('drops detail from the air and restores it up close', () => {
    const lod = createLod(city)

    lod.update(at(CITY_RADIUS * 2))
    expect(lod.detailShown()).toBe(false)

    lod.update(at(5))
    expect(lod.detailShown()).toBe(true)
  })

  it('actually hides the meshes rather than only reporting it', () => {
    const lod = createLod(city)
    const detail = [] as { visible: boolean }[]
    city.traverse((object) => {
      if (isDetail(object)) detail.push(object)
    })
    expect(detail.length).toBeGreaterThan(0)

    lod.update(at(CITY_RADIUS * 2))
    expect(detail.every((mesh) => !mesh.visible)).toBe(true)

    lod.update(at(5))
    expect(detail.every((mesh) => mesh.visible)).toBe(true)
  })

  it('never marks anything a district claim depends on', () => {
    /*
     * The point of the whole feature is that it is invisible. Culling the arches
     * would be a legibility bug wearing an optimisation's clothes: the reversal
     * through Middleware Row is what the project exists to teach, and it cannot
     * be taught by four arches. Same for the ORM works and the boot phases.
     */
    const row = city.getObjectByName('middleware-row')!
    for (let i = 0; i < MIDDLEWARE.length; i += 1) {
      const arch = row.getObjectByName(`arch-${i}`)!
      expect(isDetail(arch), `arch-${i}`).toBe(false)
      arch.traverse((part) => expect(isDetail(part), `arch-${i} part`).toBe(false))
    }

    for (const name of ['queryset-yard', 'compiler-works', 'connection-gate']) {
      expect(isDetail(city.getObjectByName(name)!), name).toBe(false)
    }
  })

  it('never shares an object with something else that drives visibility', () => {
    /*
     * Two systems cannot both own `.visible` on the same object. Marking the
     * Validation Hall racks as detail did exactly that: LOD sets every detail
     * object visible below its altitude, so it overwrote the animator and lit all
     * nine rack slots — including the ones whose whole purpose is to be empty. The
     * suite was green and the frame was wrong.
     *
     * Anything an animator drives is marked with `userData.slot`. The two sets have
     * to stay disjoint.
     */
    const conflicts: string[] = []
    city.traverse((object) => {
      if (isDetail(object) && typeof object.userData.slot === 'string') {
        conflicts.push(object.userData.slot)
      }
    })
    expect(conflicts, 'objects driven by both LOD and an animator').toEqual([])
  })

  it('survives a city with no detail at all', () => {
    // createLod is called once at startup against whatever the world happens to
    // be. A future district that marks nothing must not make it throw.
    const lod = createLod(createCity('day'))
    lod.update(at(CITY_RADIUS * 3))
    lod.update(at(2))
    expect(lod.detailShown()).toBe(true)
  })
})
