/**
 * Signals. See SPEC.md §3.12.
 *
 * The fact worth teaching: receivers are not background jobs. `Signal.send`
 * calls them synchronously, in the same thread, inside whatever transaction
 * is open — and the request waits for every one of them.
 */

export interface SignalEvent {
  readonly signal: string
  readonly sender: string
  /** Whether a transaction was open when the receiver ran. */
  readonly insideTransaction: boolean
}

export type Receiver = (event: SignalEvent) => void

export interface Signal {
  readonly name: string
  connect(receiver: Receiver, options?: { dispatchUid?: string }): void
  send(sender: string, context: { insideTransaction: boolean }): readonly string[]
  readonly receiverCount: number
}

export function createSignal(name: string): Signal {
  const receivers: { receiver: Receiver; dispatchUid?: string }[] = []

  return {
    name,
    get receiverCount() {
      return receivers.length
    },

    connect(receiver, options = {}) {
      // dispatch_uid exists because connecting the same receiver twice — say
      // from a module imported twice — otherwise fires it twice.
      if (options.dispatchUid !== undefined) {
        const existing = receivers.some(
          (entry) => entry.dispatchUid === options.dispatchUid,
        )
        if (existing) return
        receivers.push({ receiver, dispatchUid: options.dispatchUid })
        return
      }
      receivers.push({ receiver })
    },

    send(sender, context) {
      const ran: string[] = []
      // Synchronous, in order, and the caller blocks until they all return.
      for (const [index, entry] of receivers.entries()) {
        entry.receiver({
          signal: name,
          sender,
          insideTransaction: context.insideTransaction,
        })
        ran.push(entry.dispatchUid ?? `receiver-${index}`)
      }
      return ran
    },
  }
}

export interface SaveResult {
  /** Everything that happened, in order, as the save ran. */
  readonly journal: readonly string[]
  readonly committed: boolean
}

/**
 * A model save inside `transaction.atomic`, with signals firing where Django
 * actually fires them: after the INSERT, before the COMMIT.
 */
export function saveInsideAtomic(
  sender: string,
  signals: { preSave: Signal; postSave: Signal },
  options: { fail?: boolean } = {},
): SaveResult {
  const journal: string[] = ['BEGIN']
  let insideTransaction = true

  journal.push('pre_save')
  signals.preSave.send(sender, { insideTransaction })

  journal.push('INSERT')

  journal.push('post_save')
  const ran = signals.postSave.send(sender, { insideTransaction })
  for (const receiver of ran) journal.push(`receiver:${receiver}`)

  if (options.fail) {
    // An exception in a receiver rolls the whole thing back, because the
    // receiver ran inside the transaction.
    insideTransaction = false
    journal.push('ROLLBACK')
    return { journal, committed: false }
  }

  insideTransaction = false
  journal.push('COMMIT')
  return { journal, committed: true }
}
