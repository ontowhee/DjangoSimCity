import {
  Color,
  DirectionalLight,
  HemisphereLight,
  PMREMGenerator,
  Scene,
  type Texture,
  type WebGLRenderer,
} from 'three'
import { RIGS, type ThemeMode } from '../core/theme'
import { SUN } from '../world/layout'

/**
 * The city's lighting rig.
 *
 * The important line here is the one that is *absent*. This used to be
 * `AmbientLight(0xffffff, 0.6)` plus one directional, and ambient light has no
 * direction: it adds the same amount to every surface regardless of which way
 * that surface faces. `MeshStandardMaterial` therefore got no specular response
 * and no form, and the city read as flat coloured cutouts however carefully the
 * geometry was placed. Indirect light comes from an environment map instead —
 * see SPEC.md §4.2.
 *
 * The map is generated, not loaded. CLAUDE.md forbids assets that cannot be
 * licensed and three.js is the only runtime dependency, so there is no HDRI to
 * fetch; `PMREMGenerator` prefilters a two-stop gradient scene built from the
 * mode's own sky colours. That keeps the environment consistent with the dome
 * the reader can see, which a stock studio HDRI would not be.
 *
 * Shadow extents come from `layout.ts`. Nothing here invents a coordinate.
 */
export interface Lighting {
  setTheme(mode: ThemeMode): void
  dispose(): void
}

/**
 * A scene whose only purpose is to be blurred into an environment map.
 *
 * Two hemispheres of flat colour: ground bounce below, sky above. Crude as a
 * picture and entirely adequate as irradiance, because all that survives
 * prefiltering is the low-frequency distribution of light over the sphere.
 */
function gradientEnvironment(mode: ThemeMode): Scene {
  const { sky } = RIGS[mode]
  const environment = new Scene()
  environment.background = new Color(sky.zenith)

  const bounce = new HemisphereLight(sky.zenith, sky.horizon, 1)
  environment.add(bounce)
  return environment
}

export function createLighting(
  scene: Scene,
  renderer: WebGLRenderer,
  mode: ThemeMode,
): Lighting {
  const pmrem = new PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader()

  const key = new DirectionalLight()
  key.position.set(SUN.position.x, SUN.position.y, SUN.position.z)
  key.castShadow = true

  const { shadowExtent } = SUN
  key.shadow.camera.left = -shadowExtent
  key.shadow.camera.right = shadowExtent
  key.shadow.camera.top = shadowExtent
  key.shadow.camera.bottom = -shadowExtent
  key.shadow.camera.far = SUN.shadowFar
  key.shadow.mapSize.set(2048, 2048)
  /*
   * Without a bias the city acquires shadow acne: every large flat roof
   * self-shadows in a moiré pattern, which reads as a material problem rather
   * than a depth-precision one. Normal bias handles the sloped-surface case that
   * a constant bias cannot.
   */
  key.shadow.bias = -0.0005
  key.shadow.normalBias = 0.02
  key.shadow.camera.updateProjectionMatrix()
  scene.add(key)

  // The fill is a hemisphere rather than a second directional: shadowed faces
  // should pick up the sky above and the ground below, not a second sun.
  const fill = new HemisphereLight()
  scene.add(fill)

  let environmentMap: Texture | undefined

  const apply = (next: ThemeMode): void => {
    const rig = RIGS[next]

    key.color.setHex(rig.key.color)
    key.intensity = rig.key.intensity

    /*
     * The rig's own fill colour, not the sky's zenith. Reusing the zenith here
     * was a real bug: day's zenith is a saturated blue, and pushing it onto every
     * up-facing surface turned the ground plate pale blue so it read as haze
     * rather than as ground. The fill is declared separately precisely so it can
     * be desaturated independently of the sky the reader sees.
     */
    fill.color.setHex(rig.fill.color)
    fill.groundColor.setHex(rig.fog.color)
    fill.intensity = rig.fill.intensity

    // Regenerated per mode, and the previous one released: a PMREM target is a
    // GPU allocation, and swapping themes repeatedly must not accumulate them.
    const source = gradientEnvironment(next)
    const generated = pmrem.fromScene(source)
    environmentMap?.dispose()
    environmentMap = generated.texture
    scene.environment = environmentMap
    scene.environmentIntensity = rig.envIntensity
  }

  apply(mode)

  return {
    setTheme: apply,
    dispose() {
      environmentMap?.dispose()
      pmrem.dispose()
      scene.environment = null
      scene.remove(key, fill)
    },
  }
}
