export interface Registry<T> {
  register(id: string, value: T): void
  get(id: string): T | undefined
  /** Like `get`, but throws with a useful message instead of returning undefined. */
  require(id: string): T
  has(id: string): boolean
  ids(): readonly string[]
  all(): readonly T[]
}

/**
 * A keyed lookup with no silent overwrites.
 *
 * @param label what is being registered, used in error messages ("district").
 */
export function createRegistry<T>(label: string): Registry<T> {
  const entries = new Map<string, T>()

  return {
    register(id, value) {
      if (entries.has(id)) {
        // Two things claiming one id is a bug that would otherwise stay hidden
        // until something rendered in the wrong place.
        throw new Error(`Duplicate ${label} id: ${id}`)
      }
      entries.set(id, value)
    },

    get: (id) => entries.get(id),

    require(id) {
      const value = entries.get(id)
      if (value === undefined) {
        throw new Error(`Unknown ${label}: ${id}`)
      }
      return value
    },

    has: (id) => entries.has(id),
    ids: () => [...entries.keys()],
    all: () => [...entries.values()],
  }
}
