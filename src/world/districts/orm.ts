/**
 * @local-space — offsets are relative to the district's own group.
 *
 * ORM District: the nine works, in the order a query passes through them.
 *
 * The west half is `lazy` and the east half is `sql`, and the boundary between
 * them is the assertion: everything up to and including building the `Query` is
 * free, and nothing leaves the city until the Compiler Works has something to
 * send. Heights climb the same way, so the district reads as a ramp from cold to
 * hot. Relation Sidings sits on the spur, lower than the row it serves, because
 * following a relation on a loaded instance is a detour back to the gate rather
 * than a step along the row — and that loop is what an N+1 is. See SPEC.md §3.6.
 */
import { Color, Group, type Mesh, type MeshStandardMaterial, type Object3D } from 'three'
import { DEFAULT_THEME, THEMES, type PaletteToken, type ThemeMode } from '../../core/theme'
import { ORM_SLOT, type OrmAlias } from '../../core/types'
import { nestedAtomicFrames, traceRequest } from '../../sim'
import { ORM_FOOTPRINT, ORM_SLOTS, ORM_WORKS, ormWorkHeight, type DistrictLayout } from '../layout'
import { asDetail, materialOf } from '../parts'
import { joinGraph } from '../shapes/graph'
import { nestedStack } from '../shapes/stack'
import { palletsFor, rowLayout } from '../shapes/rows'
import {
  envelope,
  localTo,
  onDeck,
  plot,
  type DistrictAnimator,
  type DistrictModule,
} from './shared'

const TOKENS: Readonly<Record<(typeof ORM_WORKS)[number], PaletteToken>> = {
  'manager-gatehouse': 'lazy',
  'queryset-yard': 'lazy',
  'query-assembly': 'lazy',
  'compiler-works': 'sql',
  'connection-gate': 'sql',
  'relation-sidings': 'sql',
  // The write row. The airlock carries SQL like the rest of the write path; a
  // barred gate is something refusing to let you through, which is what the
  // error token means; and the collector yard is construction work, the same
  // token the Migrations Yard uses for the same reason.
  'atomic-airlock': 'sql',
  'barred-gate': 'error',
  'collector-yard': 'migration',
}

/** One building, and the two colours it moves between. */
interface Work {
  readonly material: MeshStandardMaterial
  readonly cold: PaletteToken
  readonly warm: PaletteToken
}

/** Reused for every lerp, every frame. The frame loop allocates nothing. */
const scratch = new Color()

function paint(work: Work, mode: ThemeMode, hot: boolean, lit: number): void {
  const token = hot ? work.warm : work.cold
  scratch.setHex(THEMES[mode].colors[token])
  work.material.color.copy(scratch)
  work.material.emissive.copy(scratch)
  /*
   * Deliberately below the bloom threshold. This is *attention* — the request is
   * standing here — not *meaning*, and CLAUDE.md reserves glow that crosses the
   * threshold for the second. Someone reading this later should not "fix" it up
   * to 1.0 and turn every visited building into a lamp.
   */
  work.material.emissiveIntensity = lit
}

const ACTIVE = 0.55
const IDLE = 0

/**
 * `Query.alias_map`, standing south of the row that produces it.
 *
 * The richest alias_map the city's own traces contain, which is
 * `GET /c/seating/` — `Product.objects.filter(category__slug='seating')`. That
 * lookup spans a relation, so `setup_joins()` walks to `store_category` and the
 * condition lands on *that* table rather than on `store_product`. Taken from a
 * real trace rather than hand-built, so the graph cannot describe a query the
 * city does not run.
 *
 * A plinth per alias, a bridge per join. INNER is a solid bridge and LEFT OUTER
 * is a hollow one, because that distinction is the whole difference between
 * dropping unmatched rows and keeping them with nulls — and it belongs to the
 * *join*, so it is carried by the bridge and never by the table.
 */
function richestAliases(): readonly OrmAlias[] {
  let best: readonly OrmAlias[] = []
  for (const path of ['/c/seating/', '/p/aeron-chair/']) {
    for (const stage of traceRequest('GET', path).stages) {
      const aliases = stage.orm?.aliases
      if (aliases && aliases.length > best.length) best = aliases
    }
  }
  return best
}

const PLINTH = 5
const SPACING = 9
const BRIDGE_HEIGHT = 0.6

function buildJoinGraph(theme: ThemeMode, district: DistrictLayout): Group {
  const group = new Group()
  const graph = joinGraph(richestAliases())
  if (graph.nodes.length === 0) return group

  // South of the write row, on the district's own spare edge.
  const originZ = district.size.depth * 0.38
  const originX = -district.size.width * 0.3

  const at = (node: (typeof graph.nodes)[number]) => ({
    x: originX + node.x * SPACING,
    z: originZ + node.z * SPACING,
  })
  const positions = new Map(graph.nodes.map((node) => [node.alias, at(node)]))

  for (const node of graph.nodes) {
    const spot = positions.get(node.alias)!
    /*
     * A duplicate alias — Django's T2, T3 — gets its own plinth, deliberately the
     * same size as the original. Drawing it smaller would suggest it is a lesser
     * copy; it is a second, equal reference to the same table, and the query
     * touches that table twice.
     */
    group.add(
      onDeck(theme, spot.x, spot.z, PLINTH, 1.4, PLINTH, node.depth === 0 ? 'sql' : 'lazy'),
    )
  }

  for (const edge of graph.edges) {
    const from = positions.get(edge.from)
    const to = positions.get(edge.to)
    if (!from || !to) continue

    const dx = to.x - from.x
    const dz = to.z - from.z
    const span = Math.hypot(dx, dz)
    if (span === 0) continue

    // A LEFT OUTER bridge is hollow: two rails with a gap, so unmatched rows can
    // be read as passing through it. INNER is one solid deck.
    const rails = edge.join === 'LOUTER' ? [-1, 1] : [0]
    for (const offset of rails) {
      const rail = onDeck(
        theme,
        (from.x + to.x) / 2 - (dz / span) * offset * 0.9,
        (from.z + to.z) / 2 + (dx / span) * offset * 0.9,
        span,
        BRIDGE_HEIGHT,
        edge.join === 'LOUTER' ? 0.5 : 1.6,
        'sql',
      )
      rail.rotation.y = -Math.atan2(dz, dx)
      group.add(asDetail(rail))
    }
  }

  return group
}

/**
 * `transaction.atomic`, as chambers inside chambers.
 *
 * SPEC §3.6 has promised this since M11 and nothing built it: the Atomic Airlock
 * was one box, so a nested `atomic()` looked exactly like a flat one. The nesting
 * is the lesson. Django's outermost block is a real `BEGIN`/`COMMIT` and every
 * block inside it is a `SAVEPOINT` / `RELEASE SAVEPOINT`, which means an inner
 * block cannot commit and rolling back to a savepoint leaves the transaction open.
 *
 * Containment rather than a row or a staircase, for that exact reason — a
 * savepoint is a marker *inside* a transaction, not a step after it.
 *
 * Three levels because that is enough to show the rule and that it continues:
 * one `BEGIN`, then `"s1_x1"`, then `"s1_x2"`. The statements and the savepoint
 * names come from running the real `atomic`, not from a list written here.
 */
const ATOMIC_LEVELS = 3

function buildAtomicChambers(theme: ThemeMode, district: DistrictLayout): Group {
  const group = new Group()

  const frames = nestedAtomicFrames(ATOMIC_LEVELS)
  if (frames.length === 0) return group

  const { x, z } = localTo(district, ORM_SLOTS[ORM_SLOT.airlock]!)
  const outerHalf = ORM_FOOTPRINT.width * 0.42
  const layout = nestedStack(frames.length, outerHalf, envelope(district) * 0.34)

  layout.frames.forEach((frame, index) => {
    const atomic = frames[index]!
    /*
     * The outermost chamber carries `sql` like the rest of the write path. Inner
     * chambers are `lazy`, because a savepoint is provisional — its work is not
     * committed and may yet be rolled away, which is what that token means
     * everywhere else in the city.
     */
    const token = atomic.savepoint === null ? 'sql' : 'lazy'

    /*
     * Four walls, not a box. A solid outer chamber encloses its children
     * completely and you see one block — which is exactly the reading the shape
     * exists to prevent. Open-topped enclosures let the nesting be looked into,
     * the same reason `deck()` draws rails instead of a slab.
     */
    const thickness = Math.max(frame.half * 0.16, 0.35)
    const span = frame.half * 2
    for (const side of [-1, 1]) {
      for (const axis of ['x', 'z'] as const) {
        const wall = onDeck(
          theme,
          x + (axis === 'x' ? side * (frame.half - thickness / 2) : 0),
          z + (axis === 'z' ? side * (frame.half - thickness / 2) : 0),
          axis === 'x' ? thickness : span,
          frame.height,
          axis === 'x' ? span : thickness,
          token,
          // The outermost chamber carries the work's name, so picking resolves to
          // transaction.atomic and the animator still finds it.
          frame.depth === 0 && side === -1 && axis === 'x' ? 'atomic-airlock' : undefined,
        )
        wall.position.y += frame.floor
        group.add(wall)
      }
    }
  })

  return group
}

/**
 * `_result_cache`, as pallets standing in the QuerySet Yard.
 *
 * SPEC §3.6.1 calls this the best animation in the project, and until now the yard
 * only changed *colour* when `_fetch_all` ran. Colour says "something happened";
 * pallets say what. Chain `filter().exclude().order_by()` and the yard stays empty
 * because a `QuerySet` holds nothing; evaluate it and the rows arrive; iterate
 * again and nothing moves, because the cache is already full.
 *
 * Built to capacity and revealed by the animator. Allocating a pallet per row on
 * evaluation would allocate in the frame loop, and the fill order is fixed so a
 * pallet never shifts as its neighbours appear — an arrival, not a reshuffle.
 */
const CACHE_ACROSS = 4
const CACHE_DEEP = 3
const PALLET_HEIGHT = 0.5

/** Marks the pallets so the animator can find them without naming them. */
const CACHE_SLOT = 'result-cache'

function buildResultCache(theme: ThemeMode, district: DistrictLayout): Group {
  const group = new Group()

  const capacity = CACHE_ACROSS * CACHE_DEEP
  const layout = rowLayout(capacity, CACHE_ACROSS, CACHE_DEEP)
  const { x, z } = localTo(district, ORM_SLOTS[ORM_SLOT.yard]!)

  const pitchX = (ORM_FOOTPRINT.width * 0.8) / CACHE_ACROSS
  const pitchZ = (ORM_FOOTPRINT.depth * 0.5) / CACHE_DEEP
  // North of the yard, on the district's own deck: the cache is what the yard
  // holds, and standing the rows beside it keeps both readable at once.
  const originZ = z - ORM_FOOTPRINT.depth * 0.75

  for (const slot of layout.slots) {
    const pallet = onDeck(
      theme,
      x + (slot.x - (CACHE_ACROSS - 1) / 2) * pitchX,
      originZ + (slot.z - (CACHE_DEEP - 1) / 2) * pitchZ,
      pitchX * 0.62,
      PALLET_HEIGHT,
      pitchZ * 0.62,
      // A fetched row is real data that cost a query, so it reads as `sql` — not
      // `lazy`, which is what the yard itself is until the cache fills.
      'sql',
    )
    pallet.userData.slot = `${CACHE_SLOT}:${slot.index}`
    pallet.visible = false
    group.add(pallet)
  }

  return group
}

export const ormDistrict: DistrictModule = {
  build(theme) {
    const { group, district } = plot('orm-district', theme)

    /*
     * The deck takes a slice off the bottom of the plot, so the works are scaled
     * into what is left. The *ratios* between them are what the district asserts
     * — the ramp from cold to hot — and those survive the scaling; absolute
     * heights were never the claim.
     */
    const headroom = envelope(district) / district.size.height

    ORM_WORKS.forEach((name, index) => {
      // The airlock is not a box. buildAtomicChambers supplies its geometry,
      // because `atomic` nesting *is* its shape — a solid block here would both
      // hide the chambers and quietly say a nested transaction is one room.
      if (name === 'atomic-airlock') return
      const token = TOKENS[name]
      const height = ormWorkHeight(name) * headroom
      const { x, z } = localTo(district, ORM_SLOTS[index]!)
      group.add(
        onDeck(theme, x, z, ORM_FOOTPRINT.width, height, ORM_FOOTPRINT.depth, token, name),
      )
    })

    group.add(buildJoinGraph(theme, district))
    group.add(buildAtomicChambers(theme, district))
    group.add(buildResultCache(theme, district))
    return group
  },

  animate(scene) {
    const district = scene.getObjectByName('orm-district')
    if (!district) return null

    let mode: ThemeMode = DEFAULT_THEME

    /* The result-cache pallets, in fill order. */
    const pallets: Object3D[] = []
    district.traverse((object) => {
      const slot = object.userData.slot
      if (typeof slot === 'string' && slot.startsWith(`${CACHE_SLOT}:`)) {
        pallets[Number(slot.slice(CACHE_SLOT.length + 1))] = object
      }
    })
    let filled = -1

    const works = new Map<string, Work>()
    for (const name of ORM_WORKS) {
      const mesh = district.getObjectByName(name) as Mesh | undefined
      if (!mesh) continue
      works.set(name, {
        material: materialOf(mesh),
        cold: (mesh.userData.token as PaletteToken) ?? 'lazy',
        // The yard is the only work that changes what it *is*. Everything else
        // simply lights up while the request is standing in it.
        warm: name === 'queryset-yard' ? 'sql' : (mesh.userData.token as PaletteToken),
      })
    }

    return {
      setTheme(next) {
        mode = next
      },

      update(player) {
        const state = player.state()
        const { stages } = state
        const index = state.activeIndex

        // Has this request reached the gate yet? Everything before it is free,
        // and that is the claim the colour is making.
        let fetched = false
        for (let i = 0; i <= index && i < stages.length; i += 1) {
          if (stages[i]!.symbol === 'QuerySet._fetch_all') fetched = true
        }

        const current = index >= 0 ? stages[index] : undefined
        const standingIn =
          current && current.district === 'orm-district' && current.slot !== undefined
            ? ORM_WORKS[current.slot]
            : undefined

        for (const [name, work] of works) {
          const hot = name === 'queryset-yard' ? fetched : false
          paint(work, mode, hot, name === standingIn ? ACTIVE : IDLE)
        }

        /*
         * The most recent `_result_cache` at or before where the request has
         * reached. Latched, like the form racks: a cache that has filled does not
         * empty again because the mote moved on, and the second iteration over the
         * same QuerySet costs nothing precisely because the rows are still there.
         */
        let cache: number | null = null
        for (let i = 0; i <= index && i < stages.length; i += 1) {
          const snapshot = stages[i]!.orm
          if (snapshot && snapshot.resultCache !== null) cache = snapshot.resultCache
        }

        const wanted = palletsFor(cache, pallets.length)
        if (wanted !== filled) {
          filled = wanted
          for (let i = 0; i < pallets.length; i += 1) {
            const pallet = pallets[i]
            if (pallet) pallet.visible = i < wanted
          }
        }

        // The sidings only mean anything while a relation is being followed.
        const sidings = works.get(ORM_WORKS[ORM_SLOT.sidings]!)
        if (sidings && standingIn !== ORM_WORKS[ORM_SLOT.sidings]) {
          sidings.material.emissiveIntensity = IDLE
        }
      },
    } satisfies DistrictAnimator
  },
}
