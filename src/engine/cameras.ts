import { Vector3, type PerspectiveCamera } from 'three'
import { FlyControls } from 'three/addons/controls/FlyControls.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js'
import { prefersReducedMotion } from '../core/motion'
import { EYE_HEIGHT, type Framing } from '../world/layout'

export type CameraMode = 'orbit' | 'fly' | 'walk'

export const CAMERA_MODES: readonly CameraMode[] = ['orbit', 'fly', 'walk']

export interface CameraRig {
  mode(): CameraMode
  setMode(mode: CameraMode): void
  /** Glide to a framing rather than cutting, so you keep your bearings. */
  flyTo(framing: Framing): void
  /**
   * What the camera is looking at.
   *
   * Not derivable from `camera.position`: a framing pulls the eye back from its
   * subject, so Validation Hall's framing puts the eye nearer the ORM District
   * than the hall it is framing. Without this, "did the camera go to the right
   * district" is unanswerable from outside.
   */
  target(): { x: number; y: number; z: number }
  update(deltaSeconds: number): void
  onModeChange(listener: (mode: CameraMode) => void): () => void
  dispose(): void
}

const TRANSITION_SECONDS = 0.8
const WALK_SPEED = 40

/** Smoothstep, so the glide eases in and out instead of jerking. */
const ease = (t: number): number => t * t * (3 - 2 * t)

export function createCameraRig(
  camera: PerspectiveCamera,
  domElement: HTMLElement,
  initial: Framing,
): CameraRig {
  const orbit = new OrbitControls(camera, domElement)
  orbit.enableDamping = true
  orbit.target.set(initial.target.x, initial.target.y, initial.target.z)
  orbit.update()

  const fly = new FlyControls(camera, domElement)
  fly.movementSpeed = 60
  fly.rollSpeed = 0.5
  fly.dragToLook = true
  fly.enabled = false

  const walk = new PointerLockControls(camera, domElement)
  const pressed = new Set<string>()

  let mode: CameraMode = 'orbit'
  const listeners: ((mode: CameraMode) => void)[] = []

  // Reused every frame — the frame loop allocates nothing.
  const fromPosition = new Vector3()
  const toPosition = new Vector3()
  const fromTarget = new Vector3()
  const toTarget = new Vector3()
  const scratch = new Vector3()
  let transition = 0

  const onKeyDown = (event: KeyboardEvent): void => {
    pressed.add(event.code)
  }
  const onKeyUp = (event: KeyboardEvent): void => {
    pressed.delete(event.code)
  }
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)

  const applyMode = (): void => {
    orbit.enabled = mode === 'orbit'
    fly.enabled = mode === 'fly'
    if (mode === 'walk') {
      // Drop to standing height; the city should feel inhabited from here.
      camera.position.y = EYE_HEIGHT
      walk.lock()
    } else if (walk.isLocked) {
      walk.unlock()
    }
    for (const listener of listeners) listener(mode)
  }

  return {
    mode: () => mode,

    // A copy, not the live vector: handing out orbit.target would let a caller
    // move the camera by mutating what it thought was a reading.
    target: () => ({ x: orbit.target.x, y: orbit.target.y, z: orbit.target.z }),

    setMode(next) {
      if (next === mode) return
      mode = next
      transition = 0
      applyMode()
    },

    flyTo(framing) {
      // Glides always land in orbit, which is the mode you can look around in.
      mode = 'orbit'
      applyMode()
      fromPosition.copy(camera.position)
      fromTarget.copy(orbit.target)
      toPosition.set(framing.position.x, framing.position.y, framing.position.z)
      toTarget.set(framing.target.x, framing.target.y, framing.target.z)
      // Someone who asked for less motion gets a cut, not a flight.
      transition = prefersReducedMotion() ? 1 : Number.EPSILON
    },

    update(deltaSeconds) {
      if (transition > 0) {
        transition = Math.min(transition + deltaSeconds / TRANSITION_SECONDS, 1)
        const t = ease(transition)
        camera.position.copy(scratch.copy(fromPosition).lerp(toPosition, t))
        orbit.target.copy(scratch.copy(fromTarget).lerp(toTarget, t))
        orbit.update()
        if (transition >= 1) transition = 0
        return
      }

      if (mode === 'orbit') {
        orbit.update()
        return
      }
      if (mode === 'fly') {
        fly.update(deltaSeconds)
        return
      }

      if (walk.isLocked) {
        const distance = WALK_SPEED * deltaSeconds
        if (pressed.has('KeyW')) walk.moveForward(distance)
        if (pressed.has('KeyS')) walk.moveForward(-distance)
        if (pressed.has('KeyA')) walk.moveRight(-distance)
        if (pressed.has('KeyD')) walk.moveRight(distance)
      }
      // Walking keeps your feet on the ground.
      camera.position.y = EYE_HEIGHT
    },

    onModeChange(listener) {
      listeners.push(listener)
      return () => {
        const index = listeners.indexOf(listener)
        if (index >= 0) listeners.splice(index, 1)
      }
    },

    dispose() {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      orbit.dispose()
      fly.dispose()
      walk.dispose()
    },
  }
}
