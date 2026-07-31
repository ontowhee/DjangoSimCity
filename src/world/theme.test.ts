import { describe, expect, it } from 'vitest'
import { BoxGeometry, Color, Mesh, MeshStandardMaterial, Scene } from 'three'
import { THEMES } from '../core/theme'
import { neon } from './materials'
import { SCENERY, createCity } from './scene'
import { applyTheme, themedMeshCount } from './theme'

describe('applyTheme', () => {
  it('tags every mesh in the city with the token it was built from', () => {
    // A mesh with no token would silently keep its night colour in day mode.
    const scene = createCity('night')
    const untagged: string[] = []
    scene.traverse((object) => {
      // Scenery is repainted by applySkyTheme, which drives shader uniforms
      // rather than a palette token, so it is deliberately untagged.
      if (SCENERY.has(object.name)) return
      if (object instanceof Mesh && object.userData.token === undefined) {
        untagged.push(object.name || '(unnamed)')
      }
    })
    expect(untagged).toEqual([])
    expect(themedMeshCount(scene)).toBeGreaterThan(20)
  })

  it('repaints the ground when the theme changes', () => {
    const scene = createCity('night')
    applyTheme(scene, 'day')

    const ground = scene.getObjectByName('ground') as Mesh
    const material = ground.material as unknown as { color: Color }
    expect(material.color.getHex()).toBe(THEMES.day.colors.structure)
  })

  it('repaints a district', () => {
    const scene = createCity('night')
    applyTheme(scene, 'day')

    const orm = scene.getObjectByName('queryset-yard') as Mesh
    const material = orm.material as unknown as { color: Color }
    expect(material.color.getHex()).toBe(THEMES.day.colors.lazy)
  })

  it('changes the sky behind the city', () => {
    const scene = createCity('night')
    applyTheme(scene, 'day')
    expect((scene.background as Color).getHex()).toBe(THEMES.day.background)
  })

  it('goes back again', () => {
    const scene = createCity('night')
    applyTheme(scene, 'day')
    applyTheme(scene, 'night')

    const ground = scene.getObjectByName('ground') as Mesh
    const material = ground.material as unknown as { color: Color }
    expect(material.color.getHex()).toBe(THEMES.night.colors.structure)
  })

  it('repaints emissive on a meaning material, not just its colour', () => {
    // A neon material carries the token in two channels: colour and emissive.
    // Repainting only the first leaves the glow the previous theme's hue, so a
    // theme swap would half-work — and it would only show up on whichever
    // district happened to use neon() first, long after this code was written.
    const scene = new Scene()
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), neon('night', 'sql'))
    mesh.userData.token = 'sql'
    scene.add(mesh)

    applyTheme(scene, 'day')

    const material = mesh.material as MeshStandardMaterial
    expect(material.color.getHex()).toBe(THEMES.day.colors.sql)
    expect(material.emissive.getHex()).toBe(THEMES.day.colors.sql)
  })

  it('leaves a structure material with no glow it did not have', () => {
    // The other half of the bloom rule: repainting must not invent emissive on
    // a matte surface, or every deck in the city starts glowing on theme swap.
    const scene = createCity('night')
    applyTheme(scene, 'day')

    const yard = scene.getObjectByName('queryset-yard') as Mesh
    const material = yard.material as MeshStandardMaterial
    expect(material.emissiveIntensity).toBe(0)
  })

  it('keeps every building where it was', () => {
    // A recolour, not a rebuild.
    const scene = createCity('night')
    const before = scene.getObjectByName('middleware-row')!.position.clone()
    applyTheme(scene, 'day')
    expect(scene.getObjectByName('middleware-row')!.position).toEqual(before)
  })
})
