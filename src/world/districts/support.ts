/**
 * @local-space — offsets are relative to each district's own group.
 *
 * Auth & Sessions, Admin Annex, Migrations Yard, Harbor Wall, and the depots.
 */
import { DECK_HEIGHT, block } from '../parts'
import { asDetail } from '../parts'
import { onDeck, plot, shedRow, type DistrictModule, envelope } from './shared'

/**
 * Auth & Sessions Precinct: `SessionMiddleware`, `SessionStore`, the CSRF token.
 *
 * Sits behind arches 2 and 5 because that is where `SessionMiddleware` and
 * `AuthenticationMiddleware` actually are in `MIDDLEWARE` — the adjacency is the
 * claim. Three buildings, because `request.session`, `request.user` and the CSRF
 * token are three separate things people routinely conflate. See SPEC.md §3.9.
 */
export const authPrecinct: DistrictModule = {
  build(theme) {
    const { group, district } = plot('auth-precinct', theme)

    const usable = district.size.width * 0.8
    const pitch = usable / 3
    const heights = [0.9, 0.6, 0.45]
    for (let i = 0; i < 3; i += 1) {
      group.add(
        onDeck(
          theme,
          -usable / 2 + pitch * (i + 0.5),
          0,
          pitch * 0.62,
          envelope(district) * heights[i]!,
          district.size.depth * 0.5,
          district.token,
        ),
      )
    }

    /*
     * The lazy user, rendered cold. `request.user` is a SimpleLazyObject: it
     * exists as a reference before it is anything, and touching it fires a query.
     * The `lazy` token is the one part of this district that has to be a
     * different colour from the rest.
     */
    group.add(
      onDeck(theme, usable / 2 - pitch * 0.2, district.size.depth * 0.28, pitch * 0.3, envelope(district) * 0.28, district.size.depth * 0.2, 'lazy'),
    )

    return group
  },
}

/**
 * Admin Annex: `AdminConfig.ready()` → `autodiscover()`.
 *
 * A whole town grown from one line in `urls.py`, so: many small buildings of
 * uneven height rather than one large one. The scale is the point — nobody
 * expects `admin.site.urls` to be this much machinery. See SPEC.md §3.10.
 */
export const adminAnnex: DistrictModule = {
  build(theme) {
    const { group, district } = plot('admin-annex', theme)

    const cols = 5
    const rows = 2
    const usableW = district.size.width * 0.82
    const usableD = district.size.depth * 0.66
    const pitchX = usableW / cols
    const pitchZ = usableD / rows
    // Uneven but fixed: an autodiscovered town is irregular, and sim/ forbids
    // unseeded randomness — a city that reshuffles between runs is untestable.
    const heights = [0.5, 0.85, 0.35, 1, 0.6, 0.7, 0.4, 0.9, 0.45, 0.55]

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const height = envelope(district) * heights[r * cols + c]!
        group.add(
          onDeck(
            theme,
            -usableW / 2 + pitchX * (c + 0.5),
            -usableD / 2 + pitchZ * (r + 0.5),
            pitchX * 0.6,
            height,
            pitchZ * 0.58,
            district.token,
          ),
        )
      }
    }

    return group
  },
}

/**
 * Migrations Yard: `MigrationAutodetector`, and the `django_migrations` ledger.
 *
 * Dockside and low, next to the Harbor Wall, because a migration is the one
 * thing in the city that changes the shape of what is behind that wall. The
 * ledger board stands apart from the sheds: `django_migrations` is a table, not
 * a process. See SPEC.md §3.13.
 */
export const migrationsYard: DistrictModule = {
  build(theme) {
    const { group, district } = plot('migrations-yard', theme)
    group.add(shedRow(theme, district, 4, district.token, [0.5, 0.7, 0.4, 0.6]))

    // The ledger: upright, thin, and set back. It records what has been applied.
    const board = block(
      theme,
      district.size.width * 0.36,
      -district.size.depth * 0.3,
      district.size.width * 0.06,
      envelope(district),
      district.size.depth * 0.34,
      { token: district.token },
    )
    board.position.y = DECK_HEIGHT + (envelope(district)) / 2
    group.add(board)

    return group
  },
}

/**
 * Harbor Wall: the database. The city ends here.
 *
 * A wall rather than a building, and the tallest thing on the south side,
 * because it is a boundary and not a destination. Everything past it is out of
 * scope by design — that is disclosed in SPEC.md §6.3, and PGSimCity is the
 * answer to what happens on the other side.
 */
export const harborWall: DistrictModule = {
  build(theme) {
    const { group, district } = plot('harbor-wall', theme)

    group.add(
      onDeck(
        theme,
        0,
        0,
        district.size.width * 0.98,
        envelope(district) * 0.72,
        district.size.depth * 0.6,
        district.token,
      ),
    )

    // Buttresses, evenly spaced. A long unbroken slab reads as a backdrop; a
    // buttressed wall reads as something built to hold pressure back.
    const count = 7
    const usable = district.size.width * 0.9
    for (let i = 0; i < count; i += 1) {
      group.add(
        asDetail(
          onDeck(
            theme,
            -usable / 2 + (usable / (count - 1)) * i,
            -district.size.depth * 0.33,
            district.size.width * 0.012,
            envelope(district),
            district.size.depth * 0.3,
            district.token,
          ),
        ),
      )
    }

    return group
  },
}

/** `staticfiles`: collected assets, served by something that is not Django. */
export const staticDepot: DistrictModule = {
  build(theme) {
    const { group, district } = plot('static-depot', theme)
    group.add(shedRow(theme, district, 3, district.token, [0.85, 0.6, 0.85]))
    return group
  },
}

/** `manage.py` and `ManagementUtility`: where commands are run from. */
export const commandDepot: DistrictModule = {
  build(theme) {
    const { group, district } = plot('command-depot', theme)
    group.add(shedRow(theme, district, 2, district.token, [0.9, 0.55]))
    return group
  },
}

/**
 * `caches`: the Cache Warehouse.
 *
 * Rendered with the `lazy` token rather than the district's own, because a cache
 * is the city's other great store of things that may or may not be there yet —
 * a miss is indistinguishable from an empty shelf until you look.
 */
export const cacheWarehouse: DistrictModule = {
  build(theme) {
    const { group, district } = plot('cache-warehouse', theme)
    group.add(shedRow(theme, district, 3, 'lazy', [0.75, 0.95, 0.6]))
    return group
  },
}
