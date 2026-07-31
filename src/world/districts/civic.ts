/**
 * @local-space — offsets are relative to each district's own group.
 *
 * City Hall, Signals Tower, Client Sky: the three districts that are not on the
 * Boulevard but govern it.
 */
import { Group, Mesh, PlaneGeometry } from 'three'
import { mat } from '../materials'
import { DECK_HEIGHT, asDetail, block } from '../parts'
import { onDeck, plot, type DistrictModule, envelope } from './shared'

/**
 * City Hall: `django.setup()`, and the three phases of `Apps.populate()`.
 *
 * Three tiers, west to east, because the phases are ordered and each depends on
 * the one before: app configs are created, then models are imported, then
 * `ready()` runs. A single block would say the boot is one act, and the whole
 * lesson of City Hall is that it is not — the ORM District cannot exist until
 * phase two has happened. See SPEC.md §3.11.
 */
export const cityHall: DistrictModule = {
  build(theme) {
    const { group, district } = plot('city-hall', theme)

    const tiers = 3
    const usable = district.size.width * 0.74
    const pitch = usable / tiers
    for (let i = 0; i < tiers; i += 1) {
      const x = -usable / 2 + pitch * (i + 0.5)
      // Climbing east: each phase leaves the city more assembled than the last.
      const height = envelope(district) * (0.42 + 0.29 * i)
      group.add(
        onDeck(theme, x, 0, pitch * 0.7, height, district.size.depth * 0.56, district.token),
      )
    }

    // A portico on the east face, where the assembled city is handed over.
    group.add(
      onDeck(
        theme,
        usable / 2 + pitch * 0.18,
        0,
        pitch * 0.22,
        envelope(district) * 0.3,
        district.size.depth * 0.34,
        district.token,
      ),
    )

    return group
  },
}

/**
 * Signals Tower: `Signal.connect` and `Signal.send`.
 *
 * The tallest structure in the city, standing at its centre, because signals
 * reach everywhere and are dispatched **in band** — the request waits for every
 * receiver. A mast rather than a building: there is nothing inside it to visit,
 * only something that broadcasts. See SPEC.md §3.12.
 */
export const signalsTower: DistrictModule = {
  build(theme) {
    const { group, district } = plot('signals-tower', theme)
    const height = envelope(district)

    // A splayed base, so the tallest thing in the city does not look precarious.
    group.add(onDeck(theme, 0, 0, district.size.width * 0.5, height * 0.1, district.size.depth * 0.5, district.token))

    const mast = block(theme, 0, 0, district.size.width * 0.16, height * 0.82, district.size.depth * 0.16, {
      token: district.token,
    })
    mast.position.y = DECK_HEIGHT + height * 0.1 + (height * 0.82) / 2
    group.add(mast)

    // Three collars up the mast: pre_save, post_save, and the receivers between.
    // Detail — the mast's height is the claim, the collars are texture on it.
    for (let i = 0; i < 3; i += 1) {
      const collar = block(theme, 0, 0, district.size.width * 0.3, height * 0.035, district.size.depth * 0.3, {
        token: district.token,
      })
      collar.position.y = DECK_HEIGHT + height * (0.3 + 0.2 * i)
      group.add(asDetail(collar))
    }

    return group
  },
}

/**
 * Client Sky: requests that have not arrived yet.
 *
 * Floats, and has no deck — there is no ground up here. Deliberately thin and
 * translucent: SPEC.md §3.1 keeps the WSGI server *outside* the city, so this is
 * the boundary of what Django owns rather than a place to visit.
 */
export const clientSky: DistrictModule = {
  build(theme) {
    const { group, district } = plot('client-sky', theme, false)

    const sheet = new Mesh(
      new PlaneGeometry(district.size.width, district.size.depth),
      mat(theme, district.token, 0, { transparent: true, opacity: 0.15 }),
    )
    sheet.geometry.rotateX(-Math.PI / 2)
    sheet.userData.token = district.token
    group.add(sheet)

    // A few inbound requests, waiting. Small, because what matters about them is
    // that they are outside — not what they are made of.
    const lane = district.size.width * 0.6
    for (let i = 0; i < 4; i += 1) {
      const marker = block(theme, -lane / 2 + (lane / 3) * i, 0, 2.4, 1.2, 2.4, {
        token: 'flow.request',
      })
      group.add(marker)
    }

    return group
  },
}

export { Group }
