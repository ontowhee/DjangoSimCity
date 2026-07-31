import { Clock, PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import { DEFAULT_THEME, type ThemeMode } from '../core/theme'
import { CAMERA_OVERVIEW, type Framing } from '../world/layout'
import { createCameraRig, type CameraRig } from './cameras'
import { createLighting } from './lighting'
import { createPipeline, type QualityTier } from './renderer'

export interface Viewer {
  readonly renderer: WebGLRenderer
  readonly camera: PerspectiveCamera
  readonly rig: CameraRig
  readonly scene: Scene
  /** Which passes are running, in order. Empty when the composer is bypassed. */
  passNames(): readonly string[]
  readonly tier: QualityTier
  /**
   * Swaps the lighting rig, the tone-mapping operator and the bloom settings.
   *
   * Day and night are different pipelines rather than one dimmed, so this is not
   * a recolour — see SPEC.md §4.2. `world/applyTheme` repaints the materials;
   * this repaints the light they are seen under.
   */
  setTheme(mode: ThemeMode): void
  /** Called every frame with elapsed seconds. */
  onFrame(listener: (deltaSeconds: number) => void): () => void
  onResize(listener: (width: number, height: number) => void): () => void
  dispose(): void
}

/**
 * Mounts a scene into a canvas and starts the frame loop.
 *
 * Only that. The render pipeline lives in `renderer.ts` and the lighting rig in
 * `lighting.ts`, because M12 rewrites both and neither change should have to
 * touch canvas mounting, resize handling, or the loop.
 *
 * The frame loop allocates nothing — see CLAUDE.md. Anything that needs a
 * vector or colour per frame must own a reusable instance.
 */
export function createViewer(
  scene: Scene,
  container: HTMLElement,
  framing: Framing = CAMERA_OVERVIEW,
  mode: ThemeMode = DEFAULT_THEME,
  tier?: QualityTier,
): Viewer {
  const pipeline = createPipeline(container, mode, tier)
  const { renderer } = pipeline

  /*
   * The near plane is 0.5 rather than 0.1. Depth precision is distributed
   * hyperbolically between near and far, so a 0.1 near plane against a 4000 far
   * plane spends most of the buffer on the first few metres — which the ambient
   * occlusion and the shadow map both then have to work around. Walk mode puts
   * the eye at 5 units, so nothing legitimate is ever closer than this.
   */
  const camera = new PerspectiveCamera(
    50,
    container.clientWidth / container.clientHeight,
    0.5,
    4000,
  )
  camera.position.set(framing.position.x, framing.position.y, framing.position.z)

  const rig = createCameraRig(camera, renderer.domElement, framing)

  const lighting = createLighting(scene, renderer, mode)

  const frameListeners: ((deltaSeconds: number) => void)[] = []
  const resizeListeners: ((width: number, height: number) => void)[] = []

  const handleResize = (): void => {
    const { clientWidth, clientHeight } = container
    camera.aspect = clientWidth / clientHeight
    camera.updateProjectionMatrix()
    pipeline.setSize(clientWidth, clientHeight)
    for (const listener of resizeListeners) listener(clientWidth, clientHeight)
  }
  window.addEventListener('resize', handleResize)

  const clock = new Clock()
  renderer.setAnimationLoop(() => {
    const delta = clock.getDelta()
    for (const listener of frameListeners) listener(delta)
    rig.update(delta)
    pipeline.draw(scene, camera)
  })

  return {
    renderer,
    camera,
    rig,
    scene,
    tier: pipeline.tier,

    passNames: () => pipeline.passNames(),

    setTheme(mode) {
      lighting.setTheme(mode)
      pipeline.setTheme(mode)
    },

    onFrame(listener) {
      frameListeners.push(listener)
      return () => {
        const index = frameListeners.indexOf(listener)
        if (index >= 0) frameListeners.splice(index, 1)
      }
    },
    onResize(listener) {
      resizeListeners.push(listener)
      return () => {
        const index = resizeListeners.indexOf(listener)
        if (index >= 0) resizeListeners.splice(index, 1)
      }
    },

    dispose(): void {
      renderer.setAnimationLoop(null)
      window.removeEventListener('resize', handleResize)
      rig.dispose()
      lighting.dispose()
      pipeline.dispose()
    },
  }
}
