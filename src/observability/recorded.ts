import type { GroundTruth } from './compare'

/**
 * A real run, recorded.
 *
 * Captured from Django 6.0.7 running under Pyodide 0.28 in a browser on
 * 2026-07-31, by the same script the Ground Truth panel runs — copied out of
 * `npm run truth -- --capture`, not written by hand. A hand-written recording
 * of reality is just an assertion wearing a costume.
 *
 * It exists so the model can be checked against reality in CI, where
 * downloading a Python distribution and a Django wheel on every run would be
 * absurd. It is a recording, not a substitute: the panel still runs the real
 * thing on demand, and if Django changes the live panel will disagree with
 * this fixture — which is exactly the signal we want.
 *
 * `queries` is what the request actually issued, interpolated, as
 * `connection.queries` records it. `compiled` is what `SQLCompiler.as_sql()`
 * returned, with the placeholders still in place. Those are different things
 * and only the second one is comparable with the city's own compiler.
 */
export const RECORDED_GROUND_TRUTH: GroundTruth = {
  version: '6.0.7',
  status: 200,
  middleware: [
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
  ],
  urlName: 'product-detail',
  route: 'p/<slug:slug>/',
  kwargs: { slug: 'aeron-chair' },

  // Note the interpolated value: this is `last_executed_query`, which is what
  // the cursor saw. The city never renders SQL in this form, and that is the
  // point of keeping the two channels apart.
  queries: [
    'SELECT "store_product"."id", "store_product"."sku", "store_product"."name", ' +
      '"store_product"."slug", "store_product"."price", "store_product"."stock", ' +
      '"store_product"."category_id" FROM "store_product" ' +
      `WHERE "store_product"."slug" = 'aeron-chair'`,
  ],

  compiled: {
    product_detail: {
      sql:
        'SELECT "store_product"."id", "store_product"."sku", "store_product"."name", ' +
        '"store_product"."slug", "store_product"."price", "store_product"."stock", ' +
        '"store_product"."category_id" FROM "store_product" ' +
        'WHERE "store_product"."slug" = %s',
      params: ['aeron-chair'],
    },
    storefront: {
      sql:
        'SELECT "store_product"."id", "store_product"."sku", "store_product"."name", ' +
        '"store_product"."slug", "store_product"."price", "store_product"."stock", ' +
        '"store_product"."category_id", "store_category"."id", "store_category"."name", ' +
        '"store_category"."slug" FROM "store_product" ' +
        'INNER JOIN "store_category" ON ("store_product"."category_id" = "store_category"."id") ' +
        'ORDER BY "store_product"."name" ASC',
      params: [],
    },
    category_detail: {
      sql:
        'SELECT "store_product"."id", "store_product"."sku", "store_product"."name", ' +
        '"store_product"."slug", "store_product"."price", "store_product"."stock", ' +
        '"store_product"."category_id" FROM "store_product" ' +
        'INNER JOIN "store_category" ON ("store_product"."category_id" = "store_category"."id") ' +
        'WHERE "store_category"."slug" = %s',
      params: ['seating'],
    },
  },
}
