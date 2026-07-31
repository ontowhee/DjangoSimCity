import { describe, expect, it } from 'vitest'
import { Box3, Group } from 'three'
import { MIDDLEWARE, URLPATTERNS } from '../../sim'
import { ARCH_SLOTS, LANE_OFFSET } from '../layout'
import { middlewareRow, resolverJunction, viewQuarter } from './spine'
import { DISTRICTS } from '../layout'

/**
 * The Boulevard's geometry, measured in world space.
 *
 * District modules build in local space on a group that layout anchors, so every
 * box here is taken after `updateMatrixWorld`. That makes these assertions do
 * double duty: they check the shape, and they check that the local-to-absolute
 * conversion is right — comparing a world position against an absolute
 * `ARCH_SLOTS` entry would fail if a module got its own offset wrong.
 */
function inWorld(group: Group): Group {
  group.updateMatrixWorld(true)
  return group
}

const row = inWorld(middlewareRow.build('night'))
const arches = row.children.filter(
  (child): child is Group => child.name.startsWith('arch-'),
)

describe('Middleware Row', () => {
  it('raises one arch per entry in MIDDLEWARE', () => {
    expect(arches).toHaveLength(MIDDLEWARE.length)
    expect(arches.map((arch) => arch.name)).toEqual(
      MIDDLEWARE.map((_, index) => `arch-${index}`),
    )
  })

  it('stands each arch on its own slot', () => {
    for (const [index, arch] of arches.entries()) {
      const box = new Box3().setFromObject(arch)
      const centre = (box.min.x + box.max.x) / 2
      expect(centre, arch.name).toBeCloseTo(ARCH_SLOTS[index]!.x)
    }
  })

  it('straddles both lanes with every arch', () => {
    // The request must pass *through* each arch. A middleware you could walk
    // around would be a lie about how the chain works.
    for (const arch of arches) {
      const box = new Box3().setFromObject(arch)
      expect(box.min.z, arch.name).toBeLessThan(-LANE_OFFSET)
      expect(box.max.z, arch.name).toBeGreaterThan(LANE_OFFSET)
    }
  })

  it('leaves room to pass beneath every arch', () => {
    // The lintel must clear the road, or the arch is a wall.
    for (const arch of arches) {
      const posts = arch.children.filter((child) => {
        const box = new Box3().setFromObject(child)
        return box.max.z - box.min.z < LANE_OFFSET
      })
      expect(posts, arch.name).toHaveLength(2)
    }
  })
})

describe('Resolver Junction', () => {
  const junction = inWorld(resolverJunction.build('night'))

  it('lays one track per entry in urlpatterns', () => {
    const tracks = junction.children.filter((child) => child.name.startsWith('track-'))
    expect(tracks).toHaveLength(URLPATTERNS.length)
  })

  it('orders the tracks the way the resolver tries them', () => {
    // urlpatterns is walked top to bottom and the first match wins, so the tracks
    // are laid out in that order rather than an arbitrary one.
    const zs = URLPATTERNS.map((_, index) => {
      const track = junction.getObjectByName(`track-${index}`)!
      return new Box3().setFromObject(track).min.z
    })
    expect(zs).toEqual([...zs].sort((a, b) => a - b))
  })
})

describe('View Quarter', () => {
  it('stays the smallest thing on the Boulevard', () => {
    // SPEC.md §3.5 makes this a claim about how much of Django is your code, so
    // it is asserted rather than left to whoever next edits the geometry.
    const spine = ['gateway', 'middleware-row', 'resolver-junction'] as const
    const view = DISTRICTS['view-quarter'].size
    const viewVolume = view.width * view.height * view.depth

    for (const id of spine) {
      const other = DISTRICTS[id].size
      expect(viewVolume, id).toBeLessThan(other.width * other.height * other.depth)
    }
  })

  it('builds only a modest building and its porch', () => {
    const built = viewQuarter.build('night')
    // One deck, one building, one porch. A skyline here would reverse the claim.
    expect(built.children.length).toBeLessThanOrEqual(3)
  })
})
