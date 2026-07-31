import { describe, expect, it } from 'vitest'
import { Group, Mesh, Object3D } from 'three'
import { findPickableId } from './picking'

describe('findPickableId', () => {
  it('selects a building that is itself catalogued', () => {
    const district = new Group()
    district.name = 'gateway'
    expect(findPickableId(district)).toBe('gateway')
  })

  it('selects the arch when you click one of its posts', () => {
    const row = new Group()
    row.name = 'middleware-row'
    const arch = new Group()
    arch.name = 'arch-3'
    const post = new Mesh()
    arch.add(post)
    row.add(arch)

    // Nearest named concept wins, not the outermost one.
    expect(findPickableId(post)).toBe('arch-3')
  })

  it('resolves an unnamed part up to the district it belongs to', () => {
    const junction = new Group()
    junction.name = 'resolver-junction'
    const decoration = new Mesh()
    junction.add(decoration)

    expect(findPickableId(decoration)).toBe('resolver-junction')
  })

  it('ignores names that mean nothing to the catalogue', () => {
    const orphan = new Object3D()
    orphan.name = 'ground'
    expect(findPickableId(orphan)).toBeNull()
  })

  it('returns null when nothing was hit', () => {
    expect(findPickableId(undefined)).toBeNull()
    expect(findPickableId(null)).toBeNull()
  })
})
