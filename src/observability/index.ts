/**
 * Opt-in ground truth: real Django 6.0 under Pyodide.
 *
 * Everything here is lazy-loaded behind an explicit user click and must never
 * enter the main bundle — a regression costs every visitor tens of megabytes,
 * and `src/bundle.test.ts` fails the build if it happens. The city must load
 * and function normally when this fails or is blocked.
 */
export {
  GROUND_TRUTH_PATH,
  MODELED_VERSION,
  diffGroundTruth,
  modeledFacts,
  summarise,
  type Difference,
  type GroundTruth,
  type ModeledFacts,
} from './compare'
export { RECORDED_GROUND_TRUTH } from './recorded'
