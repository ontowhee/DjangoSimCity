import { describe, expect, it } from 'vitest'
import { Box3, Vector3 } from 'three'
import type { DistrictId } from '../core/types'
import { DISTRICT_MODULES } from './districts'
import { DISTRICTS, boundsOf, districtList } from './layout'

/**
 * What the local-space escape hatch costs.
 *
 * `core/guards.ts` lets a district module use coordinate literals once it has
 * declared `@local-space`, because detail inside a building is not geography and
 * the old string search banned the very work it was meant to protect. The price
 * is this file: whatever a module does internally, the district has to end up
 * where `layout.ts` put it, and it has to stay inside its own plot.
 *
 * This is a stronger claim than the guard it replaces. A string search can only
 * see how source is spelled; these assertions see where the geometry actually
 * lands, which is the thing anyone cared about.
 */

const ids = (): readonly DistrictId[] => districtList().map((district) => district.id)

describe('DISTRICT_MODULES', () => {
  it('has a module for every district layout declares', () => {
    // The registry is typed Record<DistrictId, …>, so a missing district is a
    // type error — but an *extra* key, or a district silently sharing another's
    // builder, is not. Both would be invisible without this.
    expect(Object.keys(DISTRICT_MODULES).sort()).toEqual([...ids()].sort())
  })

  it('gives each district its own builder', () => {
    const builders = new Set(Object.values(DISTRICT_MODULES).map((m) => m.build))
    expect(builders.size).toBe(ids().length)
  })
})

describe('every district sits where layout put it', () => {
  for (const district of districtList()) {
    it(`anchors ${district.id}`, () => {
      const built = DISTRICT_MODULES[district.id].build('night')

      // The root group carries the district's position; children are local. This
      // is the convention that makes local coordinate literals safe.
      expect(built.position.x, 'x').toBeCloseTo(district.anchor.x)
      expect(built.position.z, 'z').toBeCloseTo(district.anchor.z)
      expect(built.position.y, 'y').toBeCloseTo(district.anchor.y)
    })
  }
})

describe('every district stays inside its own plot', () => {
  for (const district of districtList()) {
    it(`contains ${district.id}`, () => {
      const built = DISTRICT_MODULES[district.id].build('night')
      // Position is applied by the parent in the real scene; apply it here so the
      // box is measured in world space rather than local.
      built.updateMatrixWorld(true)

      const box = new Box3().setFromObject(built)
      if (box.isEmpty()) throw new Error(`${district.id} built nothing`)

      const declared = boundsOf(district)
      const slack = 0.001
      expect(box.min.x, 'min x').toBeGreaterThanOrEqual(declared.minX - slack)
      expect(box.max.x, 'max x').toBeLessThanOrEqual(declared.maxX + slack)
      expect(box.min.y, 'min y').toBeGreaterThanOrEqual(declared.minY - slack)
      expect(box.max.y, 'max y').toBeLessThanOrEqual(declared.maxY + slack)
      expect(box.min.z, 'min z').toBeGreaterThanOrEqual(declared.minZ - slack)
      expect(box.max.z, 'max z').toBeLessThanOrEqual(declared.maxZ + slack)
    })
  }
})

describe('the anchoring convention is real, not incidental', () => {
  it('fails if a builder ignores its anchor', () => {
    // The red case. A district whose root group stays at the origin passes every
    // string-based guard and is still in the wrong place, which is exactly the
    // failure this file exists to catch.
    const stray = DISTRICT_MODULES['orm-district'].build('night')
    stray.position.set(0, 0, 0)

    const declared = boundsOf(DISTRICTS['orm-district'])
    stray.updateMatrixWorld(true)
    const box = new Box3().setFromObject(stray)
    expect(box.min.x).toBeLessThan(declared.minX)
  })

  it('measures a group that has children rather than an empty one', () => {
    for (const id of ids()) {
      const built = DISTRICT_MODULES[id].build('night')
      const box = new Box3().setFromObject(built)
      expect(box.isEmpty(), `${id} is empty`).toBe(false)
      expect(built.position, `${id} root`).toBeInstanceOf(Vector3)
    }
  })
})
