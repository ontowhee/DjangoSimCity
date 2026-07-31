/**
 * Respecting people who have asked for less movement.
 *
 * A city that flies the camera around unbidden is unusable for someone with
 * vestibular sensitivity. When reduced motion is requested: no autoplay, no
 * camera glides, and the boot sequence arrives already built.
 */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}
