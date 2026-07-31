/**
 * A model of Django's form validation. See SPEC.md §3.8.
 *
 * `full_clean()` runs `_clean_fields`, then `_clean_form`, then `_post_clean`,
 * in that order — never reordered for convenience. Validation is lazy:
 * `Form.errors` calls `full_clean()` the first time you look at it.
 */
import type { FormSnapshot } from '../core/types'

export type FieldValue = string | number | null

export interface FieldSpec {
  readonly name: string
  readonly type: 'str' | 'email' | 'int'
  readonly required?: boolean
  /** Extra checks, run after the field's own validate(). */
  readonly validators?: readonly ((value: FieldValue) => string | null)[]
  /** The form's own `clean_<fieldname>()`, run last for this field. */
  readonly clean?: (value: FieldValue) => FieldValue
}

export interface FormSpec {
  readonly name: string
  readonly fields: readonly FieldSpec[]
  /** `Form.clean()` — cross-field rules. Errors land under `__all__`. */
  readonly clean?: (cleaned: Record<string, FieldValue>) => string | null
}

export interface Form {
  isValid(): boolean
  readonly errors: Readonly<Record<string, readonly string[]>>
  readonly cleanedData: Readonly<Record<string, FieldValue>>
  /** The three stations of full_clean(), in the order they ran. */
  readonly stations: readonly string[]
  /** Per field, the steps it went through. */
  readonly fieldSteps: Readonly<Record<string, readonly string[]>>
}

class ValidationError extends Error {}

function toPython(spec: FieldSpec, raw: string): FieldValue {
  if (spec.type === 'int') {
    const parsed = Number(raw)
    if (!Number.isInteger(parsed)) {
      throw new ValidationError('Enter a whole number.')
    }
    return parsed
  }
  return raw
}

function validate(spec: FieldSpec, value: FieldValue): void {
  const empty = value === null || value === ''
  if (spec.required !== false && empty) {
    throw new ValidationError('This field is required.')
  }
}

export function createForm(
  spec: FormSpec,
  data: Readonly<Record<string, string>> | null,
): Form {
  const stations: string[] = []
  const fieldSteps: Record<string, string[]> = {}
  let errors: Record<string, string[]> | null = null
  let cleanedData: Record<string, FieldValue> = {}

  const addError = (field: string, message: string): void => {
    const bucket = (errors ??= {})
    ;(bucket[field] ??= []).push(message)
  }

  /** `Form._clean_fields` */
  const cleanFields = (): void => {
    stations.push('_clean_fields')
    for (const field of spec.fields) {
      const steps: string[] = []
      fieldSteps[field.name] = steps
      const raw = data?.[field.name] ?? ''

      try {
        steps.push('to_python')
        let value = toPython(field, raw)

        steps.push('validate')
        validate(field, value)

        steps.push('run_validators')
        for (const validator of field.validators ?? []) {
          const message = validator(value)
          if (message) throw new ValidationError(message)
        }

        if (field.clean) {
          steps.push(`clean_${field.name}`)
          value = field.clean(value)
        }

        cleanedData[field.name] = value
      } catch (error) {
        // The failed field is removed rather than left empty, so reading
        // cleaned_data['x'] afterwards raises instead of lying.
        delete cleanedData[field.name]
        addError(field.name, (error as Error).message)
      }
    }
  }

  /** `Form._clean_form` — calls the form's own clean(). */
  const cleanForm = (): void => {
    stations.push('_clean_form')
    const message = spec.clean?.(cleanedData)
    if (message) addError('__all__', message)
  }

  /** `Form._post_clean` — a no-op on a plain Form; model validation on ModelForm. */
  const postClean = (): void => {
    stations.push('_post_clean')
  }

  const fullClean = (): void => {
    errors = {}
    // An unbound form has nothing to clean and returns immediately.
    if (data === null) return

    cleanedData = {}
    cleanFields()
    cleanForm()
    postClean()
  }

  const ensureCleaned = (): Record<string, string[]> => {
    if (errors === null) fullClean()
    return errors ?? {}
  }

  return {
    get errors() {
      return ensureCleaned()
    },
    get cleanedData() {
      ensureCleaned()
      return cleanedData
    },
    get stations() {
      return stations
    },
    get fieldSteps() {
      return fieldSteps
    },
    isValid() {
      // `return self.is_bound and not self.errors`
      return data !== null && Object.keys(ensureCleaned()).length === 0
    },
  }
}

/** The checkout form from the demo project. */
/**
 * What the canonical `POST /checkout/` submits.
 *
 * Exported so the trace and the geometry bind the same data. Validation Hall
 * draws `cleaned_data` and `errors` as racks, and if it built them from its own
 * payload the racks could disagree with the trace standing next to them — a
 * building contradicting the stage list is worse than no building.
 */
export const CHECKOUT_PAYLOAD: Readonly<Record<string, string>> = {
  email: 'ada@example.com',
  quantity: '2',
  address: '12 Bridge St',
}

/**
 * A bound form as a snapshot geometry can draw.
 *
 * Lives here rather than in the trace because both the canonical `POST` and the
 * validation-failure scenario need it, and two hand-built snapshots would be two
 * chances to describe a form the model did not actually produce.
 */
export function snapshotOf(spec: FormSpec, form: Form): FormSnapshot {
  return {
    form: spec.name,
    fields: spec.fields.map((field) => field.name),
    // Present-in-cleaned_data, which is exactly what a failed field is not.
    cleaned: spec.fields
      .map((field) => field.name)
      .filter((name) => Object.hasOwn(form.cleanedData, name)),
    errors: form.errors,
    valid: form.isValid(),
  }
}

export const CHECKOUT_FORM: FormSpec = {
  name: 'CheckoutForm',
  fields: [
    {
      name: 'email',
      type: 'email',
      validators: [
        (value) => (String(value).includes('@') ? null : 'Enter a valid email address.'),
      ],
      clean: (value) => String(value).toLowerCase(),
    },
    {
      name: 'quantity',
      type: 'int',
      validators: [
        (value) => (Number(value) > 0 ? null : 'Order at least one item.'),
      ],
      clean: (value) => value,
    },
    { name: 'address', type: 'str' },
  ],
  clean: (cleaned) => {
    const quantity = Number(cleaned.quantity ?? 0)
    // Cross-field rule: needs both the quantity and the product's stock.
    return quantity > 4 ? 'Only 4 left in stock.' : null
  },
}
