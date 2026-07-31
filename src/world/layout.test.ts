import { describe, expect, it } from 'vitest'
import { THEMES } from '../core/theme'
import { ORM_SLOT, type DistrictId } from '../core/types'
import { MIDDLEWARE, traceRequest } from '../sim'
import {
  ARCH_SLOTS,
  CAMERA_OVERVIEW,
  CAMERA_SPINE,
  DISTRICTS,
  GROUND,
  GROUND_TOKEN,
  ORM_FOOTPRINT,
  ORM_READ_SLOTS,
  ORM_SLOTS,
  ORM_SPUR_SLOTS,
  ORM_WORKS,
  ormLabelHeight,
  ormWorkHeight,
  boundsOf,
  districtList,
  stageAnchor,
  archLabelHeight,
  occludesSpineView,
} from './layout'

const ALL_DISTRICT_IDS: readonly DistrictId[] = [
  'client-sky',
  'city-hall',
  'gateway',
  'middleware-row',
  'resolver-junction',
  'view-quarter',
  'template-works',
  'validation-hall',
  'auth-precinct',
  'admin-annex',
  'signals-tower',
  'orm-district',
  'migrations-yard',
  'harbor-wall',
  'static-depot',
  'cache-warehouse',
  'command-depot',
]

const ground = districtList().filter((district) => district.plane === 'ground')

describe('DISTRICTS', () => {
  it('places every district named in the SimState contract', () => {
    expect(districtList().map((district) => district.id).sort()).toEqual(
      [...ALL_DISTRICT_IDS].sort(),
    )
  })

  it('gives every district a positive footprint', () => {
    for (const district of districtList()) {
      expect(district.size.width, district.id).toBeGreaterThan(0)
      expect(district.size.depth, district.id).toBeGreaterThan(0)
      expect(district.size.height, district.id).toBeGreaterThan(0)
    }
  })

  it('stands every ground district on the ground', () => {
    for (const district of ground) {
      expect(boundsOf(district).minY, district.id).toBeCloseTo(0)
    }
  })

  it('keeps the sky above every building', () => {
    const sky = boundsOf(DISTRICTS['client-sky'])
    const tallest = Math.max(...ground.map((d) => boundsOf(d).maxY))
    expect(sky.minY).toBeGreaterThan(tallest)
  })
})

describe('city geography', () => {
  it('never overlaps two ground districts', () => {
    // Overlapping bounds mean two things claim one place, which reads as a
    // rendering bug and is really a layout bug.
    for (let i = 0; i < ground.length; i += 1) {
      for (let j = i + 1; j < ground.length; j += 1) {
        const a = boundsOf(ground[i]!)
        const b = boundsOf(ground[j]!)
        const overlaps =
          a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ
        expect(overlaps, `${ground[i]!.id} overlaps ${ground[j]!.id}`).toBe(false)
      }
    }
  })

  it('fits the whole city on the ground plane', () => {
    const halfWidth = GROUND.width / 2
    const halfDepth = GROUND.depth / 2
    for (const district of ground) {
      const bounds = boundsOf(district)
      expect(bounds.minX, district.id).toBeGreaterThanOrEqual(GROUND.center.x - halfWidth)
      expect(bounds.maxX, district.id).toBeLessThanOrEqual(GROUND.center.x + halfWidth)
      expect(bounds.minZ, district.id).toBeGreaterThanOrEqual(GROUND.center.z - halfDepth)
      expect(bounds.maxZ, district.id).toBeLessThanOrEqual(GROUND.center.z + halfDepth)
    }
  })
})

describe('the Boulevard', () => {
  it('orders the request pipeline west to east', () => {
    // Reading the city along +X must read the pipeline in order. This is the
    // spatial claim the whole project rests on. See SPEC.md §2.
    const spine: readonly DistrictId[] = [
      'gateway',
      'middleware-row',
      'resolver-junction',
      'view-quarter',
    ]
    const centres = spine.map((id) => DISTRICTS[id].anchor.x)
    const sorted = [...centres].sort((a, b) => a - b)
    expect(centres).toEqual(sorted)
  })

  it('puts City Hall west of the Gateway, where boot happens', () => {
    // The city assembles itself before any request arrives.
    expect(boundsOf(DISTRICTS['city-hall']).maxX).toBeLessThan(
      boundsOf(DISTRICTS.gateway).minX,
    )
  })

  it('ends the city at the Harbor Wall, south of the ORM', () => {
    // The database is beyond the waterline and out of scope by design.
    expect(boundsOf(DISTRICTS['harbor-wall']).minZ).toBeGreaterThan(
      boundsOf(DISTRICTS['orm-district']).maxZ,
    )
  })

  it('dwarfs View Quarter with the machinery around it', () => {
    // "Your code is a tiny part of the machine" is a claim SPEC.md §3.5 makes
    // with geometry. If someone quietly grows View Quarter, this fails.
    const volume = (id: DistrictId): number => {
      const { width, depth, height } = DISTRICTS[id].size
      return width * depth * height
    }
    for (const id of ['middleware-row', 'orm-district', 'template-works'] as const) {
      expect(volume('view-quarter'), id).toBeLessThan(volume(id))
    }
  })
})

describe('legibility', () => {
  it('never paints a district the same colour as the ground', () => {
    // A building the colour of the ground it stands on is invisible — it
    // reads as a hole, and only its shadow gives it away.
    for (const mode of ['night', 'day'] as const) {
      const colors = THEMES[mode].colors
      // Guard the guard: an undefined ground colour would make every
      // comparison below pass while asserting nothing.
      expect(colors[GROUND_TOKEN], `${mode} ground colour`).toBeTypeOf('number')

      for (const district of districtList()) {
        expect(colors[district.token], `${mode}/${district.id}`).not.toBe(
          colors[GROUND_TOKEN],
        )
      }
    }
  })
})

describe('the arches', () => {
  it('builds one arch per middleware', () => {
    expect(ARCH_SLOTS).toHaveLength(MIDDLEWARE.length)
  })

  it('keeps every arch inside Middleware Row', () => {
    const row = boundsOf(DISTRICTS['middleware-row'])
    for (const [index, slot] of ARCH_SLOTS.entries()) {
      expect(slot.x, `arch ${index}`).toBeGreaterThan(row.minX)
      expect(slot.x, `arch ${index}`).toBeLessThan(row.maxX)
    }
  })

  it('orders the arches along the Boulevard in MIDDLEWARE order', () => {
    // Arch 1 is the first entry in MIDDLEWARE and stands furthest west. If
    // this ever stops holding, the city is lying about the request pipeline.
    const xs = ARCH_SLOTS.map((slot) => slot.x)
    expect(xs).toEqual([...xs].sort((a, b) => a - b))
    expect(new Set(xs).size).toBe(xs.length)
  })
})

describe('stageAnchor', () => {
  const trace = traceRequest('GET', '/p/aeron-chair/')
  const stageBySymbol = (symbol: string, direction: 'inbound' | 'outbound') =>
    trace.stages.find(
      (stage) => stage.symbol === symbol && stage.direction === direction,
    )!

  it('sends the response back down a different lane', () => {
    // Same arch, opposite lanes: the return journey must stay visible.
    const going = stageAnchor(stageBySymbol('SessionMiddleware', 'inbound'))
    const coming = stageAnchor(stageBySymbol('SessionMiddleware', 'outbound'))

    expect(going.x).toBeCloseTo(coming.x)
    expect(Math.sign(going.z - DISTRICTS['middleware-row'].anchor.z)).not.toBe(
      Math.sign(coming.z - DISTRICTS['middleware-row'].anchor.z),
    )
  })

  it('puts a middleware at its own arch', () => {
    const stage = stageBySymbol('CsrfViewMiddleware', 'inbound')
    expect(stageAnchor(stage).x).toBeCloseTo(ARCH_SLOTS[stage.slot!]!.x)
  })

  it('sets the side-doors off the main flow', () => {
    const hook = trace.stages.find((stage) => stage.kind === 'hook')!
    const traversal = stageBySymbol('CsrfViewMiddleware', 'inbound')
    const centre = DISTRICTS['middleware-row'].anchor.z

    // Same arch, further from the centre line: process_view is not part of
    // the main flow, and the geometry says so.
    expect(stageAnchor(hook).x).toBeCloseTo(stageAnchor(traversal).x)
    expect(Math.abs(stageAnchor(hook).z - centre)).toBeGreaterThan(
      Math.abs(stageAnchor(traversal).z - centre),
    )
  })

  it('sends process_view back to its own arch after the resolver', () => {
    // Not a wart in the model — this is what Django does. _view_middleware
    // runs once the URL has matched, so control returns west to whichever
    // arch implements the hook, then goes on to the view.
    const symbols = trace.stages.map((stage) => stage.symbol)
    const xs = trace.stages.map((stage) => stageAnchor(stage).x)
    const resolver = symbols.indexOf('URLResolver.resolve')
    const hook = symbols.indexOf('CsrfViewMiddleware.process_view')
    const view = symbols.indexOf('product_detail')

    expect(xs[hook]!).toBeLessThan(xs[resolver]!)
    expect(xs[hook]!).toBeLessThan(xs[view]!)
  })

  it('walks the main flow from west to east and back', () => {
    // The mote goes out and returns rather than wandering, along the
    // Boulevard itself. Side-doors and the ORM detour are excluded: both are
    // off the main flow, which is exactly why they are drawn off it.
    const SPINE = ['gateway', 'middleware-row', 'resolver-junction', 'view-quarter']
    const xs = trace.stages
      .filter((stage) => stage.kind !== 'hook' && SPINE.includes(stage.district))
      .map((stage) => stageAnchor(stage).x)
    const peak = xs.indexOf(Math.max(...xs))
    expect(xs.slice(0, peak + 1)).toEqual(
      [...xs.slice(0, peak + 1)].sort((a, b) => a - b),
    )
    expect(xs.slice(peak)).toEqual([...xs.slice(peak)].sort((a, b) => b - a))
  })
})

describe('camera framings', () => {
  it('frames the whole city from the overview', () => {
    expect(CAMERA_OVERVIEW.position.y).toBeGreaterThan(0)
    const dx = CAMERA_OVERVIEW.position.x - CAMERA_OVERVIEW.target.x
    const dz = CAMERA_OVERVIEW.position.z - CAMERA_OVERVIEW.target.z
    const distance = Math.hypot(dx, CAMERA_OVERVIEW.position.y - CAMERA_OVERVIEW.target.y, dz)
    expect(distance).toBeGreaterThan(GROUND.width / 2)
  })

  it('comes in close enough on the spine to read the arches', () => {
    // The opening view must show the Boulevard, not the whole city.
    const dx = CAMERA_SPINE.position.x - CAMERA_SPINE.target.x
    const dz = CAMERA_SPINE.position.z - CAMERA_SPINE.target.z
    const spine = Math.hypot(dx, CAMERA_SPINE.position.y - CAMERA_SPINE.target.y, dz)
    const overview = Math.hypot(
      CAMERA_OVERVIEW.position.x - CAMERA_OVERVIEW.target.x,
      CAMERA_OVERVIEW.position.y - CAMERA_OVERVIEW.target.y,
      CAMERA_OVERVIEW.position.z - CAMERA_OVERVIEW.target.z,
    )
    expect(spine).toBeLessThan(overview)
    expect(CAMERA_SPINE.target.x).toBeGreaterThan(boundsOf(DISTRICTS.gateway).minX)
    expect(CAMERA_SPINE.target.x).toBeLessThan(boundsOf(DISTRICTS['view-quarter']).maxX)
  })

  it('lets nothing stand between the camera and the Boulevard', () => {
    // The Signals Tower is 46 units tall and sits south of the street. If the
    // opening view drops low enough for it to block the arches, the one thing
    // this view exists to show is hidden.
    const blockers = districtList()
      .filter(occludesSpineView)
      .map((district) => district.id)
    expect(blockers).toEqual([])
  })

  it('separates every arch label so seven names stay readable', () => {
    const heights = MIDDLEWARE.map((_, index) => archLabelHeight(index))
    expect(new Set(heights).size).toBe(heights.length)
    expect(heights).toEqual([...heights].sort((a, b) => a - b))
  })
})

describe('the ORM District', () => {
  const bounds = boundsOf(DISTRICTS['orm-district'])

  it('addresses each work by the slot the trace uses for it', () => {
    // TraceStage.slot is an index into ORM_SLOTS, and the meaning of an index
    // is not obvious at the call site. Naming them is what stops a stage from
    // quietly moving house when a work is inserted into the row.
    expect(ORM_WORKS[ORM_SLOT.manager]).toBe('manager-gatehouse')
    expect(ORM_WORKS[ORM_SLOT.yard]).toBe('queryset-yard')
    expect(ORM_WORKS[ORM_SLOT.assembly]).toBe('query-assembly')
    expect(ORM_WORKS[ORM_SLOT.compiler]).toBe('compiler-works')
    expect(ORM_WORKS[ORM_SLOT.gate]).toBe('connection-gate')
    expect(ORM_WORKS[ORM_SLOT.sidings]).toBe('relation-sidings')
    expect(ORM_SLOTS).toHaveLength(ORM_WORKS.length)
  })

  it('runs the read path west to east, in the order a query moves', () => {
    // Walking the row is walking the query: manager, then queryset, then the
    // Query tree, then SQL, then the water. Geometry is the claim.
    const xs = ORM_READ_SLOTS.map((slot) => slot.x)
    expect(xs).toEqual([...xs].sort((a, b) => a - b))
  })

  it('puts the sidings on a spur north of the row, not in it', () => {
    // Following a relation is a detour off the read path. If the sidings sat
    // in the row, the loop back to the gate would read as a step forward.
    const spur = ORM_SPUR_SLOTS[0]!
    expect(spur.z).toBeLessThan(ORM_READ_SLOTS[0]!.z)
    expect(spur.x).toBeGreaterThan(ORM_READ_SLOTS[ORM_SLOT.compiler]!.x)
    expect(spur.x).toBeLessThan(ORM_READ_SLOTS[ORM_SLOT.gate]!.x)
  })

  it('keeps every work inside the district, rows and spur alike', () => {
    for (const slot of ORM_SLOTS) {
      expect(slot.x - ORM_FOOTPRINT.width / 2).toBeGreaterThanOrEqual(bounds.minX)
      expect(slot.x + ORM_FOOTPRINT.width / 2).toBeLessThanOrEqual(bounds.maxX)
      expect(slot.z - ORM_FOOTPRINT.depth / 2).toBeGreaterThanOrEqual(bounds.minZ)
      expect(slot.z + ORM_FOOTPRINT.depth / 2).toBeLessThanOrEqual(bounds.maxZ)
    }
  })

  it('leaves the spur clear of the row it serves', () => {
    // Two rows that touch are one row, and the spur stops meaning anything.
    const spurEdge = ORM_SPUR_SLOTS[0]!.z + ORM_FOOTPRINT.depth / 2
    const rowEdge = ORM_READ_SLOTS[0]!.z - ORM_FOOTPRINT.depth / 2
    expect(rowEdge).toBeGreaterThan(spurEdge)
  })

  it('still leaves room to the south for the write row', () => {
    // Phase 7 puts the atomic airlock, the barred gate and the collector yard
    // below the read row. If that band is gone, this test says so early.
    const free = bounds.maxZ - (ORM_READ_SLOTS[0]!.z + ORM_FOOTPRINT.depth / 2)
    expect(free).toBeGreaterThanOrEqual(ORM_FOOTPRINT.depth)
  })

  it('lifts the spur label clear of every roof in the row', () => {
    // Seven arch labels once collapsed into a smear, and this is the same
    // shape of bug: the sidings stand behind the row, so their name lands on
    // the compiler's unless it is lifted above everything in front of it.
    const spur = ormLabelHeight('relation-sidings')
    for (const name of ORM_WORKS) {
      if (name === 'relation-sidings') continue
      expect(spur).toBeGreaterThan(ormLabelHeight(name))
    }
  })

  it('climbs west to east, so the district reads cold to hot', () => {
    // Height is an assertion: nothing is heavy until SQL is produced.
    const heights = ORM_WORKS.slice(0, 5).map((name) => ormWorkHeight(name))
    expect(heights).toEqual([...heights].sort((a, b) => a - b))
    expect(ormWorkHeight('relation-sidings')).toBeLessThan(ormWorkHeight('connection-gate'))
  })
})
