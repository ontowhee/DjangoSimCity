import { describe, expect, it } from 'vitest'
import { Box3, Mesh, type Object3D } from 'three'
import { CHECKOUT_FORM, createTracePlayer, lookupScenario, traceRequest } from '../../sim'
import { DISTRICTS, VALIDATION_STATIONS, boundsOf } from '../layout'
import { isDetail } from '../parts'
import { createCity } from '../scene'
import { createAnimators } from '../animate'
import { validationHall } from './validation'

/**
 * The racks, asserted against the form the trace actually validated.
 *
 * `shapes/shapes.test.ts` proves the layout algorithm. This proves the geometry in
 * the district follows the `form` snapshot on the stages — which is the whole
 * reason the snapshot exists, because racks built from a payload of their own could
 * contradict the stage list standing beside them.
 */

const fields = CHECKOUT_FORM.fields.map((field) => field.name)

/** First index of a symbol. Only used where the symbol is known to be unique. */
const at = (trace: ReturnType<typeof traceRequest>, symbol: string): number => {
  const index = trace.stages.findIndex((stage) => stage.symbol === symbol)
  if (index < 0) throw new Error(`no stage ${symbol}`)
  return index
}

/**
 * Drives the city's animators to a stage index and reports the visible blocks.
 *
 * By index, not by symbol. Seeking by symbol looks plausible and is wrong on this
 * trace: the request passes through the Gateway twice, so the *outbound*
 * `WSGIHandler.__call__` shares its symbol with the inbound one at index 0, and a
 * findIndex lands before validation has run.
 */
function visibleAt(trace: ReturnType<typeof traceRequest>, index: number) {
  const scene = createCity('night')
  const animators = createAnimators(scene)
  const player = createTracePlayer(trace)

  player.seek(index)
  for (const animator of animators.all()) animator.update(player)

  const hall = scene.getObjectByName('validation-hall')!
  const shown = (rack: string): string[] => {
    const names: string[] = []
    hall.traverse((object: Object3D) => {
      const slot = object.userData.slot
      if (typeof slot !== 'string' || !slot.startsWith(`${rack}:`)) return
      if (object.visible) names.push(slot.slice(rack.length + 1))
    })
    return names.sort()
  }
  return { fields: shown('fields'), cleaned: shown('cleaned_data'), errors: shown('errors') }
}

describe('Validation Hall', () => {
  const built = (() => {
    const group = validationHall.build('night')
    group.updateMatrixWorld(true)
    return group
  })()

  it('keeps the three stations level, because they are peers', () => {
    // _clean_fields, _clean_form and _post_clean run in that order and none
    // outranks the others. A climbing silhouette would say one does.
    const heights = VALIDATION_STATIONS.map((name) => {
      const station = built.getObjectByName(name)
      expect(station, name).toBeDefined()
      const box = new Box3().setFromObject(station!)
      return box.max.y - box.min.y
    })
    for (const height of heights) expect(height).toBeCloseTo(heights[0]!)
  })

  it('builds a slot for every field in every rack', () => {
    // Three racks, one block per field, and a base plate for each — the plate is
    // what makes an empty slot read as empty rather than as absent.
    const plates: Mesh[] = []
    built.traverse((object) => {
      if (object instanceof Mesh && object.userData.token === 'structure' && !isDetail(object)) {
        plates.push(object)
      }
    })
    expect(plates.length).toBeGreaterThanOrEqual(fields.length * 3)
  })

  it('shows nothing before a form has been bound', () => {
    // Django's form.errors is a lazy property: touching it is what runs
    // full_clean. A GET never binds a form, so two empty racks is the truth.
    const shown = (() => { const t = traceRequest('GET', '/p/aeron-chair/'); return visibleAt(t, at(t, 'URLResolver.resolve')) })()
    expect(shown.fields).toEqual([])
    expect(shown.cleaned).toEqual([])
    expect(shown.errors).toEqual([])
  })

  it('fills every cleaned_data slot when the form validates', () => {
    const shown = (() => { const t = traceRequest('POST', '/checkout/'); return visibleAt(t, at(t, 'Form.is_valid')) })()
    expect(shown.fields).toEqual([...fields].sort())
    expect(shown.cleaned).toEqual([...fields].sort())
    expect(shown.errors).toEqual([])
  })

  it('leaves the failed fields absent from cleaned_data, and only those', () => {
    /*
     * The claim, now visible in the city rather than only in a unit test. The
     * invalid-form scenario fails `quantity` in to_python and `address` in
     * validate, and Django deletes both keys — so their cleaned_data slots are
     * empty while their error cards are lit. Asserted as two independently derived
     * lists being complements, so it cannot pass by everything being hidden.
     */
    const scenario = lookupScenario('scenario-invalid-form')
    expect(scenario, 'the invalid-form scenario is missing').toBeDefined()

    const trace = scenario!.build()
    const shown = visibleAt(trace, at(trace, 'Form.is_valid'))

    // Every declared field is still declared. `fields` never loses one.
    expect(shown.fields).toEqual([...fields].sort())

    const absent = fields.filter((name) => !shown.cleaned.includes(name)).sort()
    expect(absent.length).toBeGreaterThan(0)
    expect(shown.errors).toEqual(absent)
    expect(shown.cleaned).toEqual(fields.filter((n) => !absent.includes(n)).sort())
  })

  it('does not un-validate the form once the request moves on', () => {
    // The racks describe a result. Clearing them as the mote leaves the district
    // would say validation stopped having happened.
    const post = traceRequest('POST', '/checkout/')
    // The very last stage: the request has left the city entirely.
    const shown = visibleAt(post, post.stages.length - 1)
    expect(shown.cleaned).toEqual([...fields].sort())
  })

  it('stays inside its plot, racks and all', () => {
    const box = new Box3().setFromObject(built)
    const declared = boundsOf(DISTRICTS['validation-hall'])
    expect(box.min.z).toBeGreaterThanOrEqual(declared.minZ - 0.001)
    expect(box.max.z).toBeLessThanOrEqual(declared.maxZ + 0.001)
  })
})
