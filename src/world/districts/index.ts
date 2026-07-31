/**
 * Every district, keyed by id.
 *
 * Typed `Record<DistrictId, DistrictModule>` rather than a partial map, so a
 * district added to `layout.ts` without geometry is a type error rather than a
 * silently missing building. The old `SPINE_BUILDERS` was
 * `Partial<Record<string, …>>` and lived inside the module that built three of
 * the districts it registered, which is why adding a district meant editing
 * three files and why eleven of them were still bare boxes.
 *
 * `world/anchoring.test.ts` asserts this covers exactly the districts layout
 * declares, and that no two share a builder.
 */
import type { DistrictId } from '../../core/types'
import { cityHall, clientSky, signalsTower } from './civic'
import { ormDistrict } from './orm'
import type { DistrictModule } from './shared'
import { gateway, middlewareRow, resolverJunction, viewQuarter } from './spine'
import {
  adminAnnex,
  authPrecinct,
  cacheWarehouse,
  commandDepot,
  harborWall,
  migrationsYard,
  staticDepot,
} from './support'
import { validationHall } from './validation'
import { templateWorks } from './works'

export const DISTRICT_MODULES: Readonly<Record<DistrictId, DistrictModule>> = {
  'client-sky': clientSky,
  'city-hall': cityHall,
  gateway,
  'middleware-row': middlewareRow,
  'resolver-junction': resolverJunction,
  'view-quarter': viewQuarter,
  'auth-precinct': authPrecinct,
  'admin-annex': adminAnnex,
  'template-works': templateWorks,
  'validation-hall': validationHall,
  'signals-tower': signalsTower,
  'orm-district': ormDistrict,
  'migrations-yard': migrationsYard,
  'harbor-wall': harborWall,
  'static-depot': staticDepot,
  'command-depot': commandDepot,
  'cache-warehouse': cacheWarehouse,
}

export type { DistrictAnimator, DistrictModule } from './shared'
