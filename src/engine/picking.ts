import { Raycaster, Vector2, type Camera, type Object3D, type Scene } from 'three'
import { lookup } from '../sim/catalogue'

/**
 * Walks up from whatever the ray hit to the nearest thing worth naming.
 *
 * Clicking a post of an arch should select the arch; clicking the switch
 * tower should select the junction it belongs to. Sub-parts that are not
 * concepts in their own right stay unnamed and resolve to their parent.
 */
export function findPickableId(object: Object3D | null | undefined): string | null {
  let current: Object3D | null = object ?? null
  while (current) {
    if (current.name && lookup(current.name)) return current.name
    current = current.parent
  }
  return null
}

export interface Picker {
  dispose(): void
}

/** Turns clicks into catalogue ids. A drag is not a click. */
export function createPicker(
  scene: Scene,
  camera: Camera,
  domElement: HTMLElement,
  onPick: (id: string | null) => void,
): Picker {
  const raycaster = new Raycaster()
  const pointer = new Vector2()
  let downAt: { x: number; y: number } | null = null

  const onPointerDown = (event: PointerEvent): void => {
    downAt = { x: event.clientX, y: event.clientY }
  }

  const onPointerUp = (event: PointerEvent): void => {
    if (!downAt) return
    const moved = Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y)
    downAt = null
    // Orbiting the camera should not select whatever ends up under the cursor.
    if (moved > 4) return

    const rect = domElement.getBoundingClientRect()
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1

    raycaster.setFromCamera(pointer, camera)
    const hit = raycaster.intersectObjects(scene.children, true)[0]
    onPick(findPickableId(hit?.object))
  }

  domElement.addEventListener('pointerdown', onPointerDown)
  domElement.addEventListener('pointerup', onPointerUp)

  return {
    dispose() {
      domElement.removeEventListener('pointerdown', onPointerDown)
      domElement.removeEventListener('pointerup', onPointerUp)
    },
  }
}
