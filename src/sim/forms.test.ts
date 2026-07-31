import { describe, expect, it } from 'vitest'
import { CHECKOUT_FORM, createForm } from './forms'

const valid = { email: 'ada@example.com', quantity: '2', address: '12 Bridge St' }

describe('Form.full_clean', () => {
  it('runs its three stations in order', () => {
    // The exit test for M5: _clean_fields, then _clean_form, then _post_clean.
    // Never reordered for convenience — see CLAUDE.md.
    const form = createForm(CHECKOUT_FORM, valid)
    form.isValid()

    expect(form.stations).toEqual(['_clean_fields', '_clean_form', '_post_clean'])
  })

  it('does nothing until something asks for the errors', () => {
    // Validation is lazy, exactly like a QuerySet: Form.errors calls
    // full_clean() the first time you look.
    const form = createForm(CHECKOUT_FORM, valid)
    expect(form.stations).toEqual([])

    void form.errors
    expect(form.stations).toHaveLength(3)
  })

  it('cleans only once, however often you ask', () => {
    const form = createForm(CHECKOUT_FORM, valid)
    form.isValid()
    form.isValid()
    void form.errors

    expect(form.stations).toHaveLength(3)
  })

  it('returns early for an unbound form', () => {
    const form = createForm(CHECKOUT_FORM, null)
    expect(form.isValid()).toBe(false)
    expect(form.stations).toEqual([])
  })
})

describe('field cleaning', () => {
  it('walks each field through to_python, validate, then run_validators', () => {
    const form = createForm(CHECKOUT_FORM, valid)
    form.isValid()

    expect(form.fieldSteps.quantity).toEqual([
      'to_python',
      'validate',
      'run_validators',
      'clean_quantity',
    ])
  })

  it('converts values rather than leaving them as strings', () => {
    const form = createForm(CHECKOUT_FORM, valid)
    form.isValid()
    expect(form.cleanedData.quantity).toBe(2)
    expect(typeof form.cleanedData.quantity).toBe('number')
  })

  it('leaves a failed field out of cleaned_data entirely', () => {
    // Absent, not present-and-empty. Code that reads cleaned_data['x'] after
    // a failure gets a KeyError, which is the point.
    const form = createForm(CHECKOUT_FORM, { ...valid, quantity: 'many' })
    form.isValid()

    expect(form.errors.quantity).toBeDefined()
    expect('quantity' in form.cleanedData).toBe(false)
    expect(form.cleanedData.email).toBe('ada@example.com')
  })

  it('collects every error rather than stopping at the first', () => {
    const form = createForm(CHECKOUT_FORM, { email: 'nope', quantity: '0', address: '' })
    form.isValid()

    expect(Object.keys(form.errors).sort()).toEqual(['address', 'email', 'quantity'])
  })

  it('runs a field-specific clean_<field> after the built-in checks', () => {
    const form = createForm(CHECKOUT_FORM, { ...valid, email: 'ADA@EXAMPLE.COM' })
    form.isValid()
    expect(form.cleanedData.email).toBe('ada@example.com')
  })
})

describe('form-wide cleaning', () => {
  it('puts a cross-field error under __all__', () => {
    // clean() is where rules that span fields live, and its errors are not
    // attached to any one field.
    const form = createForm(CHECKOUT_FORM, { ...valid, quantity: '99' })
    form.isValid()

    expect(form.errors.__all__?.[0]).toContain('stock')
  })

  it('is skipped for fields that already failed', () => {
    const form = createForm(CHECKOUT_FORM, { ...valid, quantity: 'many' })
    form.isValid()
    // clean() still runs — it just cannot see the missing key.
    expect(form.stations).toContain('_clean_form')
  })
})

describe('is_valid', () => {
  it('is true only for a bound form with no errors', () => {
    expect(createForm(CHECKOUT_FORM, valid).isValid()).toBe(true)
    expect(createForm(CHECKOUT_FORM, { ...valid, address: '' }).isValid()).toBe(false)
    expect(createForm(CHECKOUT_FORM, null).isValid()).toBe(false)
  })
})
