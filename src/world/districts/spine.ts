/**
 * @local-space — offsets are relative to each district's own group.
 *
 * The Boulevard: Gateway, Middleware Row, Resolver Junction, View Quarter.
 *
 * These four are the request pipeline, read west to east, and they are the
 * reason the project exists. Their proportions are assertions: View Quarter is
 * the smallest thing here on purpose, because that is the claim about how much
 * of Django is your code.
 */
import { Group } from 'three'
import type { ThemeMode } from '../../core/theme'
import { URLPATTERNS } from '../../sim'
import { ARCH_SLOTS, DISTRICTS } from '../layout'
import { DECK_HEIGHT, asDetail, block } from '../parts'
import { localTo, onDeck, plot, type DistrictModule, envelope } from './shared'

const POST_WIDTH = 1.6
const POST_DEPTH = 2.4
const LINTEL_HEIGHT = 2

/**
 * An arch straddling the road: two posts and a lintel.
 *
 * The posts sit outside both lanes so the request passes *through* the arch
 * rather than beside it. A middleware you could walk around would be a lie.
 */
function arch(
  theme: ThemeMode,
  x: number,
  height: number,
  halfDepth: number,
  token: Parameters<typeof block>[6]['token'],
  /**
   * Named only where the catalogue describes it.
   *
   * The Gateway's single arch is left unnamed on purpose: picking it should
   * resolve up to the district, and a named object with no catalogue entry is an
   * orphan — something a reader can click that then has nothing to say.
   */
  name?: string,
): Group {
  const group = new Group()
  if (name) group.name = name

  const postHeight = height - LINTEL_HEIGHT
  for (const side of [-1, 1]) {
    const post = block(theme, x, side * (halfDepth - POST_DEPTH / 2), POST_WIDTH, postHeight, POST_DEPTH, { token })
    post.position.y += DECK_HEIGHT
    group.add(post)
  }

  const lintel = block(theme, x, 0, POST_WIDTH, LINTEL_HEIGHT, halfDepth * 2, { token })
  lintel.position.y = DECK_HEIGHT + postHeight + LINTEL_HEIGHT / 2
  group.add(lintel)

  return group
}

export const gateway: DistrictModule = {
  build(theme) {
    const { group, district } = plot('gateway', theme)
    group.add(
      arch(theme, 0, envelope(district), district.size.depth / 2, district.token),
    )
    return group
  },
}

export const middlewareRow: DistrictModule = {
  build(theme) {
    const { group, district } = plot('middleware-row', theme)
    const halfDepth = district.size.depth / 2

    ARCH_SLOTS.forEach((slot, index) => {
      const { x } = localTo(district, slot)
      group.add(arch(theme, x, envelope(district), halfDepth, district.token, `arch-${index}`))
    })

    return group
  },
}

export const resolverJunction: DistrictModule = {
  build(theme) {
    const { group, district } = plot('resolver-junction', theme)

    /*
     * One track per entry in urlpatterns, laid north to south in urlpatterns
     * order — because `URLResolver.resolve` tries them in exactly that order and
     * the first match wins. Re-ordering these for looks would teach a falsehood.
     */
    const spacing = district.size.depth / URLPATTERNS.length
    URLPATTERNS.forEach((_, index) => {
      const z = -district.size.depth / 2 + spacing * (index + 0.5)
      group.add(
        onDeck(theme, 0, z, district.size.width * 0.92, 1.2, 1.2, district.token, `track-${index}`),
      )
    })

    // A signal tower, so the junction reads from across the city. Deliberately
    // unnamed: it is part of the junction, not a thing of its own, so picking it
    // resolves up to the district.
    const tower = onDeck(
      theme,
      district.size.width / 2 - 3,
      district.size.depth / 2 - 3,
      4,
      envelope(district),
      4,
      district.token,
    )
    group.add(tower)

    return group
  },
}

export const viewQuarter: DistrictModule = {
  build(theme) {
    const { group, district } = plot('view-quarter', theme)

    /*
     * One modest building, and nothing else. SPEC.md §3.5: View Quarter is the
     * smallest plot on the Boulevard on purpose. Giving it a skyline would
     * quietly reverse the claim the geometry is making.
     */
    group.add(
      onDeck(
        theme,
        0,
        0,
        district.size.width * 0.5,
        envelope(district) * 0.8,
        district.size.depth * 0.5,
        district.token,
      ),
    )

    // A porch on the west face, where dispatch() hands off. Detail: the claim
    // View Quarter makes is about its size, and a porch does not carry it.
    group.add(
      asDetail(
        onDeck(
          theme,
          -district.size.width * 0.34,
          0,
          district.size.width * 0.14,
          envelope(district) * 0.35,
          district.size.depth * 0.3,
          district.token,
        ),
      ),
    )

    return group
  },
}

export { DISTRICTS }
