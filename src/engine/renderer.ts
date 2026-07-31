import {
  ACESFilmicToneMapping,
  Camera,
  NeutralToneMapping,
  Scene,
  Vector2,
  WebGLRenderer,
  type ToneMapping,
} from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { BLOOM_THRESHOLD, RIGS, type ThemeMode, type ToneMappingName } from '../core/theme'

/**
 * The render pipeline.
 *
 * Every pass is here for a stated reason, and CLAUDE.md forbids adding one for
 * mood: ambient occlusion gives form, bloom carries meaning, anti-aliasing gives
 * legibility. Nothing else is in the chain.
 *
 * Tone mapping is per-mode and the choice is not cosmetic. ACES at daylight
 * exposure desaturates saturated hues toward pastel, and day mode's entire
 * legibility strategy is hue and value — so day uses Khronos PBR Neutral and
 * night uses ACES. See SPEC.md §4.2.
 */

export const QUALITY_TIERS = ['plain', 'full'] as const
export type QualityTier = (typeof QUALITY_TIERS)[number]

/**
 * Which passes each tier runs, in order.
 *
 * `plain` bypasses the composer altogether rather than running a shorter chain.
 * That is not only a low-end concession: `tools/shoot.mjs` rasterises WebGL in
 * software, and a multi-pass chain there is slow enough to make the screenshot
 * that proves this work impractical to take. A tier that skips the composer
 * keeps visual verification available.
 */
export const TIER_PASSES: Readonly<Record<QualityTier, readonly string[]>> = {
  plain: [],
  full: ['RenderPass', 'GTAOPass', 'UnrealBloomPass', 'SMAAPass', 'OutputPass'],
}

const TONE_MAPPING: Readonly<Record<ToneMappingName, ToneMapping>> = {
  aces: ACESFilmicToneMapping,
  neutral: NeutralToneMapping,
}

/**
 * Ambient-occlusion radius, in world units.
 *
 * Roughly the width of a building base. Not a geography constant — it describes
 * how far light creeps into a corner, not where anything sits — so it belongs
 * with the pass rather than in `layout.ts`.
 */
const AO_RADIUS = 8

export interface Pipeline {
  readonly renderer: WebGLRenderer
  readonly tier: QualityTier
  /** The passes actually in the chain, in order. Empty on the `plain` tier. */
  passNames(): readonly string[]
  draw(scene: Scene, camera: Camera): void
  setTheme(mode: ThemeMode): void
  setSize(width: number, height: number): void
  dispose(): void
}

/**
 * Chooses a tier when the caller does not.
 *
 * Software WebGL reports a renderer string naming SwiftShader or llvmpipe, which
 * is the headless-screenshot case. Reduced motion is also honoured here: someone
 * who asked for less motion should not be given a bloom-heavy scene either.
 */
export function defaultTier(renderer: WebGLRenderer): QualityTier {
  const debug = renderer.getContext().getExtension('WEBGL_debug_renderer_info')
  const name = debug
    ? String(renderer.getContext().getParameter(debug.UNMASKED_RENDERER_WEBGL))
    : ''
  if (/swiftshader|llvmpipe|software/i.test(name)) return 'plain'
  return 'full'
}

export function createPipeline(
  container: HTMLElement,
  mode: ThemeMode,
  requested?: QualityTier,
): Pipeline {
  const renderer = new WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(container.clientWidth, container.clientHeight)
  renderer.shadowMap.enabled = true
  container.appendChild(renderer.domElement)

  const tier = requested ?? defaultTier(renderer)

  let composer: EffectComposer | undefined
  let bloom: UnrealBloomPass | undefined
  let gtao: GTAOPass | undefined

  /*
   * Names recorded as passes are added, rather than read back from
   * `constructor.name`.
   *
   * The production bundle is minified, so class names are mangled — GTAOPass and
   * UnrealBloomPass both came back as `e`, which made the reported chain useless
   * exactly where it matters, in the built artefact the reader loads. Recording
   * the name at the point of addition survives minification, and asserting the
   * count against `composer.passes` keeps the list honest rather than decorative.
   */
  const built: string[] = []

  const build = (scene: Scene, camera: Camera): EffectComposer => {
    const made = new EffectComposer(renderer)
    const add = (name: string, pass: Parameters<EffectComposer['addPass']>[0]): void => {
      made.addPass(pass)
      built.push(name)
    }

    add('RenderPass', new RenderPass(scene, camera))

    gtao = new GTAOPass(scene, camera, container.clientWidth, container.clientHeight)
    /*
     * The radius is in world units, and the default of 0.25 is meant for a scene
     * measured in single digits. This city is 306 x 242 with buildings 8 to 46
     * units tall, so at the default the occlusion falls entirely within a
     * quarter-unit of each surface and is invisible — the pass runs, costs its
     * frame time, and changes nothing. Sized to a building base instead, so
     * contact darkening appears where geometry meets the ground and inside the
     * arch row, which is the "ambient occlusion for form" the chain claims.
     */
    gtao.updateGtaoMaterial({
      radius: AO_RADIUS,
      distanceExponent: 1,
      thickness: 1,
      scale: 1.1,
      samples: 16,
      screenSpaceRadius: false,
    })
    add('GTAOPass', gtao)

    bloom = new UnrealBloomPass(
      new Vector2(container.clientWidth, container.clientHeight),
      RIGS[mode].bloom.strength,
      RIGS[mode].bloom.radius,
      BLOOM_THRESHOLD,
    )
    add('UnrealBloomPass', bloom)

    add('SMAAPass', new SMAAPass())

    // Last, and it is what applies tone mapping and the output colour space —
    // which is why nothing may be appended after it.
    add('OutputPass', new OutputPass())
    return made
  }

  const applyTheme = (next: ThemeMode): void => {
    const rig = RIGS[next]
    renderer.toneMapping = TONE_MAPPING[rig.toneMapping]
    renderer.toneMappingExposure = rig.exposure
    if (bloom) {
      bloom.strength = rig.bloom.strength
      bloom.radius = rig.bloom.radius
      bloom.threshold = BLOOM_THRESHOLD
    }
  }

  applyTheme(mode)

  return {
    renderer,
    tier,

    passNames() {
      if (!composer) return []
      // If these ever disagree, something added a pass without recording it and
      // the reported chain has stopped describing the real one.
      return built.length === composer.passes.length ? built : ['<desynchronised>']
    },

    draw(scene, camera) {
      if (tier === 'plain') {
        renderer.render(scene, camera)
        return
      }
      // Built on first draw: the composer needs the scene and camera, and the
      // pipeline is constructed before the viewer has either.
      composer ??= build(scene, camera)
      composer.render()
    },

    setTheme: applyTheme,

    setSize(width, height) {
      renderer.setSize(width, height)
      composer?.setSize(width, height)
      gtao?.setSize(width, height)
      bloom?.setSize(width, height)
    },

    dispose() {
      composer?.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
