/**
 * A bound form's three dictionaries, laid out as three parallel racks.
 *
 * Pure, so the claim can be asserted rather than looked at. The claim is the
 * whole reason this shape exists: **a field that fails validation is absent from
 * `cleaned_data`**. Not present-and-empty, not present-and-null — absent. Django
 * deletes the key. Everyone who has debugged a form has been caught by this, and
 * a rack with a visibly missing slot says it in a way prose does not.
 *
 * See SPEC.md §3.8 and `sim/forms.ts`.
 */

export type RackId = 'fields' | 'cleaned_data' | 'errors'

export const RACKS: readonly RackId[] = ['fields', 'cleaned_data', 'errors']

export interface RackSlot {
  readonly rack: RackId
  readonly field: string
  /** Which rack this is, 0-indexed, for the caller's x offset. */
  readonly row: number
  /** Position down the rack, for the caller's z offset. */
  readonly index: number
  /**
   * Whether anything stands in this slot.
   *
   * False in `cleaned_data` is the lesson. False in `errors` is the ordinary
   * case — most fields do not fail.
   */
  readonly filled: boolean
}

export interface RackLayout {
  readonly slots: readonly RackSlot[]
  /** Field order, as the form declares it. Racks are parallel, so this is shared. */
  readonly fields: readonly string[]
}

export interface FormShape {
  readonly fields: readonly string[]
  readonly cleanedData: Readonly<Record<string, unknown>>
  readonly errors: Readonly<Record<string, readonly string[]>>
}

export function rackLayout(form: FormShape): RackLayout {
  const slots: RackSlot[] = []

  RACKS.forEach((rack, row) => {
    form.fields.forEach((field, index) => {
      let filled: boolean
      if (rack === 'fields') {
        // Every declared field is always here. `fields` is the form's own
        // definition and validation never removes anything from it.
        filled = true
      } else if (rack === 'cleaned_data') {
        filled = Object.hasOwn(form.cleanedData, field)
      } else {
        filled = Object.hasOwn(form.errors, field)
      }
      slots.push({ rack, field, row, index, filled })
    })
  })

  return { slots, fields: form.fields }
}

/** Fields whose `cleaned_data` slot is empty. Should be exactly the failures. */
export function missingFromCleanedData(layout: RackLayout): readonly string[] {
  return layout.slots
    .filter((slot) => slot.rack === 'cleaned_data' && !slot.filled)
    .map((slot) => slot.field)
}

/** Fields carrying at least one error. */
export function failedFields(layout: RackLayout): readonly string[] {
  return layout.slots
    .filter((slot) => slot.rack === 'errors' && slot.filled)
    .map((slot) => slot.field)
}
