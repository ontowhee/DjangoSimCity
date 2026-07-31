/**
 * Static checks that enforce CLAUDE.md's structural rules.
 *
 * These are pure string functions so the rules themselves can be tested —
 * a guard nobody has seen fail is not a guard. Used only by
 * `src/architecture.test.ts`; never imported by the running app.
 */

const IMPORT_PATTERN = /(?:\bfrom\s*|\bimport\s*\(\s*)['"]([^'"]+)['"]/g

/**
 * Finds three.js imports.
 *
 * `sim/` owns and mutates the Django model and must stay renderable-free, so
 * the simulation is testable in Vitest without a GPU. See CLAUDE.md.
 */
export function findThreeImports(source: string): string[] {
  const found: string[] = []
  for (const match of source.matchAll(IMPORT_PATTERN)) {
    const specifier = match[1]!
    if (specifier === 'three' || specifier.startsWith('three/')) {
      found.push(specifier)
    }
  }
  return found
}

const COORDINATE_PATTERNS: readonly RegExp[] = [
  /\.(?:position|target|scale|rotation)\.set\(\s*-?\d/g,
  /\.(?:position|scale|rotation)\.[xyz]\s*=\s*-?\d/g,
  /new\s+(?:Vector2|Vector3|Euler)\(\s*-?\d/g,
  /\.lookAt\(\s*-?\d/g,
]

/**
 * The marker a district module uses to declare it builds in local space.
 *
 * The geography rule is about *cross-district* position: no module may decide
 * where a district sits. It was never about the offsets inside a building, and
 * detailed geometry is thousands of those — so read literally the rule banned
 * the work it was meant to protect.
 *
 * A file carrying this marker may use coordinate literals, and pays for it by
 * being bound by `world/anchoring.test.ts`: its root group's position must come
 * from layout. That is a stronger guarantee than a string search can give,
 * because it checks where the district actually ends up rather than how the
 * source is spelled.
 */
export const LOCAL_SPACE_MARKER = '@local-space'

/** Whether a module has declared its coordinates are local to its own group. */
export function declaresLocalSpace(source: string): boolean {
  return source.includes(LOCAL_SPACE_MARKER)
}

/**
 * Finds coordinates baked in outside `world/layout.ts`.
 *
 * Geography has one owner. If a module needs to know where it sits in the city
 * it asks layout, or the city drifts into incoherence one convenient literal at
 * a time. This function only *detects*; whether a given file is allowed them is
 * policy, and lives in `architecture.test.ts`.
 */
export function findHardCodedCoordinates(source: string): string[] {
  const found: string[] = []
  for (const pattern of COORDINATE_PATTERNS) {
    for (const match of source.matchAll(pattern)) {
      found.push(match[0].trim())
    }
  }
  return found
}
