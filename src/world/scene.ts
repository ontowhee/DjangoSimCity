import { Color, Mesh, PlaneGeometry, Scene } from 'three'
import { DEFAULT_THEME, THEMES, type ThemeMode } from '../core/theme'
import { DISTRICT_MODULES } from './districts'
import { DISTRICTS, GROUND, GROUND_TOKEN, districtList } from './layout'
import { mat } from './materials'
import { ROADS_NAME, createRoads } from './roads'
import { SKY_NAME, applySkyTheme, createSky } from './sky'

export const GROUND_NAME = 'ground'

/**
 * Objects in the scene that are not claims about Django.
 *
 * The ground plate and the sky dome are backdrop: they carry no Django symbol,
 * the inspector must never offer them, and the catalogue must not describe them.
 * Naming the set is what keeps that an explicit exemption rather than a growing
 * list of `name !== …` checks in each test that trips over one.
 */
export const SCENERY: ReadonlySet<string> = new Set([GROUND_NAME, SKY_NAME, ROADS_NAME])

function createGround(theme: ThemeMode): Mesh {
  const geometry = new PlaneGeometry(GROUND.width, GROUND.depth)
  // PlaneGeometry is born standing up in the XY plane; lay it down.
  geometry.rotateX(-Math.PI / 2)

  const mesh = new Mesh(geometry, mat(theme, GROUND_TOKEN))
  mesh.name = GROUND_NAME
  mesh.userData.token = GROUND_TOKEN
  mesh.position.set(GROUND.center.x, GROUND.center.y, GROUND.center.z)
  mesh.receiveShadow = true
  return mesh
}

/**
 * Builds the city from `layout.ts` and the district registry.
 *
 * Every district is now built by its own module — there is no massing fallback,
 * because a district rendered as one solid box at its own full height hides the
 * machinery standing on it, which is the thing the city exists to show. If a
 * district needs a coordinate layout does not provide, the answer is to add it
 * to layout, not to reach for a literal here.
 */
export function createCity(theme: ThemeMode = DEFAULT_THEME): Scene {
  const scene = new Scene()
  // Kept as a fallback for the moment before the dome draws, and for anything
  // that reads scene.background — the dome is what a reader actually sees.
  scene.background = new Color(THEMES[theme].background)
  scene.add(createSky(theme))
  applySkyTheme(scene, theme)

  scene.add(createGround(theme))
  scene.add(createRoads(theme))
  for (const district of districtList()) {
    scene.add(DISTRICT_MODULES[district.id].build(theme))
  }
  return scene
}

export { DISTRICTS }
