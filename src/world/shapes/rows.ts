/**
 * `_result_cache`, laid out as a stack of pallets.
 *
 * Pure, no three.js, so the arithmetic is testable. The claim is the one SPEC
 * §3.6.1 calls the best animation in the project: a `QuerySet` holds **nothing**
 * until it is evaluated, and `_result_cache` is `None` rather than an empty list.
 * Chaining `filter().exclude().order_by()` adds pallets to no yard at all; the
 * first iteration fills it; the second costs nothing because it is already full.
 *
 * A count of zero and a cache of `None` are different states and must not render
 * the same way — an evaluated query that matched no rows *has* been executed. The
 * caller distinguishes them; this module only places what exists.
 */

export interface RowSlot {
  /** 0-based position in fill order. */
  readonly index: number
  /** Local offsets. The caller scales and positions. */
  readonly x: number
  readonly z: number
  /** Which layer up, so a tall stack does not run off its plot. */
  readonly tier: number
}

export interface RowLayout {
  readonly slots: readonly RowSlot[]
  /** How many the layout can hold before it would need another tier. */
  readonly perTier: number
}

/**
 * Rows fill along the row first, then stack.
 *
 * `across` is how many fit side by side before starting a new line, and `tiers`
 * caps the height. Filling in a stable order matters: the pallets are revealed
 * one at a time as the cache fills, so slot 3 must always be the same place.
 */
export function rowLayout(count: number, across: number, deep: number): RowLayout {
  const perTier = Math.max(across * deep, 1)
  const slots: RowSlot[] = []

  for (let index = 0; index < Math.max(count, 0); index += 1) {
    const withinTier = index % perTier
    slots.push({
      index,
      x: withinTier % across,
      z: Math.floor(withinTier / across) % deep,
      tier: Math.floor(index / perTier),
    })
  }

  return { slots, perTier }
}

/**
 * How many pallets to draw for a snapshot's `_result_cache`.
 *
 * `null` is not zero. `None` means the query has never run, and an empty list
 * means it ran and matched nothing — collapsing them would erase the distinction
 * the whole district is built around.
 */
export function palletsFor(resultCache: number | null, capacity: number): number {
  if (resultCache === null) return 0
  return Math.min(resultCache, capacity)
}

/** Whether the yard should read as evaluated at all. */
export function isEvaluated(resultCache: number | null): boolean {
  return resultCache !== null
}
