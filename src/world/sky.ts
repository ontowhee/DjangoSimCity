import {
  BackSide,
  Color,
  Fog,
  Mesh,
  MeshBasicMaterial,
  Scene,
  ShaderMaterial,
  SphereGeometry,
} from 'three'
import { RIGS, type ThemeMode } from '../core/theme'
import { CITY_RADIUS } from './layout'

/**
 * The sky, and the haze in front of it.
 *
 * A flat `scene.background` gives a model no depth cue at all: the far side of
 * the city arrives at full contrast, so nothing reads as distant and the whole
 * thing flattens into a diagram. A gradient dome plus fog tuned to the city's own
 * radius is what turns it into a place — see SPEC.md §4.3.
 *
 * The dome is a two-stop vertical gradient, deliberately not a physical sky
 * model. It exists to be the horizon the fog resolves into and to match the
 * environment map the same colours generate in `engine/lighting.ts`; a
 * physically-derived sky would drift from that and the mismatch would be visible
 * where the ground meets the horizon.
 *
 * `SKY_NAME` is excluded from picking and from the theme repaint: it carries no
 * palette token because it is not a claim about Django, and the inspector must
 * never offer it as a building.
 */

export const SKY_NAME = 'sky-dome'

/* Comfortably outside the city, and inside the camera's far plane of 4000. */
const DOME_RADIUS = CITY_RADIUS * 6

const VERTEX = /* glsl */ `
  varying float vHeight;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    /* Normalised height over the dome, 0 at the horizon and 1 at the zenith. */
    vHeight = clamp(normalize(world.xyz).y, 0.0, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const FRAGMENT = /* glsl */ `
  uniform vec3 horizon;
  uniform vec3 zenith;
  varying float vHeight;
  void main() {
    /* sqrt biases the blend toward the horizon, where the eye actually is. */
    gl_FragColor = vec4(mix(horizon, zenith, sqrt(vHeight)), 1.0);
  }
`

export function createSky(mode: ThemeMode): Mesh {
  const { sky } = RIGS[mode]

  const material = new ShaderMaterial({
    uniforms: {
      horizon: { value: new Color(sky.horizon) },
      zenith: { value: new Color(sky.zenith) },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: BackSide,
    depthWrite: false,
    // The dome is the backdrop, never a lit surface, so tone mapping and fog
    // must both leave it alone — fogging the sky would grey out its own horizon.
    toneMapped: false,
    fog: false,
  })

  const mesh = new Mesh(new SphereGeometry(DOME_RADIUS, 32, 16), material)
  mesh.name = SKY_NAME
  mesh.frustumCulled = false
  mesh.raycast = () => {}
  return mesh
}

/** Repaints the dome and the haze. Called from the same place as `applyTheme`. */
export function applySkyTheme(scene: Scene, mode: ThemeMode): void {
  const rig = RIGS[mode]

  const dome = scene.getObjectByName(SKY_NAME)
  if (dome instanceof Mesh && dome.material instanceof ShaderMaterial) {
    const { horizon, zenith } = dome.material.uniforms
    ;(horizon!.value as Color).setHex(rig.sky.horizon)
    ;(zenith!.value as Color).setHex(rig.sky.zenith)
  } else if (dome instanceof Mesh && dome.material instanceof MeshBasicMaterial) {
    dome.material.color.setHex(rig.sky.horizon)
  }

  // Resolved here, because this is the side of the boundary that knows how big
  // the city is. core/theme.ts states the haze in radii; layout owns the radius.
  const near = rig.fog.nearRadii * CITY_RADIUS
  const far = rig.fog.farRadii * CITY_RADIUS

  if (scene.fog instanceof Fog) {
    scene.fog.color.setHex(rig.fog.color)
    scene.fog.near = near
    scene.fog.far = far
  } else {
    scene.fog = new Fog(rig.fog.color, near, far)
  }
}
