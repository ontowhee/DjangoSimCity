/**
 * `store/models.py`, and the rows behind the Harbor Wall.
 *
 * One schema. The ORM queries it, the Migrations Yard diffs it, and the
 * store returns rows from it. See SPEC.md §1 and §3.6.
 *
 * Pure TypeScript — no three.js, no renderer, no clock.
 */

export type Value = string | number | boolean | null

export interface Row {
  readonly [field: string]: Value
}

export interface CompiledQuery {
  readonly sql: string
  readonly params: readonly Value[]
}

/**
 * The demo project's models. A closed set, so lookups cannot miss.
 *
 * `User` is `django.contrib.auth.models.User`: it is not part of `store`, but
 * `Customer` points at it and the Auth Precinct reads it, so it belongs in the
 * one schema rather than in a second one.
 */
export type ModelName = 'User' | 'Category' | 'Product' | 'Customer' | 'Order' | 'OrderItem'

/**
 * One field, as `store/models.py` declares it.
 *
 * Django distinguishes `Field.name` from `Field.attname`: the field is called
 * `category`, and the column it writes is `category_id`. The city must keep
 * that distinction, because a model is not a table.
 */
export interface FieldMeta {
  readonly name: string
  /** The Django field class, e.g. `DecimalField`. */
  readonly type: string
  readonly null?: boolean
  /** Set on ForeignKey and OneToOneField. */
  readonly to?: ModelName
  readonly relatedName?: string
  /** What happens to this row when the row it points at is deleted. */
  readonly onDelete?: OnDelete
}

/** `django.db.models.deletion` — the handlers, by the names Django uses. */
export type OnDelete = 'CASCADE' | 'PROTECT' | 'SET_NULL' | 'RESTRICT' | 'DO_NOTHING'

export interface ForeignKey {
  readonly model: ModelName
  /** The column on this table, i.e. the field's attname — `customer_id`. */
  readonly column: string
}

export interface ModelMeta {
  readonly name: ModelName
  readonly table: string
  /** The declared fields. This is the source of truth for everything below. */
  readonly fieldDefs: readonly FieldMeta[]
  /** Column names, in select order. Derived — `Field.attname` for each field. */
  readonly fields: readonly string[]
  /** Derived: relation name to its target and column. */
  readonly foreignKeys: Readonly<Record<string, ForeignKey>>
}

const RELATIONS = new Set(['ForeignKey', 'OneToOneField'])

/** `Field.attname` — the same as the name, except for a relation. */
const attname = (field: FieldMeta): string =>
  RELATIONS.has(field.type) ? `${field.name}_id` : field.name

function defineModel(
  name: ModelName,
  table: string,
  fieldDefs: readonly FieldMeta[],
): ModelMeta {
  const foreignKeys: Record<string, ForeignKey> = {}
  for (const field of fieldDefs) {
    if (field.to) foreignKeys[field.name] = { model: field.to, column: attname(field) }
  }
  return { name, table, fieldDefs, fields: fieldDefs.map(attname), foreignKeys }
}

/**
 * `store/models.py`, plus the auth user it points at. See SPEC.md §1.
 *
 * Migrations reads its field types from here too — one schema, so the model
 * the ORM queries and the model the autodetector diffs can never drift apart.
 */
export const MODELS: Readonly<Record<ModelName, ModelMeta>> = {
  User: defineModel('User', 'auth_user', [
    { name: 'id', type: 'BigAutoField' },
    { name: 'username', type: 'CharField' },
  ]),
  Category: defineModel('Category', 'store_category', [
    { name: 'id', type: 'BigAutoField' },
    { name: 'name', type: 'CharField' },
    { name: 'slug', type: 'SlugField' },
  ]),
  Product: defineModel('Product', 'store_product', [
    { name: 'id', type: 'BigAutoField' },
    { name: 'sku', type: 'CharField' },
    { name: 'name', type: 'CharField' },
    { name: 'slug', type: 'SlugField' },
    { name: 'price', type: 'DecimalField' },
    { name: 'stock', type: 'PositiveIntegerField' },
    { name: 'category', type: 'ForeignKey', to: 'Category', relatedName: 'products', onDelete: 'PROTECT' },
  ]),
  Customer: defineModel('Customer', 'store_customer', [
    { name: 'id', type: 'BigAutoField' },
    { name: 'user', type: 'OneToOneField', to: 'User', onDelete: 'CASCADE' },
    { name: 'shipping_address', type: 'TextField' },
  ]),
  Order: defineModel('Order', 'store_order', [
    { name: 'id', type: 'BigAutoField' },
    { name: 'customer', type: 'ForeignKey', to: 'Customer', relatedName: 'orders', onDelete: 'PROTECT' },
    { name: 'status', type: 'CharField' },
    { name: 'placed_at', type: 'DateTimeField' },
  ]),
  OrderItem: defineModel('OrderItem', 'store_orderitem', [
    { name: 'id', type: 'BigAutoField' },
    { name: 'order', type: 'ForeignKey', to: 'Order', relatedName: 'items', onDelete: 'CASCADE' },
    { name: 'product', type: 'ForeignKey', to: 'Product', onDelete: 'PROTECT' },
    { name: 'quantity', type: 'PositiveIntegerField' },
    { name: 'unit_price', type: 'DecimalField' },
  ]),
}

export const FIXTURES: Readonly<Record<ModelName, readonly Row[]>> = {
  User: [
    { id: 1, username: 'ada' },
    { id: 2, username: 'ren' },
    { id: 3, username: 'mira' },
  ],
  Category: [
    { id: 1, name: 'Seating', slug: 'seating' },
    { id: 2, name: 'Desks', slug: 'desks' },
  ],
  Product: [
    { id: 1, sku: 'AER-01', name: 'Aeron Chair', slug: 'aeron-chair', price: 1395, stock: 4, category_id: 1 },
    { id: 2, sku: 'STL-02', name: 'Stool', slug: 'stool', price: 210, stock: 31, category_id: 1 },
    { id: 3, sku: 'JRV-01', name: 'Jarvis Desk', slug: 'jarvis-desk', price: 749, stock: 12, category_id: 2 },
    { id: 4, sku: 'SIT-09', name: 'Sit-Stand Riser', slug: 'sit-stand-riser', price: 320, stock: 0, category_id: 2 },
  ],
  Customer: [
    { id: 1, user_id: 1, shipping_address: '12 Bridge St' },
    { id: 2, user_id: 2, shipping_address: '400 Harbour Rd' },
    { id: 3, user_id: 3, shipping_address: '7 Vine Ct' },
  ],
  Order: [
    { id: 1, customer_id: 1, status: 'paid', placed_at: '2026-07-02' },
    { id: 2, customer_id: 2, status: 'pending', placed_at: '2026-07-04' },
    { id: 3, customer_id: 1, status: 'shipped', placed_at: '2026-07-09' },
    { id: 4, customer_id: 3, status: 'paid', placed_at: '2026-07-11' },
    { id: 5, customer_id: 2, status: 'paid', placed_at: '2026-07-18' },
  ],
  OrderItem: [
    { id: 1, order_id: 1, product_id: 1, quantity: 1, unit_price: 1395 },
    { id: 2, order_id: 1, product_id: 2, quantity: 2, unit_price: 210 },
    { id: 3, order_id: 2, product_id: 3, quantity: 1, unit_price: 749 },
    { id: 4, order_id: 3, product_id: 4, quantity: 3, unit_price: 320 },
    { id: 5, order_id: 4, product_id: 1, quantity: 1, unit_price: 1395 },
    { id: 6, order_id: 5, product_id: 3, quantity: 2, unit_price: 749 },
  ],
}

/** Table name back to the model that owns it. */
export const TABLES: ReadonlyMap<string, ModelName> = new Map(
  Object.values(MODELS).map((meta) => [meta.table, meta.name]),
)

/** The model a relation points at, and the column that carries the link. */
export function relation(model: ModelName, name: string): ForeignKey | undefined {
  return MODELS[model].foreignKeys[name]
}

/** A reverse accessor: `order.items`, declared by `related_name` on the child. */
export interface ReverseRelation {
  /** The Django field on the child, for messages like 'Product.category'. */
  readonly field?: string
  /** What Django does to the child when the parent goes. */
  readonly onDelete?: OnDelete
  /** The accessor name on the parent — `items`. */
  readonly name: string
  /** The model on the many side — `OrderItem`. */
  readonly model: ModelName
  /** The column on that model pointing back — `order_id`. */
  readonly column: string
}

/**
 * Every reverse accessor a model has.
 *
 * Nothing on `Order` declares `items`. It exists because `OrderItem.order`
 * says `related_name="items"`, and the app registry wires it up the other way
 * at import time. Deriving it here rather than declaring it keeps the one
 * schema honest: a reverse relation cannot exist without its forward half.
 */
export function reverseRelations(model: ModelName): readonly ReverseRelation[] {
  const relations: ReverseRelation[] = []
  for (const meta of Object.values(MODELS)) {
    for (const field of meta.fieldDefs) {
      if (field.to === model && field.relatedName) {
        relations.push({
          name: field.relatedName,
          model: meta.name,
          column: `${field.name}_id`,
          field: field.name,
          onDelete: field.onDelete ?? 'CASCADE',
        })
      }
    }
  }
  return relations
}

export function reverseRelation(
  model: ModelName,
  name: string,
): ReverseRelation | undefined {
  return reverseRelations(model).find((relation) => relation.name === name)
}

/**
 * Every row that points at this model, whether or not it has a related_name.
 *
 * `Collector.collect()` has to find all of them — an anonymous foreign key
 * still cascades or still protects. `reverseRelations` only lists the ones
 * with an accessor, which is a different question.
 */
export function incomingRelations(
  model: ModelName,
): readonly { model: ModelName; field: string; column: string; onDelete: OnDelete }[] {
  const incoming: { model: ModelName; field: string; column: string; onDelete: OnDelete }[] = []
  for (const meta of Object.values(MODELS)) {
    for (const field of meta.fieldDefs) {
      if (field.to === model) {
        incoming.push({
          model: meta.name,
          field: field.name,
          column: `${field.name}_id`,
          onDelete: field.onDelete ?? 'CASCADE',
        })
      }
    }
  }
  return incoming
}
