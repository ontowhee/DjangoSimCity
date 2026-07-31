import type { PaletteToken } from '../core/theme'
import type { DistrictId, FlowDirection, TraceStage, Vec3 } from '../core/types'
import { MIDDLEWARE } from '../sim'

/**
 * Geography has one owner, and this is it.
 *
 * Every anchor, bound, footprint, and camera position in DjangoSimCity lives
 * here. Nothing else invents a coordinate — see CLAUDE.md, and the guard in
 * `src/architecture.test.ts` that enforces it.
 *
 * The city reads west to east along +X: the Boulevard. Walking it is walking
 * the request pipeline in order. North is -Z, south is +Z. See SPEC.md §2.
 */

/** A position, structurally. Slots are plain data. */
export type Vec3Like = Vec3

export interface DistrictSize {
  readonly width: number
  readonly depth: number
  readonly height: number
}

export interface DistrictLayout {
  readonly id: DistrictId
  readonly name: string
  /** Ground districts stand at y=0; the sky sits above everything. */
  readonly plane: 'ground' | 'sky'
  readonly token: PaletteToken
  /** Centre of the footprint, at its base. */
  readonly anchor: Vec3
  readonly size: DistrictSize
}

export interface Bounds {
  readonly minX: number
  readonly maxX: number
  readonly minY: number
  readonly maxY: number
  readonly minZ: number
  readonly maxZ: number
}

/** Districts are declared as extents, not centres — it is how they are read. */
interface Extent {
  readonly x0: number
  readonly x1: number
  readonly z0: number
  readonly z1: number
  readonly height: number
  /** Base elevation. Only the sky leaves the ground. */
  readonly y?: number
}

function district(
  id: DistrictId,
  name: string,
  token: PaletteToken,
  extent: Extent,
  plane: 'ground' | 'sky' = 'ground',
): DistrictLayout {
  const { x0, x1, z0, z1, height, y = 0 } = extent
  return {
    id,
    name,
    plane,
    token,
    anchor: { x: (x0 + x1) / 2, y, z: (z0 + z1) / 2 },
    size: { width: x1 - x0, depth: z1 - z0, height },
  }
}

export const DISTRICTS: Readonly<Record<DistrictId, DistrictLayout>> = {
  // --- Above the city -----------------------------------------------------
  'client-sky': district(
    'client-sky',
    'Client Sky',
    'flow.request',
    { x0: 0, x1: 140, z0: -30, z1: 30, height: 2, y: 60 },
    'sky',
  ),

  // --- West: startup, before any request arrives --------------------------
  'city-hall': district('city-hall', 'City Hall', 'brand.light', {
    x0: -70,
    x1: -30,
    z0: -20,
    z1: 20,
    height: 24,
  }),

  // --- The Boulevard, west to east ---------------------------------------
  gateway: district('gateway', 'The Gateway', 'flow.request', {
    x0: -8,
    x1: 8,
    z0: -10,
    z1: 10,
    height: 18,
  }),
  'middleware-row': district('middleware-row', 'Middleware Row', 'middleware', {
    x0: 12,
    x1: 84,
    z0: -10,
    z1: 10,
    height: 14,
  }),
  'resolver-junction': district(
    'resolver-junction',
    'Resolver Junction',
    'brand.light',
    { x0: 90, x1: 118, z0: -14, z1: 14, height: 12 },
  ),
  // Deliberately the smallest thing on the Boulevard. Your code is a tiny
  // part of the machine, and the geometry has to say so. SPEC.md §3.5.
  'view-quarter': district('view-quarter', 'View Quarter', 'brand.light', {
    x0: 127,
    x1: 145,
    z0: -9,
    z1: 9,
    height: 10,
  }),

  // --- North of the Boulevard --------------------------------------------
  'auth-precinct': district('auth-precinct', 'Auth & Sessions Precinct', 'auth', {
    x0: 20,
    x1: 70,
    z0: -42,
    z1: -20,
    height: 12,
  }),
  // A whole town grown from one line in urls.py, branching off the resolver.
  'admin-annex': district('admin-annex', 'Admin Annex', 'brand.light', {
    x0: 86,
    x1: 118,
    z0: -46,
    z1: -20,
    height: 16,
  }),
  'template-works': district('template-works', 'Template Works', 'template', {
    x0: 124,
    x1: 168,
    z0: -46,
    z1: -20,
    height: 16,
  }),
  'validation-hall': district('validation-hall', 'Validation Hall', 'error', {
    x0: 124,
    x1: 168,
    z0: -82,
    z1: -56,
    height: 14,
  }),

  // --- South of the Boulevard, down to the water --------------------------
  'signals-tower': district('signals-tower', 'Signals Tower', 'signal', {
    x0: 55,
    x1: 75,
    z0: 22,
    z1: 42,
    height: 46,
  }),
  // The largest plot in the city, and it has to earn that. A query passes
  // through five works west to east, with the relation sidings on a spur to
  // the north. See SPEC.md §3.6.
  'orm-district': district('orm-district', 'ORM District', 'sql', {
    x0: 104,
    x1: 196,
    z0: 20,
    z1: 68,
    height: 22,
  }),
  'migrations-yard': district('migrations-yard', 'Migrations Yard', 'migration', {
    x0: 95,
    x1: 140,
    z0: 76,
    z1: 104,
    height: 8,
  }),
  // The city stops at the waterline. Past this is the database, and PGSimCity.
  'harbor-wall': district('harbor-wall', 'Harbor Wall', 'brand.dark', {
    x0: 40,
    x1: 190,
    z0: 112,
    z1: 120,
    height: 26,
  }),

  // --- Periphery ----------------------------------------------------------
  'static-depot': district('static-depot', 'Static Depot', 'brand.dark', {
    x0: -30,
    x1: 10,
    z0: 30,
    z1: 55,
    height: 10,
  }),
  'command-depot': district('command-depot', 'Command Depot', 'brand.dark', {
    x0: 20,
    x1: 50,
    z0: 60,
    z1: 85,
    height: 10,
  }),
  'cache-warehouse': district('cache-warehouse', 'Cache Warehouse', 'brand.dark', {
    x0: -30,
    x1: 10,
    z0: 65,
    z1: 90,
    height: 10,
  }),
}

/** The ground plate's colour. Districts must not match it, or they vanish. */
export const GROUND_TOKEN: PaletteToken = 'structure'

export function districtList(): readonly DistrictLayout[] {
  return Object.values(DISTRICTS)
}

export function boundsOf(district: DistrictLayout): Bounds {
  const { anchor, size } = district
  return {
    minX: anchor.x - size.width / 2,
    maxX: anchor.x + size.width / 2,
    minY: anchor.y,
    maxY: anchor.y + size.height,
    minZ: anchor.z - size.depth / 2,
    maxZ: anchor.z + size.depth / 2,
  }
}

/** Breathing room between the outermost district and the edge of the world. */
const GROUND_MARGIN = 20

function groundPlate(): { center: Vec3; width: number; depth: number } {
  const bounds = districtList()
    .filter((d) => d.plane === 'ground')
    .map(boundsOf)

  const minX = Math.min(...bounds.map((b) => b.minX)) - GROUND_MARGIN
  const maxX = Math.max(...bounds.map((b) => b.maxX)) + GROUND_MARGIN
  const minZ = Math.min(...bounds.map((b) => b.minZ)) - GROUND_MARGIN
  const maxZ = Math.max(...bounds.map((b) => b.maxZ)) + GROUND_MARGIN

  return {
    center: { x: (minX + maxX) / 2, y: 0, z: (minZ + maxZ) / 2 },
    width: maxX - minX,
    depth: maxZ - minZ,
  }
}

/** Derived from the districts, so the world can never outgrow its ground. */
export const GROUND = groundPlate()

/**
 * Half the diagonal of the ground plate.
 *
 * Exported because the sky dome and the shadow frustum both have to be sized
 * from the city rather than from a literal, and this is the one place that knows
 * how big the city is.
 */
export const CITY_RADIUS = Math.hypot(GROUND.width, GROUND.depth) / 2

/**
 * Inbound and outbound travel in parallel lanes.
 *
 * The request and the response pass through the same arches — that is the
 * point — but drawing them on one line would hide the return journey behind
 * the outbound one. Two lanes keep the reversal visible.
 */
export const LANE_OFFSET = 4

/** How high above the ground the request travels. */
export const MOTE_HEIGHT = 6

export interface Framing {
  readonly position: Vec3
  readonly target: Vec3
}

/** The whole city, from the south and above. */
export const CAMERA_OVERVIEW: Framing = {
  position: {
    x: GROUND.center.x,
    y: CITY_RADIUS * 0.9,
    z: GROUND.center.z + CITY_RADIUS * 1.3,
  },
  target: { x: GROUND.center.x, y: 0, z: GROUND.center.z },
}

/**
 * The Boulevard, close enough to read the arches.
 *
 * This is the opening view, because the request pipeline is the thing the
 * city exists to explain. Derived from the spine's own extent.
 */
export const CAMERA_SPINE: Framing = (() => {
  const west = boundsOf(DISTRICTS.gateway).minX
  const east = boundsOf(DISTRICTS['view-quarter']).maxX
  const span = east - west
  const centre = (west + east) / 2
  // High enough to clear the Signals Tower, which stands south of the
  // Boulevard and would otherwise block the view straight down the street.
  return {
    position: { x: centre, y: span * 1.15, z: DISTRICTS.gateway.anchor.z + span * 0.62 },
    target: { x: centre, y: MOTE_HEIGHT, z: DISTRICTS.gateway.anchor.z },
  }
})()

/** Standing height in walk mode. */
export const EYE_HEIGHT = 5

/**
 * A view of one district, from the south and above.
 *
 * Distance is derived from the district's own size, so a depot and the
 * Harbor Wall are each framed sensibly rather than by one fixed offset.
 */
export function framingFor(district: DistrictLayout): Framing {
  const { width, depth, height } = district.size
  const reach = Math.max(width, depth, height) * 1.5 + 30
  return {
    position: {
      x: district.anchor.x,
      y: district.anchor.y + reach * 0.7,
      z: district.anchor.z + reach,
    },
    target: {
      x: district.anchor.x,
      y: district.anchor.y + height / 2,
      z: district.anchor.z,
    },
  }
}

/**
 * Nothing may stand between the spine camera and the Boulevard.
 *
 * Checked by test: a district that occludes the street makes the pipeline
 * unreadable, which is the one thing this view exists to show.
 */
export function occludesSpineView(district: DistrictLayout): boolean {
  if (district.plane !== 'ground') return false
  const bounds = boundsOf(district)
  const camera = CAMERA_SPINE.position
  const target = CAMERA_SPINE.target
  if (bounds.minZ <= target.z) return false

  // Height of the sight-line as it crosses this district's near edge.
  const t = (camera.z - bounds.maxZ) / (camera.z - target.z)
  const sightHeight = camera.y + t * (target.y - camera.y)
  return bounds.maxY > sightHeight
}

/** How high each arch's label floats, staggered so seven names stay readable. */
export function archLabelHeight(index: number): number {
  return DISTRICTS['middleware-row'].size.height + 3 + index * 3.6
}

/**
 * One arch per entry in MIDDLEWARE, spaced evenly along the Row.
 *
 * Derived from the district bounds and the middleware count, so adding a
 * middleware moves the arches rather than requiring new numbers here.
 */
export const ARCH_SLOTS: readonly Vec3[] = (() => {
  const bounds = boundsOf(DISTRICTS['middleware-row'])
  const spacing = (bounds.maxX - bounds.minX) / MIDDLEWARE.length
  return MIDDLEWARE.map((_, index) => ({
    x: bounds.minX + spacing * (index + 0.5),
    y: 0,
    z: DISTRICTS['middleware-row'].anchor.z,
  }))
})()

/**
 * The three works of the ORM District, west to east in the order a query
 * passes through them: built, compiled, executed.
 */
/**
 * Evenly spaced positions across a district, west to east.
 *
 * Used wherever a district has several works the request passes through in
 * order: the ORM's three, Template Works' three, Validation Hall's three.
 */
export function slotsFor(id: DistrictId, count: number): readonly Vec3[] {
  const bounds = boundsOf(DISTRICTS[id])
  const spacing = (bounds.maxX - bounds.minX) / count
  return Array.from({ length: count }, (_, index) => ({
    x: bounds.minX + spacing * (index + 0.5),
    y: 0,
    z: DISTRICTS[id].anchor.z,
  }))
}

/**
 * A row of works across a district, offset north or south of its centre.
 *
 * `slotsFor` puts everything on one line, which is right for a district the
 * request passes straight through. The ORM is not one of those: a read walks
 * a row of five, and following a relation is a spur off it.
 */
function ormRow(count: number, laneFraction: number): readonly Vec3[] {
  const district = DISTRICTS['orm-district']
  const bounds = boundsOf(district)
  const spacing = (bounds.maxX - bounds.minX) / count
  const z = district.anchor.z + district.size.depth * laneFraction
  return Array.from({ length: count }, (_, index) => ({
    x: bounds.minX + spacing * (index + 0.5),
    y: 0,
    z,
  }))
}

/**
 * How deep one row of works stands, as a fraction of the district.
 *
 * Three rows have to fit: the spur to the north, the read row, and the write
 * row to the south. The plot test fails if a building leaves its district,
 * so this and the lane fractions below are one arithmetic problem.
 */
const ORM_ROW_DEPTH = 0.22

/** The read path: what a SELECT passes through, west to east. */
export const ORM_READ_SLOTS = ormRow(5, -0.02)

/**
 * The relation sidings, north of the read row and between the compiler and
 * the gate — because following a relation on a loaded instance goes back to
 * the gate rather than onward. That loop is what an N+1 is.
 */
export const ORM_SPUR_SLOTS: readonly Vec3[] = [
  {
    x: (ORM_READ_SLOTS[3]!.x + ORM_READ_SLOTS[4]!.x) / 2,
    y: 0,
    z: DISTRICTS['orm-district'].anchor.z + DISTRICTS['orm-district'].size.depth * -0.3,
  },
]

/** The write path: the airlock, the barred gate, and the demolition crew. */
export const ORM_WRITE_SLOTS = ormRow(3, 0.26)

/**
 * Addressed by index from `TraceStage.slot`, so the order here is the
 * contract: 0–4 are the read row, 5 is the spur, 6–8 are the write row.
 */
export const ORM_SLOTS: readonly Vec3[] = [
  ...ORM_READ_SLOTS,
  ...ORM_SPUR_SLOTS,
  ...ORM_WRITE_SLOTS,
]

export const TEMPLATE_SLOTS = slotsFor('template-works', 3)
export const VALIDATION_SLOTS = slotsFor('validation-hall', 3)

export const ORM_WORKS = [
  'manager-gatehouse',
  'queryset-yard',
  'query-assembly',
  'compiler-works',
  'connection-gate',
  'relation-sidings',
  'atomic-airlock',
  'barred-gate',
  'collector-yard',
] as const


/**
 * How tall each work stands, as a fraction of the district.
 *
 * The row climbs west to east. That is the assertion: everything up to and
 * including building the Query is free, and the district only gets heavy
 * where SQL is produced and sent. The sidings sit low, because following a
 * relation is a detour rather than a step along the row.
 */
const ORM_HEIGHTS: Readonly<Record<(typeof ORM_WORKS)[number], number>> = {
  'manager-gatehouse': 0.4,
  'queryset-yard': 0.55,
  'query-assembly': 0.7,
  'compiler-works': 0.88,
  'connection-gate': 1,
  'relation-sidings': 0.45,
  'atomic-airlock': 0.8,
  'barred-gate': 0.6,
  'collector-yard': 0.5,
}

export function ormWorkHeight(name: (typeof ORM_WORKS)[number]): number {
  return DISTRICTS['orm-district'].size.height * ORM_HEIGHTS[name]
}

/**
 * Where a work's name floats: just clear of its own roof.
 *
 * The sidings are the exception. They sit on the spur, behind the row, and
 * from most angles their label lands on top of the compiler's — the same
 * smear the arches had before their labels were staggered. Lifting the spur
 * clear of every roof in the row separates them at any angle.
 */
export function ormLabelHeight(name: (typeof ORM_WORKS)[number]): number {
  if (name === 'relation-sidings') {
    return DISTRICTS['orm-district'].size.height + 12
  }
  return ormWorkHeight(name) + 3
}

/** How wide and deep a work in the ORM District stands. */
export const ORM_FOOTPRINT = {
  width:
    ((boundsOf(DISTRICTS['orm-district']).maxX - boundsOf(DISTRICTS['orm-district']).minX) / 5) *
    0.66,
  depth: DISTRICTS['orm-district'].size.depth * ORM_ROW_DEPTH,
}
export const TEMPLATE_WORKS = ['template-lexer', 'template-parser', 'template-render'] as const
export const VALIDATION_STATIONS = ['clean-fields', 'clean-form', 'post-clean'] as const

/** Districts whose slots the trace addresses by index. */
const SLOTTED: Partial<Record<DistrictId, readonly Vec3[]>> = {}

export const ARCH_SPACING =
  (boundsOf(DISTRICTS['middleware-row']).maxX -
    boundsOf(DISTRICTS['middleware-row']).minX) /
  MIDDLEWARE.length

function lane(direction: FlowDirection, spread = 1): number {
  return direction === 'inbound' ? -LANE_OFFSET * spread : LANE_OFFSET * spread
}

Object.assign(SLOTTED, {
  'middleware-row': ARCH_SLOTS,
  'orm-district': ORM_SLOTS,
  'template-works': TEMPLATE_SLOTS,
  'validation-hall': VALIDATION_SLOTS,
})

export type RouteId = 'boulevard' | 'orm-spur' | 'template-spur' | 'harbor-spur'

/**
 * The paths a request actually travels, as ground-level polylines.
 *
 * Geography, so they live here. Each is a real code path rather than a
 * decorative street: the Boulevard is the middleware chain and the resolver, the
 * ORM spur is the moment a view touches the database, the template spur is
 * rendering, and the harbor spur is the only route that leaves the city.
 *
 * Derived from the districts they connect, so moving a district moves its road.
 * A road that had to be repositioned by hand after a layout change would be the
 * exact incoherence `layout.ts` exists to prevent.
 */
export const ROUTES: Readonly<Record<RouteId, readonly Vec3[]>> = (() => {
  const at = (id: DistrictId): DistrictLayout => DISTRICTS[id]
  const gateway = at('gateway')
  const view = at('view-quarter')
  const orm = at('orm-district')
  const template = at('template-works')
  const harbor = at('harbor-wall')

  const west = boundsOf(gateway).minX - ARCH_SPACING / 2
  const east = boundsOf(view).maxX + 4

  return {
    boulevard: [
      { x: west, y: 0, z: gateway.anchor.z },
      { x: east, y: 0, z: gateway.anchor.z },
    ],
    // Turns south out of View Quarter: the view is where a query starts.
    'orm-spur': [
      { x: view.anchor.x, y: 0, z: view.anchor.z },
      { x: view.anchor.x, y: 0, z: orm.anchor.z },
      { x: orm.anchor.x, y: 0, z: orm.anchor.z },
    ],
    // And north, to render. Both leave from the same place, which is the point.
    'template-spur': [
      { x: view.anchor.x, y: 0, z: view.anchor.z },
      { x: view.anchor.x, y: 0, z: template.anchor.z },
      { x: template.anchor.x, y: 0, z: template.anchor.z },
    ],
    // The only road out. Everything past the Harbor Wall is out of scope.
    'harbor-spur': [
      { x: orm.anchor.x, y: 0, z: orm.anchor.z },
      { x: orm.anchor.x, y: 0, z: boundsOf(harbor).minZ },
    ],
  }
})()

/** Where in the city a trace stage happens. Geography answers this, not sim. */
export function stageAnchor(stage: TraceStage): Vec3 {
  const district = DISTRICTS[stage.district]
  const slots = SLOTTED[stage.district]
  const base =
    stage.slot !== undefined && slots ? (slots[stage.slot] ?? district.anchor) : district.anchor

  // Side-doors sit off the main flow, because in Django they are off it.
  const spread = stage.kind === 'hook' ? 1.9 : 1

  return {
    x: base.x,
    y: MOTE_HEIGHT,
    z: base.z + lane(stage.direction, spread),
  }
}

export const SUN: { position: Vec3; shadowExtent: number; shadowFar: number } = {
  position: {
    x: GROUND.center.x + CITY_RADIUS * 0.6,
    y: CITY_RADIUS * 1.1,
    z: GROUND.center.z - CITY_RADIUS * 0.5,
  },
  // A directional light's shadow camera defaults to a ±5 unit frustum, which
  // is invisible against a city this size. Cover the whole plate.
  shadowExtent: CITY_RADIUS,
  shadowFar: CITY_RADIUS * 3,
}
