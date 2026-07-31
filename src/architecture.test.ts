import { readFileSync, readdirSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  LOCAL_SPACE_MARKER,
  declaresLocalSpace,
  findHardCodedCoordinates,
  findThreeImports,
} from './core/guards'

const SRC = fileURLToPath(new URL('.', import.meta.url))

function sourceFiles(dir: string): string[] {
  const entries = readdirSync(join(SRC, dir), { withFileTypes: true })
  return entries.flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    if (extname(entry.name) !== '.ts') return []
    if (entry.name.endsWith('.test.ts')) return []
    return [path]
  })
}

const read = (path: string): string => readFileSync(join(SRC, path), 'utf8')

describe('findThreeImports', () => {
  it('catches a static three.js import', () => {
    expect(findThreeImports(`import { Scene } from 'three'`)).toEqual(['three'])
  })

  it('catches a three.js addon import', () => {
    const source = `import { OrbitControls } from 'three/addons/controls/OrbitControls.js'`
    expect(findThreeImports(source)).toEqual([
      'three/addons/controls/OrbitControls.js',
    ])
  })

  it('catches a lazy three.js import', () => {
    expect(findThreeImports(`const m = await import("three")`)).toEqual(['three'])
  })

  it('passes a module that imports something else entirely', () => {
    expect(findThreeImports(`import { x } from './threeish-helper'`)).toEqual([])
  })
})

describe('the sim layer', () => {
  it('never imports three.js', () => {
    for (const path of sourceFiles('sim')) {
      expect(findThreeImports(read(path)), path).toEqual([])
    }
  })
})

describe('findHardCodedCoordinates', () => {
  it('catches a literal position', () => {
    expect(findHardCodedCoordinates(`mesh.position.set(10, 0, -5)`)).not.toEqual([])
  })

  it('catches a literal axis assignment', () => {
    expect(findHardCodedCoordinates(`mesh.position.y = 12`)).not.toEqual([])
  })

  it('catches a literal vector', () => {
    expect(findHardCodedCoordinates(`new Vector3(1, 2, 3)`)).not.toEqual([])
  })

  it('passes coordinates derived from layout', () => {
    const source = `
      mesh.position.set(anchor.x, size.height / 2, anchor.z)
      mesh.position.y = size.height / 2
      camera.position.set(CAMERA.position.x, CAMERA.position.y, CAMERA.position.z)
    `
    expect(findHardCodedCoordinates(source)).toEqual([])
  })
})

describe('declaresLocalSpace', () => {
  it('sees the marker in a doc comment', () => {
    expect(declaresLocalSpace(`/** ${LOCAL_SPACE_MARKER} — offsets are local. */`)).toBe(
      true,
    )
  })

  it('does not see it where it is absent', () => {
    expect(declaresLocalSpace(`/** An ordinary module. */`)).toBe(false)
  })
})

describe('geography', () => {
  /**
   * Where a module may declare local space. Nowhere else.
   *
   * `world/parts.ts` qualifies because it is the shared vocabulary the district
   * modules are built from — a deck and a block are described relative to their
   * own origin and know nothing about where they will stand.
   */
  const localSpaceAllowed = (path: string): boolean =>
    path.startsWith(join('world', 'districts')) || path === join('world', 'parts.ts')

  it('has exactly one owner of cross-district position', () => {
    // layout.ts may hold coordinates. A district module may hold *local* ones,
    // having said so, because detail inside a building is not geography.
    const paths = [...sourceFiles('world'), ...sourceFiles('engine')].filter(
      (path) => relative('world', path) !== 'layout.ts',
    )
    expect(paths.length).toBeGreaterThan(0)

    for (const path of paths) {
      if (declaresLocalSpace(read(path))) continue
      expect(findHardCodedCoordinates(read(path)), path).toEqual([])
    }
  })

  it('only lets district modules declare local space', () => {
    // The escape hatch is narrow on purpose. If engine/ or scene.ts could claim
    // it, "one geography owner" would be a comment rather than a rule.
    for (const path of [...sourceFiles('world'), ...sourceFiles('engine')]) {
      if (!declaresLocalSpace(read(path))) continue
      expect(localSpaceAllowed(path), `${path} may not declare local space`).toBe(true)
    }
  })

  it('makes the escape hatch cost something', () => {
    // A district module that declares local space is bound by anchoring.test.ts
    // instead. If that file ever disappeared the hatch would become free, so its
    // existence is asserted here rather than assumed.
    expect(readdirSync(join(SRC, 'world'))).toContain('anchoring.test.ts')
  })
})
