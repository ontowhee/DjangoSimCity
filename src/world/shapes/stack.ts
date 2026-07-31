/**
 * A nested stack, laid out as chambers inside chambers.
 *
 * Pure, with no three.js, so the nesting can be asserted rather than looked at.
 * Used for `transaction.atomic`: SPEC §3.6 says to model it literally as an outer
 * lock chamber containing inner ones, because that is what the SQL does — the
 * outermost block is a real `BEGIN`/`COMMIT` and every block inside it is a
 * `SAVEPOINT` / `RELEASE SAVEPOINT`.
 *
 * The nesting has to be *containment*, not a row or a staircase. A savepoint is
 * not a step after the transaction; it is a marker inside it, and rolling back to
 * one leaves the transaction still open. Two boxes side by side would say the
 * opposite.
 */

export interface StackFrame {
  /** 0 is the outermost. */
  readonly depth: number
  /** Half-extent, so the caller can size a box directly. */
  readonly half: number
  /** Floor height of this chamber, so a deeper one sits above the last. */
  readonly floor: number
  readonly height: number
}

export interface StackLayout {
  readonly frames: readonly StackFrame[]
}

/**
 * How much smaller each chamber is than the one containing it.
 *
 * Enough to be unmistakably inside rather than merely coincident — at a shallower
 * inset the walls read as one thick wall and the containment disappears.
 */
const INSET = 0.26

/** How much of the parent's height a child chamber occupies. */
const RISE = 0.62

export function nestedStack(levels: number, outerHalf: number, outerHeight: number): StackLayout {
  const frames: StackFrame[] = []

  let half = outerHalf
  let floor = 0
  let height = outerHeight

  for (let depth = 0; depth < levels; depth += 1) {
    frames.push({ depth, half, floor, height })
    // The next chamber starts on this one's floor and is strictly narrower, so
    // containment survives however deep the nesting goes.
    floor += height * (1 - RISE) * 0.5
    half *= 1 - INSET
    height *= RISE
  }

  return { frames }
}

/** True when every frame is strictly inside the one before it. */
export function isNested(layout: StackLayout): boolean {
  for (let i = 1; i < layout.frames.length; i += 1) {
    const outer = layout.frames[i - 1]!
    const inner = layout.frames[i]!
    if (inner.half >= outer.half) return false
    if (inner.floor < outer.floor) return false
    if (inner.floor + inner.height > outer.floor + outer.height) return false
  }
  return true
}
