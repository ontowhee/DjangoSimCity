import type { DistrictId, FlowDirection, TraceState } from '../core/types'

/**
 * The guided tour: scripted camera moves and narration layered over the
 * trace engine, ending with the request that the city exists to explain.
 *
 * A chapter never invents motion of its own. It names a place to look and a
 * moment to stop at, and the trace engine supplies the moment.
 */
export interface TourChapter {
  readonly id: string
  readonly title: string
  readonly narration: string
  readonly district: DistrictId
  readonly stop: Stop
}

export type Stop =
  | { readonly kind: 'boot'; readonly step: string }
  | {
      readonly kind: 'stage'
      readonly symbol: string
      readonly direction?: FlowDirection
    }

export const TOUR: readonly TourChapter[] = [
  {
    id: 'assembly',
    title: 'The city assembles itself',
    narration:
      'Before any request arrives, django.setup() runs apps.populate() in three phases: import the apps, import their models, then call ready() on each. Watch the order — model classes do not exist until phase two, which is exactly why you cannot query the database at import time.',
    district: 'city-hall',
    stop: { kind: 'boot', step: 'ready' },
  },
  {
    id: 'arrival',
    title: 'A request arrives',
    narration:
      'The WSGI server hands Django a plain dict of strings called environ. WSGIHandler.__call__ turns it into a WSGIRequest. Notice what is missing: request.user does not exist yet, and will not until arch five.',
    district: 'gateway',
    stop: { kind: 'stage', symbol: 'WSGIHandler.__call__', direction: 'inbound' },
  },
  {
    id: 'arches',
    title: 'Seven arches',
    narration:
      'One arch per entry in MIDDLEWARE. load_middleware() wrapped each around the last at startup, so the first entry ended up outermost. The request passes through all seven, in order, and each one may touch it.',
    district: 'middleware-row',
    stop: { kind: 'stage', symbol: 'CsrfViewMiddleware', direction: 'inbound' },
  },
  {
    id: 'switchyard',
    title: 'Which view?',
    narration:
      'URLResolver.resolve walks urlpatterns from the top and the first match wins. The empty route is tried, then the category route, then the product route matches — and the slug becomes a keyword argument. This is where a URL turns into a function call.',
    district: 'resolver-junction',
    stop: { kind: 'stage', symbol: 'URLResolver.resolve' },
  },
  {
    id: 'your-code',
    title: 'Your code, and how little of it there is',
    narration:
      'This small building is the view you wrote. Turn around and look back down the Boulevard at seven arches and a switchyard, all of which ran before your first line did. The proportion is the point.',
    district: 'view-quarter',
    stop: { kind: 'stage', symbol: 'product_detail' },
  },
  {
    id: 'the-lazy-yard',
    title: 'Where nothing happens',
    narration:
      'The view asks for data, and the QuerySet Yard does nothing at all. filter, exclude and order_by each clone and return; _result_cache stays None. The yard is drawn cold because nothing is happening in it.',
    district: 'orm-district',
    stop: { kind: 'stage', symbol: 'QuerySet._chain' },
  },
  {
    id: 'the-moment',
    title: 'The moment of truth',
    narration:
      '_fetch_all runs, the SQL crosses the Harbor Wall, and _result_cache fills. Iterate the same QuerySet again and nothing happens at all — the cache is warm. Past that wall is the database, and this city deliberately stops here.',
    district: 'orm-district',
    stop: { kind: 'stage', symbol: 'QuerySet._fetch_all' },
  },
  {
    id: 'print-works',
    title: 'Turning it into a page',
    narration:
      'The template was compiled once, into a NodeList, and cached. Rendering walks that tree, and each variable reaches back into the Context. A reach-back that lands on a relation inside a loop is where an N+1 begins.',
    district: 'template-works',
    stop: { kind: 'stage', symbol: 'NodeList.render' },
  },
  {
    id: 'the-return',
    title: 'Back out, backwards',
    narration:
      'Here is the part most people never picture. The response does not leave by a new road: it climbs back out through the same seven arches, in reverse. Clickjacking stamps its header first, because it was last on the way in.',
    district: 'middleware-row',
    stop: { kind: 'stage', symbol: 'XFrameOptionsMiddleware', direction: 'outbound' },
  },
  {
    id: 'the-reversal',
    title: 'The whole shape',
    narration:
      'Out through the Gateway, and the request is done. In through the arches in MIDDLEWARE order, resolve, your view, and back out through the same arches reversed. That shape is Django. Everything else is detail hanging off it.',
    district: 'gateway',
    stop: { kind: 'stage', symbol: 'WSGIHandler.__call__', direction: 'outbound' },
  },
]

/** The stage a chapter stops at, or -1 if it is a boot chapter. */
export function stopIndex(chapter: TourChapter, trace: TraceState): number {
  if (chapter.stop.kind === 'boot') return -1
  const { symbol, direction } = chapter.stop
  return trace.stages.findIndex(
    (stage) =>
      stage.symbol === symbol &&
      (direction === undefined || stage.direction === direction),
  )
}
