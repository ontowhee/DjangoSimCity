import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import type { TracePlayer, TraceState } from './types'

/**
 * The hand-inspection surface, exposed as `window.DJANGOSIMCITY`.
 *
 * CLAUDE.md requires this to stay current — it is the primary tool for
 * diagnosing a scene by hand, and `tools/shoot.mjs` waits on `ready` rather
 * than sleeping for an arbitrary interval.
 *
 * `sim`, `bus`, `registry`, `flows` and `layout` join this in M1/M2.
 */
export interface DebugSurface {
  scene: Scene
  camera: PerspectiveCamera
  renderer: WebGLRenderer
  player: TracePlayer
  rig: unknown
  tour: unknown
  boot: unknown
  setTheme: (mode: "night" | "day") => void
  /**
   * Which quality tier was chosen, and which passes are actually in the chain.
   *
   * Exposed because the composer needs a GPU, so Vitest can only assert the
   * declared `TIER_PASSES` table. This is how `tools/probe.mjs` checks that the
   * running pipeline matches the table rather than trusting that it does.
   */
  tier: string
  passNames: () => readonly string[]
  /**
   * How many labels are drawn right now, and whether detail geometry is shown.
   *
   * Both depend on where the camera is, so neither can be asserted in Vitest
   * against a real scene graph and a real CSS2D renderer — `tools/probe.mjs`
   * moves the camera and reads these instead.
   */
  labelsShown: () => number
  detailShown: () => boolean
  /**
   * Runs a scenario by id, as choosing it from the palette would.
   *
   * The city's most interesting states are only reachable through the palette, so
   * without this neither `shoot.mjs` nor `probe.mjs` can photograph one — and a
   * state nobody can screenshot is a state nobody reviews.
   */
  runScenario: (id: string) => boolean
  trace: TraceState
  /**
   * The last real Django run, once someone has asked for one.
   *
   * This is how `tools/truth.mjs` captures the recording in
   * `observability/recorded.ts`: the fixture is taken from an actual run
   * rather than written by hand, because a hand-written recording of reality
   * is just an assertion wearing a costume.
   */
  groundTruth?: unknown
  /** True once the first frames have actually been drawn. */
  ready: boolean
}

declare global {
  interface Window {
    DJANGOSIMCITY?: DebugSurface
  }
}

export function installDebugSurface(surface: Omit<DebugSurface, 'ready'>): void {
  window.DJANGOSIMCITY = { ...surface, ready: false }
}

export function markReady(): void {
  if (window.DJANGOSIMCITY) {
    window.DJANGOSIMCITY.ready = true
  }
}
