import type { CompiledQuery } from './compiler'
import type { Value } from './schema'

/**
 * `django.db.connections`, `CursorWrapper`, and `transaction.atomic`.
 *
 * `connection.queries` is the ledger board, and it only fills when DEBUG is
 * True. Worth saying out loud: the query log people rely on in development
 * does not exist in production, which is why they reach for other tooling
 * there. It records the transaction control statements too — `BEGIN`,
 * `SAVEPOINT`, `COMMIT` are queries like any other. See SPEC.md §3.6.3.
 */

export interface ConnectionOptions {
  /** connection.queries is only populated when DEBUG is True. */
  readonly debug?: boolean
}

export interface Connection {
  readonly queries: readonly CompiledQuery[]
  execute<T>(query: CompiledQuery, run: () => T): T
  reset(): void

  /**
   * `transaction.atomic`. The **outermost** block is a real BEGIN/COMMIT;
   * every block inside it is a SAVEPOINT / RELEASE SAVEPOINT. Model this
   * literally: an outer lock chamber containing inner chambers.
   */
  atomic<T>(body: () => T): T
  /** True inside any atomic block, however deep. */
  inAtomicBlock(): boolean
  /**
   * `transaction.on_commit`. Queued, and run only after the *outermost*
   * block commits — never at the end of an inner one, and never at all if
   * the transaction rolls back.
   */
  onCommit(callback: () => void): void
}

/** Transaction control is SQL too, and the ledger records it as such. */
const statement = (sql: string): CompiledQuery => ({ sql, params: [] })

/** One level of `atomic` nesting, and the statement that opened it. */
export interface AtomicFrame {
  /** 0 is the outermost block. */
  readonly depth: number
  /** `BEGIN` at the outermost level, `SAVEPOINT "s1_xN"` inside it. */
  readonly opens: string
  /** How the level is unwound on success. */
  readonly closes: string
  /** Null on the outermost block, which is a transaction rather than a savepoint. */
  readonly savepoint: string | null
}

/**
 * What nesting `atomic` blocks actually emits, observed rather than described.
 *
 * `world/districts/orm.ts` draws the Atomic Airlock as literally nested chambers
 * (SPEC §3.6), and it needs the real statements and the real savepoint names to
 * label them. Producing that list by hand in the geometry would be a second,
 * unverified account of something the model already does — so this runs the real
 * `atomic` and reports what came out.
 */
export function nestedAtomicFrames(levels: number): readonly AtomicFrame[] {
  const connection = createConnection()
  const frames: AtomicFrame[] = []

  const descend = (depth: number): void => {
    const before = connection.queries.length
    connection.atomic(() => {
      const opened = connection.queries[before]?.sql ?? ''
      const savepoint = opened.startsWith('SAVEPOINT ')
        ? opened.slice('SAVEPOINT '.length)
        : null
      frames.push({
        depth,
        opens: opened,
        // The outermost block commits; an inner one releases its savepoint.
        closes: savepoint === null ? 'COMMIT' : `RELEASE SAVEPOINT ${savepoint}`,
        savepoint,
      })
      if (depth + 1 < levels) descend(depth + 1)
    })
  }

  if (levels > 0) descend(0)
  return frames
}

export function createConnection(options: ConnectionOptions = {}): Connection {
  const debug = options.debug ?? true
  let log: CompiledQuery[] = []

  let depth = 0
  let savepointCounter = 0
  let pending: (() => void)[] = []

  const record = (query: CompiledQuery): void => {
    if (debug) log.push(query)
  }

  const connection: Connection = {
    get queries() {
      return log
    },

    execute(query, run) {
      record(query)
      return run()
    },

    reset() {
      log = []
      pending = []
      depth = 0
      savepointCounter = 0
    },

    inAtomicBlock: () => depth > 0,

    onCommit(callback) {
      // Outside a transaction Django runs it immediately: there is nothing
      // to wait for.
      if (depth === 0) callback()
      else pending.push(callback)
    },

    atomic(body) {
      const outermost = depth === 0
      // Django names savepoints `s{thread_ident}_x{n}` and only allocates a
      // name when it actually makes one — the outermost block is a BEGIN and
      // takes no number. Concurrency is flattened here (SPEC.md §6), so the
      // thread part is fixed.
      if (!outermost) savepointCounter += 1
      const savepoint = `"s1_x${savepointCounter}"`

      record(statement(outermost ? 'BEGIN' : `SAVEPOINT ${savepoint}`))
      depth += 1

      let result: unknown
      try {
        result = body()
      } catch (error) {
        depth -= 1
        if (outermost) {
          record(statement('ROLLBACK'))
          pending = []
        } else {
          // Rolled back *and then released* — the savepoint does not linger.
          record(statement(`ROLLBACK TO SAVEPOINT ${savepoint}`))
          record(statement(`RELEASE SAVEPOINT ${savepoint}`))
        }
        throw error
      }

      depth -= 1
      record(statement(outermost ? 'COMMIT' : `RELEASE SAVEPOINT ${savepoint}`))

      if (outermost) {
        // Only now. A callback registered inside an inner block still waits
        // for the outermost commit, because that is when it becomes durable.
        const callbacks = pending
        pending = []
        for (const callback of callbacks) callback()
      }

      return result as ReturnType<typeof body>
    },
  }

  return connection
}

export type { Value }
