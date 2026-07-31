import type { TracePlayer, TraceState } from '../core/types'

export interface TracePlayerOptions {
  /** How long the request dwells at each stage. Scaled for human eyes. */
  readonly secondsPerStage?: number
}

export type { TracePlayer }

/** Before the request has entered the city. */
const START = -1

/**
 * Drives one trace forward in time, or holds it still to be looked at.
 *
 * Pure state — no three.js, no clock of its own. The frame loop hands it
 * elapsed time, which keeps playback deterministic and testable.
 */
export function createTracePlayer(
  trace: TraceState,
  options: TracePlayerOptions = {},
): TracePlayer {
  const secondsPerStage = options.secondsPerStage ?? 0.9
  const last = trace.stages.length - 1

  let position = START
  let playing = false

  const clamp = (value: number): number => Math.min(Math.max(value, START), last)
  const activeIndex = (): number => Math.max(START, Math.floor(position))

  return {
    state: () => ({ ...trace, activeIndex: activeIndex() }),
    position: () => position,
    playing: () => playing,
    currentStage: () => trace.stages[activeIndex()],

    play() {
      // Starting from the end replays rather than doing nothing.
      if (position >= last) position = START
      playing = true
    },
    pause() {
      playing = false
    },
    toggle() {
      if (playing) this.pause()
      else this.play()
    },

    seek(index) {
      position = clamp(index)
      playing = false
    },
    step(delta) {
      this.seek(activeIndex() + delta)
    },

    advance(deltaSeconds) {
      if (!playing) return
      position = clamp(position + deltaSeconds / secondsPerStage)
      if (position >= last) playing = false
    },

    reset() {
      position = START
      playing = false
    },
  }
}
