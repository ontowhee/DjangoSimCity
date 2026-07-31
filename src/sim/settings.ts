/**
 * The settings the city can feel.
 *
 * PGSimCity audited twenty-three configuration knobs and found ten modelled
 * wrongly, which is the reason this file exists as data rather than as
 * scattered literals: a knob that changes nothing observable is decoration,
 * and `settings.test.ts` refuses to let one in.
 *
 * These are the four that reach the ORM District. Each names the real Django
 * setting, the module that reads it, and what a reader should watch change.
 */

import type { ModelName } from './orm'

export interface Settings {
  /** `connection.queries` only fills when this is True. */
  readonly DEBUG: boolean
  /** `BaseHandler.make_view_atomic` wraps every view in a transaction. */
  readonly ATOMIC_REQUESTS: boolean
  /** Seconds a connection is reused. 0 closes it after every request. */
  readonly CONN_MAX_AGE: number
  /** Whether the connection starts in autocommit. Django's default is True. */
  readonly AUTOCOMMIT: boolean
}

export function defaultSettings(): Settings {
  // Django's own defaults, not ones chosen to make the city look busy.
  return { DEBUG: true, ATOMIC_REQUESTS: false, CONN_MAX_AGE: 0, AUTOCOMMIT: true }
}

export interface Knob {
  readonly name: keyof Settings
  /** The setting as it is spelled in settings.py. */
  readonly setting: string
  readonly module: string
  /** What a reader should be able to watch change. Never "it is enabled". */
  readonly observable: string
  apply(settings: Settings, value: Settings[keyof Settings]): Settings
}

export const KNOBS: readonly Knob[] = [
  {
    name: 'DEBUG',
    setting: 'DEBUG',
    module: 'django/db/backends/utils.py',
    observable:
      'The connection.queries ledger board goes dark. CursorDebugWrapper is what records them, and it is only installed when DEBUG is True — which is why the query log people rely on in development does not exist in production.',
    apply: (settings, value) => ({ ...settings, DEBUG: Boolean(value) }),
  },
  {
    name: 'ATOMIC_REQUESTS',
    setting: "DATABASES['default']['ATOMIC_REQUESTS']",
    module: 'django/core/handlers/base.py',
    observable:
      'A dome closes over View Quarter. make_view_atomic wraps the view itself, so every query the view makes and every query the template makes afterwards happen inside one transaction, and the COMMIT waits for the response to be built.',
    apply: (settings, value) => ({ ...settings, ATOMIC_REQUESTS: Boolean(value) }),
  },
  {
    name: 'CONN_MAX_AGE',
    setting: "DATABASES['default']['CONN_MAX_AGE']",
    module: 'django/db/__init__.py',
    observable:
      'Whether the Connection Gate shuts between requests. close_old_connections is connected to request_started and request_finished; at 0 it closes the connection every time, and above 0 the same connection is reused until it ages out.',
    apply: (settings, value) => ({ ...settings, CONN_MAX_AGE: Number(value) }),
  },
  {
    name: 'AUTOCOMMIT',
    setting: "DATABASES['default']['AUTOCOMMIT']",
    module: 'django/db/backends/base/base.py',
    observable:
      'Whether a statement outside an atomic block is its own transaction. Django runs in autocommit by default, which is why a bare save() is durable the moment it returns and why atomic() has to open a block explicitly.',
    apply: (settings, value) => ({ ...settings, AUTOCOMMIT: Boolean(value) }),
  },
]

export function knobFor(name: keyof Settings): Knob | undefined {
  return KNOBS.find((knob) => knob.name === name)
}

export type { ModelName }
