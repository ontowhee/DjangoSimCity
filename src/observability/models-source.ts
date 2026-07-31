import { FIXTURES, MODELS, type ModelName } from '../sim/orm'

/**
 * `store/models.py`, for the real Django that runs in the browser.
 *
 * This is Python, and it has to be: Django builds model classes with a
 * metaclass at import time, so there is no way to hand it a description. It
 * is written out to match SPEC.md §1 exactly.
 *
 * That leaves a drift risk — two declarations of the same six models, one in
 * TypeScript and one in Python — so `models-source.test.ts` reads this string
 * and fails the build if it stops agreeing with the city's own schema on any
 * model, field, field type or relation. Same trick as the SPEC.md §6 mirror.
 */
export const MODELS_SOURCE = `
from django.conf import settings
from django.db import models


class Category(models.Model):
    name = models.CharField(max_length=100)
    slug = models.SlugField(unique=True)


class Product(models.Model):
    sku = models.CharField(max_length=32, unique=True)
    name = models.CharField(max_length=200)
    slug = models.SlugField(unique=True)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    stock = models.PositiveIntegerField(default=0)
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="products")


class Customer(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    shipping_address = models.TextField()


class Order(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        PAID = "paid", "Paid"
        SHIPPED = "shipped", "Shipped"

    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="orders")
    status = models.CharField(max_length=16, choices=Status, default=Status.PENDING)
    placed_at = models.DateTimeField(auto_now_add=True)


class OrderItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.PROTECT)
    quantity = models.PositiveIntegerField()
    unit_price = models.DecimalField(max_digits=10, decimal_places=2)
`

/**
 * Parents before children, so sqlite's foreign keys are satisfied.
 *
 * Django's sqlite backend turns `PRAGMA foreign_keys` on, so inserting an
 * OrderItem before its Order really does fail.
 *
 * `User` is absent: it is `auth`'s table, not `store`'s, and it has half a
 * dozen NOT NULL columns the city has no opinion about. Those rows go through
 * the ORM instead, which knows its own defaults — encoding auth's schema here
 * would mean modelling a table this project does not claim to model.
 */
const INSERT_ORDER: readonly ModelName[] = [
  'Category',
  'Product',
  'Customer',
  'Order',
  'OrderItem',
]

const literal = (value: unknown): string => {
  if (value === null) return 'None'
  if (typeof value === 'number') return String(value)
  if (typeof value === 'boolean') return value ? 'True' : 'False'
  return JSON.stringify(String(value))
}

/**
 * The city's fixtures, as Python.
 *
 * Generated rather than written twice, so both sides answer questions about
 * the same rows. Inserted through a cursor rather than through the ORM
 * because `Order.placed_at` is `auto_now_add=True` — going through `save()`
 * would stamp it with the wall clock and the run would stop being
 * reproducible.
 */
export function fixturesSource(): string {
  const statements: string[] = []

  // auth's own rows first, through the ORM, so its NOT NULL columns get the
  // defaults auth gives them rather than defaults invented here.
  const users = FIXTURES.User.map(
    (row) =>
      `User.objects.create(${Object.entries(row)
        .map(([column, value]) => `${column}=${literal(value)}`)
        .join(', ')})`,
  )

  for (const model of INSERT_ORDER) {
    for (const row of FIXTURES[model]) {
      const columns = Object.keys(row)
      statements.push(
        `    (${literal(`INSERT INTO "${MODELS[model].table}" ` +
          `(${columns.map((column) => `"${column}"`).join(', ')}) ` +
          `VALUES (${columns.map(() => '%s').join(', ')})`)}, ` +
          `[${columns.map((column) => literal(row[column])).join(', ')}]),`,
      )
    }
  }

  return [
    ...users,
    'with connection.cursor() as cursor:',
    '  for statement, values in [',
    ...statements,
    '  ]:',
    '    cursor.execute(statement, values)',
  ].join('\n')
}
