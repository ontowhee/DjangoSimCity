import type { Scene } from 'three'
import type { DistrictId } from '../core/types'
import { BOOT_SEQUENCE, districtsReadyAt } from '../sim/boot'
import { prefersReducedMotion } from '../core/motion'
import { districtList } from '../world/layout'

export interface BootAnimation {
  /** Play from the first step to the named one. */
  runTo(stepId: string, secondsPerStep?: number): void
  /** Show the finished city, with nothing hidden. */
  finish(): void
  update(deltaSeconds: number): void
  readonly step: number
  readonly running: boolean
}

/**
 * The city raising itself, phase by phase.
 *
 * Districts are hidden until the boot step that brings them into existence.
 * The ORM District stays dark through phase one, because model classes do not
 * exist until phase two — that absence is the lesson.
 */
export function createBootAnimation(scene: Scene): BootAnimation {
  let step = BOOT_SEQUENCE.length - 1
  let target = step
  let elapsed = 0
  let secondsPerStep = 0.25

  const apply = (): void => {
    const raised = districtsReadyAt(step)
    for (const district of districtList()) {
      const object = scene.getObjectByName(district.id)
      if (object) object.visible = raised.has(district.id as DistrictId)
    }
  }

  return {
    get step() {
      return step
    },
    get running() {
      return step < target
    },

    runTo(stepId, seconds = 0.25) {
      // No sweeping waves for anyone who asked not to have them.
      if (prefersReducedMotion()) {
        this.finish()
        return
      }
      const index = BOOT_SEQUENCE.findIndex((entry) => entry.id === stepId)
      target = index >= 0 ? index : BOOT_SEQUENCE.length - 1
      secondsPerStep = seconds
      step = 0
      elapsed = 0
      apply()
    },

    finish() {
      step = BOOT_SEQUENCE.length - 1
      target = step
      apply()
    },

    update(deltaSeconds) {
      if (step >= target) return
      elapsed += deltaSeconds
      while (elapsed >= secondsPerStep && step < target) {
        elapsed -= secondsPerStep
        step += 1
      }
      apply()
    },
  }
}
