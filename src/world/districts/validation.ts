/**
 * @local-space — offsets are relative to the district's own group.
 *
 * Validation Hall: `full_clean()`, and the three dictionaries it produces.
 *
 * The stations are level because `_clean_fields`, `_clean_form` and `_post_clean`
 * are peers that run in that order and none outranks the others. Behind them are
 * `fields`, `cleaned_data` and `errors` as three parallel racks, which is the one
 * shape in the city that exists to show an *absence*: when a field fails
 * validation Django **deletes** its key from `cleaned_data`, so the slot is empty
 * rather than holding a null. Everyone who has hit `KeyError` on
 * `cleaned_data['x']` has met this.
 *
 * Every slot keeps its base plate whether or not it is filled. A missing block
 * over a present plate reads as "nothing came through here"; drawing nothing at
 * all would read as "there was never a field here", which is a different and
 * false statement.
 *
 * The racks read the `form` snapshot the trace carries, so they always describe
 * the form the stage list beside them is describing. Both canonical paths are
 * covered: `POST /checkout/` submits a valid payload and fills every
 * `cleaned_data` slot, and the *invalid form* scenario drops two fields and lights
 * two error cards. The lesson is the difference between those two states.
 *
 * See SPEC.md §3.8.
 */
import { Group, type Object3D } from 'three'
import type { PaletteToken, ThemeMode } from '../../core/theme'
import { CHECKOUT_FORM } from '../../sim'
import { VALIDATION_SLOTS, VALIDATION_STATIONS } from '../layout'
import type { FormSnapshot } from '../../core/types'
import { RACKS, rackLayout, type RackId } from '../shapes/rack'
import {
  envelope,
  localTo,
  onDeck,
  plot,
  type DistrictAnimator,
  type DistrictModule,
} from './shared'

/** Where the racks sit relative to the stations, and how big a slot is. */
const RACK_PITCH = 3.2
const SLOT_HEIGHT = 2.2
const PLATE_HEIGHT = 0.25

/**
 * What each rack's contents are made of.
 *
 * The district's own token is `error` — SPEC §4 gives red to validation failure,
 * and this is the hall where validation fails. That means an error card in `error`
 * would be a red block in a red district, so the *contrast* has to come from the
 * other two racks rather than from the errors rack standing out:
 *
 * - `fields` is `lazy`. A `FieldSpec` is inert until bound data arrives, which is
 *   exactly what that token means everywhere else in the city.
 * - `cleaned_data` is `brand.light`, the active path — a value that got through.
 * - `errors` keeps `error`, because that is what it is.
 *
 * So a reader scanning the racks sees grey declarations, green accepted values,
 * and red only where something actually failed.
 */
const RACK_TOKEN: Readonly<Record<RackId, PaletteToken>> = {
  fields: 'lazy',
  cleaned_data: 'brand.light',
  errors: 'error',
}

export const validationHall: DistrictModule = {
  build(theme) {
    const { group, district } = plot('validation-hall', theme)

    // The three stations, in the north half so the racks have room behind them.
    const stationDepth = district.size.depth * 0.28
    const stationWidth = (district.size.width / VALIDATION_STATIONS.length) * 0.62
    const stationZ = -district.size.depth * 0.26

    VALIDATION_STATIONS.forEach((name, index) => {
      const { x } = localTo(district, VALIDATION_SLOTS[index]!)
      group.add(
        onDeck(
          theme,
          x,
          stationZ,
          stationWidth,
          envelope(district) * 0.75,
          stationDepth,
          district.token,
          name,
        ),
      )
    })

    group.add(buildRacks(theme, district))
    return group
  },

  /**
   * The racks follow whatever form the trace is carrying.
   *
   * Nothing is visible until a stage arrives with a `form` snapshot, which is
   * honest: before a form is bound there is no `cleaned_data` and `form.errors`
   * has not been evaluated — Django's `errors` is a lazy property, and touching it
   * is what runs `full_clean`. So an unbound form legitimately has two empty racks.
   *
   * The snapshot is *latched* rather than read only at the active stage. The racks
   * describe a result, and a result does not stop being true when the request
   * moves on to the view — clearing them as the mote leaves would say validation
   * un-happened.
   */
  animate(scene) {
    const district = scene.getObjectByName('validation-hall')
    if (!district) return null

    const blocks = new Map<string, Object3D>()
    district.traverse((object) => {
      const slot = object.userData.slot
      if (typeof slot === 'string') blocks.set(slot, object)
    })
    if (blocks.size === 0) return null
    for (const block of blocks.values()) block.visible = false

    let shown: FormSnapshot | undefined

    const apply = (snapshot: FormSnapshot | undefined): void => {
      for (const [key, block] of blocks) {
        if (!snapshot) {
          block.visible = false
          continue
        }
        const [rack, field] = key.split(':') as [RackId, string]
        block.visible =
          rack === 'fields'
            ? snapshot.fields.includes(field)
            : rack === 'cleaned_data'
              ? snapshot.cleaned.includes(field)
              : Object.hasOwn(snapshot.errors, field)
      }
    }

    return {
      setTheme() {
        // Colours are the palette's business; applyTheme repaints these in place.
      },

      update(player) {
        const state = player.state()
        const index = state.activeIndex

        // The most recent snapshot at or before where the request has reached.
        let latest: FormSnapshot | undefined
        for (let i = 0; i <= index && i < state.stages.length; i += 1) {
          const snapshot = state.stages[i]!.form
          if (snapshot) latest = snapshot
        }

        // Reference compare: snapshots are shared across a trace's stages, so this
        // is one check per frame rather than a walk over three racks.
        if (latest === shown) return
        shown = latest
        apply(latest)
      },
    } satisfies DistrictAnimator
  },
}

/** A slot's block, keyed so the animator can find it again. */
const slotKey = (rack: RackId, field: string): string => `${rack}:${field}`

function buildRacks(
  theme: ThemeMode,
  district: Parameters<typeof envelope>[0],
): Group {
  const racks = new Group()

  /*
   * Every slot gets a block, and the animator decides which are visible. Built
   * from the form the *trace* validated rather than one chosen here, and built for
   * all three racks at once so switching between a passing and a failing form
   * toggles visibility instead of rebuilding geometry — the frame loop allocates
   * nothing, and a rebuild would also drop the materials `applyTheme` repaints.
   */
  const layout = rackLayout({
    fields: CHECKOUT_FORM.fields.map((field) => field.name),
    // Filled-ness is decided per frame, so the initial state does not matter here.
    cleanedData: {},
    errors: {},
  })

  const count = layout.fields.length
  const usable = district.size.width * 0.72
  const pitch = usable / count
  const slotWidth = pitch * 0.6
  const slotDepth = RACK_PITCH * 0.55
  // South of the stations, marching away from them one rack at a time.
  const firstZ = district.size.depth * 0.06

  for (const slot of layout.slots) {
    const x = -usable / 2 + pitch * (slot.index + 0.5)
    const z = firstZ + RACK_PITCH * slot.row

    // The plate is always there and always visible. It is what makes an empty slot
    // read as empty rather than as absent.
    racks.add(
      onDeck(theme, x, z, slotWidth, PLATE_HEIGHT, slotDepth, 'structure'),
    )

    const block = onDeck(
      theme,
      x,
      z,
      slotWidth * 0.78,
      SLOT_HEIGHT,
      slotDepth * 0.78,
      RACK_TOKEN[slot.rack],
    )
    block.position.y += PLATE_HEIGHT
    /*
     * Marked in userData rather than named. `name` is what picking walks up to
     * find, so a named block would be clickable — and a clickable thing with no
     * catalogue entry is an orphan: something a reader can select that then has
     * nothing to tell them. These resolve up to the district instead.
     */
    block.userData.slot = slotKey(slot.rack, slot.field)
    /*
     * NOT marked as detail, though it is small enough to look like it should be.
     * `engine/lod.ts` drives `.visible` on every detail object when the camera
     * crosses its altitude, and the animator drives `.visible` on these — so
     * marking them made LOD stomp the animator and light all nine slots, which is
     * the exact opposite of what the racks are for. The rule in `parts.ts` already
     * says it: never mark anything a district's claim depends on, and these *are*
     * the claim.
     */
    racks.add(block)
  }

  return racks
}

export { RACKS }
