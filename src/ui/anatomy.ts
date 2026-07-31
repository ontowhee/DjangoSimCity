import type { OrmSnapshot } from '../core/types'
import type { TracePlayer } from '../sim/player'

/**
 * Query Anatomy — the instrument for what geometry cannot state exactly.
 *
 * A join is a relationship between two tables on two columns. A box standing
 * on the ground cannot say which two, or on which columns, or whether it is
 * INNER. PGSimCity answers the same problem with a deliberately 2D anatomy
 * overlay beside its 3D storage; this is ours.
 *
 * It reads `TraceStage.orm` and nothing else — no `sim` internals, no live
 * QuerySet. The view model below is pure so it can be tested without a DOM;
 * `npm run probe` checks that it is rendered and reachable.
 */

export interface AnatomyRow {
  readonly label: string
  readonly value: string
}

export interface AnatomySection {
  readonly id: 'query' | 'sql' | 'ledger'
  readonly title: string
  /** What this is, and what it is not. Never omitted. */
  readonly caption: string
  readonly rows: readonly AnatomyRow[]
}

/** ①②③… so a reader can pair a placeholder with the value that fills it. */
const MARKS = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩'] as const

const joinLabel = (join: OrmSnapshot['aliases'][number]['join']): string =>
  join === 'BASE' ? 'base table' : join === 'INNER' ? 'INNER JOIN' : 'LEFT OUTER JOIN'

export function anatomyView(orm: OrmSnapshot): readonly AnatomySection[] {
  const aliases: AnatomyRow[] = orm.aliases.map((alias) => ({
    label: alias.alias,
    value: `${alias.table} · ${joinLabel(alias.join)}`,
  }))

  const params: AnatomyRow[] =
    orm.params.length === 0
      ? [{ label: 'params', value: '() — nothing to send' }]
      : orm.params.map((value, index) => ({
          label: `%s ${MARKS[index] ?? String(index + 1)}`,
          value,
        }))

  return [
    {
      id: 'query',
      title: 'Query.alias_map',
      caption:
        'One entry per table the query touches. The first use of a table is aliased to the table’s own name; a second use of the same table becomes T2.',
      rows: aliases,
    },
    {
      id: 'sql',
      title: 'SQLCompiler.as_sql()',
      caption:
        'Two lanes, and they never meet. as_sql() returns (sql, params), and the values travel beside the statement rather than inside it — that separation is what makes Django resistant to SQL injection.',
      rows: [{ label: 'sql', value: orm.sql }, ...params],
    },
    {
      id: 'ledger',
      title: 'connection.queries',
      caption:
        'The modelled query, not a capture of one that ran. The ledger only fills at all because DEBUG is True; in production it stays empty.',
      rows: [
        { label: 'compiler', value: orm.compiler },
        {
          label: '_result_cache',
          value:
            orm.resultCache === null
              ? 'None'
              : `${orm.resultCache} row${orm.resultCache === 1 ? '' : 's'}`,
        },
        { label: 'queries so far', value: String(orm.queries) },
      ],
    },
  ]
}

export interface Anatomy {
  sync(player: TracePlayer): void
  dispose(): void
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/**
 * The panel itself. Shown only while the request is standing somewhere that
 * has a query, and hidden the rest of the time — an instrument with nothing
 * to measure is clutter.
 */
export function createAnatomy(container: HTMLElement): Anatomy {
  const root = el('aside', 'anatomy')
  root.hidden = true
  root.setAttribute('aria-label', 'Query anatomy')

  const heading = el('h2', 'anatomy__heading', 'Query anatomy')
  const body = el('div', 'anatomy__body')
  root.append(heading, body)
  container.appendChild(root)

  let shown: string | null = null

  return {
    sync(player) {
      const stage = player.currentStage()
      const orm = stage?.orm

      if (!orm) {
        root.hidden = true
        shown = null
        return
      }

      // Rebuilt only when the stage changes, not every frame.
      const key = `${stage?.id ?? ''}`
      if (key === shown) return
      shown = key

      root.hidden = false
      body.replaceChildren()

      for (const section of anatomyView(orm)) {
        const block = el('section', `anatomy__section anatomy__section--${section.id}`)
        block.append(
          el('h3', 'anatomy__title', section.title),
          el('p', 'anatomy__caption', section.caption),
        )

        const list = el('dl', 'anatomy__rows')
        for (const row of section.rows) {
          list.append(
            el('dt', 'anatomy__label', row.label),
            el('dd', 'anatomy__value', row.value),
          )
        }
        block.append(list)
        body.append(block)
      }
    },

    dispose() {
      root.remove()
    },
  }
}
