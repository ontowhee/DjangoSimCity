import { Mesh, Object3D, Raycaster, Vector3, type PerspectiveCamera, type Scene } from 'three'
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import { MIDDLEWARE } from '../sim'
import { CITY_RADIUS } from '../world/layout'
import { SCENERY } from '../world/scene'
import {
  ARCH_SLOTS,
  DISTRICTS,
  ORM_SLOTS,
  ORM_WORKS,
  archLabelHeight,
  ormLabelHeight,
} from '../world/layout'

export interface Labels {
  render(scene: Scene, camera: PerspectiveCamera): void
  resize(width: number, height: number): void
  /** How many labels are currently drawn. For the probe and for diagnosis. */
  visibleCount(): number
  dispose(): void
}

/**
 * How far a class of label survives before it is dropped.
 *
 * In city radii, so these stay meaningful if the city changes size. Arch labels
 * go first because there are seven of them within a few metres of each other:
 * from across the city they are a smear that says nothing, and dropping them
 * leaves the district labels legible. District labels have the longest reach
 * because from far away they are the only thing worth reading.
 */
const FADE_RADII = {
  arch: 1.5,
  work: 1.9,
  district: 5,
} as const

type LabelKind = keyof typeof FADE_RADII

interface Tracked {
  readonly object: CSS2DObject
  readonly element: HTMLElement
  readonly fadeAt: number
  /** Last known occlusion verdict, refreshed a few labels at a time. */
  occluded: boolean
  /** Measured once: the text never changes and the font size is fixed. */
  width: number
  height: number
  /** Scratch, refilled each frame rather than reallocated. */
  x: number
  y: number
  rank: number
}

/**
 * Padding around a label's box when testing for collisions, in pixels.
 *
 * Two labels that merely touch are already hard to read as two things, so they
 * are separated before they actually overlap.
 */
const CROWDING = 4

/**
 * How many labels are occlusion-tested per frame.
 *
 * Raycasting every label every frame is the obvious version and it is far too
 * expensive: each ray walks the whole city. Verdicts change slowly compared with
 * frame rate, so they are refreshed round-robin and reused in between. A label
 * can therefore be one frame stale during a fast camera move, which is invisible.
 */
const OCCLUSION_BUDGET = 6

function label(text: string, className: string): CSS2DObject {
  const element = document.createElement('div')
  element.className = `label ${className}`
  element.textContent = text
  return new CSS2DObject(element)
}

/**
 * Names on the buildings.
 *
 * The label on a building is the class name — plain-language explanation goes
 * underneath it in the inspector, never instead of it. See CLAUDE.md.
 */
/** The label on a building is the class name, exactly as Django spells it. */
const ORM_WORK_LABELS: Readonly<Record<(typeof ORM_WORKS)[number], string>> = {
  'manager-gatehouse': 'Manager',
  'queryset-yard': 'QuerySet',
  'query-assembly': 'Query',
  'compiler-works': 'SQLCompiler',
  'connection-gate': 'CursorWrapper',
  'relation-sidings': 'ForwardManyToOneDescriptor',
  'atomic-airlock': 'transaction.atomic',
  'barred-gate': 'select_for_update',
  'collector-yard': 'Collector',
}

export function createLabels(scene: Scene, container: HTMLElement): Labels {
  const renderer = new CSS2DRenderer()
  renderer.setSize(container.clientWidth, container.clientHeight)
  renderer.domElement.style.position = 'absolute'
  renderer.domElement.style.top = '0'
  renderer.domElement.style.left = '0'
  renderer.domElement.style.pointerEvents = 'none'
  // Below the panels: a building's name must never cover the inspector.
  renderer.domElement.style.zIndex = '1'
  container.appendChild(renderer.domElement)

  const tracked: Tracked[] = []
  const track = (marker: CSS2DObject, kind: LabelKind): void => {
    scene.add(marker)
    tracked.push({
      object: marker,
      element: marker.element as HTMLElement,
      fadeAt: FADE_RADII[kind] * CITY_RADIUS,
      occluded: false,
      width: 0,
      height: 0,
      x: 0,
      y: 0,
      rank: 0,
    })
  }

  // One label per arch, in MIDDLEWARE order, climbing so seven class names
  // stay readable instead of colliding into a smear.
  MIDDLEWARE.forEach((entry, index) => {
    const slot = ARCH_SLOTS[index]!
    const marker = label(`${index + 1}. ${entry.name}`, 'label--arch')
    marker.position.set(slot.x, archLabelHeight(index), slot.z)
    track(marker, 'arch')
  })

  const districtLabels: readonly [keyof typeof DISTRICTS, string][] = [
    ['gateway', 'WSGIHandler.__call__'],
    ['resolver-junction', 'URLResolver.resolve'],
    ['view-quarter', 'your view'],
    ['city-hall', 'django.setup()'],
    ['template-works', 'Template.render'],
    // Just "the database". The PGSimCity hand-off that CLAUDE.md asks us to keep
    // lives in SPEC §6.3, in the in-app disclosure for this district, and in the
    // legal notice — the credit is intact without riding on the building itself.
    ['harbor-wall', 'the database'],
  ]

  // One label per work in the ORM District, at its own roof height. The
  // district itself is deliberately not labelled: it holds a Manager, a
  // QuerySet, a Query and a compiler, and calling the whole thing "QuerySet"
  // would blur four things Django keeps apart.
  ORM_WORKS.forEach((name, index) => {
    const slot = ORM_SLOTS[index]!
    const marker = label(ORM_WORK_LABELS[name], 'label--district')
    marker.position.set(slot.x, ormLabelHeight(name), slot.z)
    track(marker, 'work')
  })

  for (const [id, text] of districtLabels) {
    const district = DISTRICTS[id]
    const marker = label(text, 'label--district')
    marker.position.set(
      district.anchor.x,
      district.anchor.y + district.size.height + 3,
      district.anchor.z,
    )
    track(marker, 'district')
  }

  // Allocated once. The frame loop allocates nothing — see CLAUDE.md.
  const raycaster = new Raycaster()
  const anchor = new Vector3()
  const toLabel = new Vector3()
  let cursor = 0
  let shown = 0
  let width = container.clientWidth
  let height = container.clientHeight
  /* Flat [left, right, top, bottom] quads. Reused: the frame loop allocates nothing. */
  const kept: number[] = []

  /**
   * What is allowed to hide a label: opaque buildings, and nothing else.
   *
   * Collected once rather than intersected against the whole scene each time,
   * which is both faster and — more importantly — correct. Ray-testing the whole
   * scene made Client Sky's translucent sheet an occluder: it spans the entire
   * Boulevard at y = 60, so from any overhead camera it swallowed every label
   * beneath it and the Boulevard silently lost all seven middleware names plus
   * the resolver, the view and the template works. Something you can see through
   * cannot hide anything.
   *
   * Scenery is excluded for the same reason it is excluded from picking: the
   * ground, the roads and the sky are not buildings.
   */
  const occluders: Object3D[] = []
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return
    if (SCENERY.has(object.name)) return
    const material = object.material
    if (Array.isArray(material)) return
    if ('transparent' in material && material.transparent) return
    if ('opacity' in material && typeof material.opacity === 'number' && material.opacity < 1) {
      return
    }
    occluders.push(object)
  })

  /**
   * Whether something in the city stands between the camera and a label.
   *
   * A label is anchored above its building, so the building itself is normally
   * not in the way — what this catches is a label on the far side of the city
   * reading as though it belonged to whatever is in front of it. That is the
   * failure mode: not an unreadable label, a *misattributed* one.
   */
  const isOccluded = (entry: Tracked, camera: PerspectiveCamera): boolean => {
    entry.object.getWorldPosition(anchor)
    toLabel.subVectors(anchor, camera.position)
    const distance = toLabel.length()
    if (distance < 1) return false

    toLabel.divideScalar(distance)
    raycaster.set(camera.position, toLabel)
    raycaster.far = distance - 1.5

    return raycaster.intersectObjects(occluders, false).length > 0
  }

  return {
    render(currentScene, camera) {
      // Refresh a few occlusion verdicts, then reuse every verdict for culling.
      for (let i = 0; i < OCCLUSION_BUDGET && tracked.length > 0; i += 1) {
        cursor = (cursor + 1) % tracked.length
        const entry = tracked[cursor]!
        entry.occluded = isOccluded(entry, camera)
      }

      // Pass one: distance and occlusion, and rank each survivor.
      const candidates: Tracked[] = []
      for (const entry of tracked) {
        entry.object.getWorldPosition(anchor)
        const distance = anchor.distanceTo(camera.position)
        const visible = distance <= entry.fadeAt && !entry.occluded
        // `visible` on the object stops CSS2DRenderer positioning it at all,
        // which is cheaper than leaving it in the DOM and hiding it in CSS.
        entry.object.visible = visible
        if (!visible) continue

        /*
         * Ranked by distance as a fraction of its own reach, not by raw distance.
         * A district label is anchored high and read from far away; an arch label
         * is read from the street. Normalising lets each compete on whether the
         * reader is close to it *for its kind*, so walking up to Middleware Row
         * gives the arches their names back instead of leaving the district label
         * winning from half a mile up.
         */
        entry.rank = distance / entry.fadeAt

        // Projected here rather than read back from the DOM: CSS2DRenderer has not
        // positioned anything yet this frame, so its transforms are last frame's.
        anchor.project(camera)
        entry.x = (anchor.x * 0.5 + 0.5) * width
        entry.y = (-anchor.y * 0.5 + 0.5) * height

        if (entry.width === 0) {
          // Measured once. offsetWidth forces layout, and the text never changes.
          entry.width = entry.element.offsetWidth
          entry.height = entry.element.offsetHeight
        }
        candidates.push(entry)
      }

      /*
       * Pass two: the nearest label wins its space.
       *
       * Seven middleware class names sit within a few metres of each other, so
       * staggering their heights was never going to be enough — they overlapped
       * each other and the buildings behind them, and a smear of overlapping text
       * says less than one name would. Whoever is closest keeps its label and the
       * rest stand down until the reader moves.
       */
      candidates.sort((a, b) => a.rank - b.rank)
      shown = 0
      kept.length = 0
      for (const entry of candidates) {
        const left = entry.x - entry.width / 2 - CROWDING
        const right = entry.x + entry.width / 2 + CROWDING
        const top = entry.y - entry.height / 2 - CROWDING
        const bottom = entry.y + entry.height / 2 + CROWDING

        let clear = true
        for (let i = 0; i < kept.length; i += 4) {
          if (
            left < kept[i + 1]! &&
            right > kept[i]! &&
            top < kept[i + 3]! &&
            bottom > kept[i + 2]!
          ) {
            clear = false
            break
          }
        }

        if (clear) {
          kept.push(left, right, top, bottom)
          shown += 1
        } else {
          entry.object.visible = false
        }
      }

      renderer.render(currentScene, camera)
    },
    resize(nextWidth, nextHeight) {
      width = nextWidth
      height = nextHeight
      renderer.setSize(nextWidth, nextHeight)
    },
    visibleCount: () => shown,
    dispose: () => renderer.domElement.remove(),
  }
}
