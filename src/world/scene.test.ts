import { describe, expect, it } from 'vitest'
import { Box3, Mesh } from 'three'
import { CATALOGUE, isBuilding, lookup } from '../sim/catalogue'
import { GROUND_NAME, SCENERY, createCity } from './scene'
import { GROUND, boundsOf, districtList } from './layout'

const scene = createCity()

describe('createCity', () => {
  it('places exactly one ground plane', () => {
    const grounds = scene.children.filter((child) => child.name === GROUND_NAME)
    expect(grounds).toHaveLength(1)
  })

  it('lays the ground flat, with its surface at y = 0', () => {
    const ground = scene.getObjectByName(GROUND_NAME)
    expect(ground).toBeInstanceOf(Mesh)

    const box = new Box3().setFromObject(ground!)
    expect(box.min.y).toBeCloseTo(0)
    expect(box.max.y).toBeCloseTo(0)
    expect(box.max.x - box.min.x).toBeCloseTo(GROUND.width)
    expect(box.max.z - box.min.z).toBeCloseTo(GROUND.depth)
  })

  it('builds something for every district', () => {
    for (const district of districtList()) {
      expect(scene.getObjectByName(district.id), district.id).toBeDefined()
    }
  })

  it('keeps every district inside its own plot', () => {
    // Built districts do not fill their plot the way massing blocks do, but
    // none of them may spill outside it — that is what a plot is for.
    const epsilon = 0.001
    for (const district of districtList()) {
      const declared = boundsOf(district)
      const built = new Box3().setFromObject(scene.getObjectByName(district.id)!)

      expect(built.min.x, district.id).toBeGreaterThanOrEqual(declared.minX - epsilon)
      expect(built.max.x, district.id).toBeLessThanOrEqual(declared.maxX + epsilon)
      expect(built.min.y, district.id).toBeGreaterThanOrEqual(declared.minY - epsilon)
      expect(built.max.y, district.id).toBeLessThanOrEqual(declared.maxY + epsilon)
      expect(built.min.z, district.id).toBeGreaterThanOrEqual(declared.minZ - epsilon)
      expect(built.max.z, district.id).toBeLessThanOrEqual(declared.maxZ + epsilon)
    }
  })

  it('stands massing districts exactly on their plot', () => {
    // Anything not yet built out should still fill its declared footprint.
    for (const district of districtList()) {
      const object = scene.getObjectByName(district.id)!
      if (!(object instanceof Mesh)) continue

      const declared = boundsOf(district)
      const built = new Box3().setFromObject(object)
      expect(built.min.x, district.id).toBeCloseTo(declared.minX)
      expect(built.max.x, district.id).toBeCloseTo(declared.maxX)
      expect(built.max.y, district.id).toBeCloseTo(declared.maxY)
    }
  })

  it('places an object for everything the catalogue describes', () => {
    // Half of M3's exit test: nothing may be described but unbuildable.
    for (const entry of CATALOGUE.filter(isBuilding)) {
      expect(scene.getObjectByName(entry.id), entry.id).toBeDefined()
    }
  })

  it('gives every pickable building something to say', () => {
    // The other half: no orphans. A building you can click that then has
    // nothing to tell you is worse than one you cannot click.
    const pickable: string[] = []
    scene.traverse((object) => {
      if (object.name) pickable.push(object.name)
    })

    const orphans = pickable.filter((name) => !SCENERY.has(name) && !lookup(name))
    expect(orphans).toEqual([])
  })

  it('adds nothing to the scene that layout does not declare', () => {
    const declared = new Set<string>([
      ...SCENERY,
      ...districtList().map((district) => district.id),
    ])
    for (const child of scene.children) {
      expect(declared.has(child.name), `unexpected object: ${child.name}`).toBe(true)
    }
  })

  it('keeps scenery out of the catalogue entirely', () => {
    // The exemption above is only safe if scenery genuinely says nothing. If a
    // named piece of backdrop ever acquired a catalogue entry it would become
    // clickable and start making a claim, and the allow-list would be a hole
    // rather than a statement.
    for (const name of SCENERY) {
      expect(lookup(name), `${name} should describe nothing`).toBeUndefined()
    }
    expect(SCENERY.has(GROUND_NAME)).toBe(true)
  })
})
