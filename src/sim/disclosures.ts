/**
 * What the city simplifies, said out loud. See SPEC.md §6.
 *
 * The document opens that section with "Maintained here and mirrored in-app",
 * and for a long time the mirror did not exist — the promise was the only
 * thing making it true. `honesty.test.ts` now reads SPEC.md and fails the
 * build if this list and that one disagree.
 *
 * Scaling time and counts is allowed. Scaling away a mechanism is not. Every
 * entry here should be of the first kind.
 */

import type { DistrictId } from '../core/types'

export interface Disclosure {
  /** The headline, matching SPEC.md §6 exactly. */
  readonly title: string
  readonly detail: string
  /** Where in the city the simplification is felt, if anywhere in particular. */
  readonly district?: DistrictId
}

/** The simplification felt in a district, for the inspector to name in place. */
export function disclosureFor(district: DistrictId): Disclosure | undefined {
  return DISCLOSURES.find((disclosure) => disclosure.district === district)
}

export const DISCLOSURES: readonly Disclosure[] = [
  {
    title: 'Time is scaled.',
    detail:
      'A request that takes ~20ms is stretched to seconds so a human can follow it. Relative durations are indicative, not measured — nothing here is a benchmark.',
  },
  {
    title: 'Concurrency is flattened.',
    detail:
      'One request is in flight by default, so it can be followed. Real deployments run many workers; only the contention scenarios show more than one.',
    district: 'client-sky',
  },
  {
    title: 'The database is opaque.',
    detail:
      'Everything past the Harbor Wall is out of scope by design. The city models Django, not the database Django talks to. PGSimCity is the answer to what happens there.',
    district: 'harbor-wall',
  },
  {
    title: 'The demo project is small.',
    detail:
      'Six models and seven URLs. Real projects have hundreds, and the city’s proportions would not survive that — View Quarter is small because your code is a small part of the machine, not because the project is tiny.',
  },
  {
    title: 'Not every middleware hook is animated.',
    detail:
      'The three side-hooks are shown structurally, as side doors off the main flow. Per-middleware internals are summarised in the inspector rather than animated.',
    district: 'middleware-row',
  },
  {
    title: 'Async is out of scope for now.',
    detail:
      'adapt_method_mode and the ASGI path are named in the inspector, but the city models the synchronous path. A parallel async transit system is the highest-value deferred item in ROADMAP.md.',
  },
  {
    title: 'No third-party packages.',
    detail:
      'Real Django projects run DRF, Celery and a dozen others. This is core django.* only, modelled against 6.0.',
  },
  {
    title: "The SQL is one backend's, except for the lock.",
    detail:
      'SQL is backend-specific: icontains compiles to LIKE … ESCAPE on sqlite3 and to UPPER(…) LIKE UPPER(…) on PostgreSQL. The city renders what the sqlite3 backend produces, because that is what the Ground Truth panel runs — with one deliberate exception. sqlite3 sets has_select_for_update = False, so select_for_update() emits no lock clause at all and Django even skips the outside-a-transaction check. Rendering that faithfully would make the contention scenario a no-op, so the Barred Gate shows FOR UPDATE as PostgreSQL renders it. Every other statement in the city is sqlite3’s.',
    district: 'orm-district',
  },
  {
    title: 'The query ledger is per-request, not cumulative.',
    detail:
      'Watching connection.queries fill during a request invites the usual conclusion that DEBUG = True leaks memory. It does not: reset_queries is connected to request_started and clears the log at the start of every request, and queries_log is a deque(maxlen=9000) that warns rather than growing past it. The city shows one request at a time and so never reaches either bound. Disclosed because the false version of this is believed more widely than the true one.',
  },
]
