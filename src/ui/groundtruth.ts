import {
  GROUND_TRUTH_PATH,
  diffGroundTruth,
  modeledFacts,
  summarise,
} from '../observability'

export interface GroundTruthPanel {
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
 * "Is any of this true?" — answered by running the real thing.
 *
 * Nothing is fetched until the button is pressed. Pyodide and the Django
 * wheel are tens of megabytes, so making this automatic would be a tax on
 * every visitor for a question most of them are not asking yet.
 */
export function createGroundTruthPanel(container: HTMLElement): GroundTruthPanel {
  const root = el('aside', 'truth')

  const title = el('div', 'truth__title', 'Ground truth')
  const blurb = el(
    'p',
    'truth__blurb',
    `Run real Django 6.0 in this tab, against the same models, and compare its compiled SQL with the city's — statement for statement. Downloads a Python runtime, only when you ask.`,
  )
  const run = el('button', 'btn btn--play', 'Run real Django')
  const status = el('div', 'truth__status')
  const results = el('dl', 'truth__results')

  root.append(title, blurb, run, status, results)
  container.appendChild(root)

  const onClick = async (): Promise<void> => {
    run.disabled = true
    results.replaceChildren()
    status.textContent = 'Starting…'
    status.dataset.state = 'busy'

    try {
      // Loaded here, and nowhere else: this import is the only thing keeping
      // Pyodide out of the main bundle.
      const { runGroundTruth } = await import('../observability/ground-truth')
      const real = await runGroundTruth((message) => {
        status.textContent = message
      })

      // Published so tools/truth.mjs can capture the recording from a real
      // run rather than anyone hand-writing what reality supposedly said.
      if (window.DJANGOSIMCITY) window.DJANGOSIMCITY.groundTruth = real

      const differences = diffGroundTruth(real, modeledFacts(GROUND_TRUTH_PATH))
      status.textContent = `Django ${real.version} · ${summarise(differences)}`
      status.dataset.state = differences.length === 0 ? 'match' : 'differs'

      if (differences.length === 0) {
        const views = Object.keys(real.compiled).sort()
        results.append(
          el('dt', 'truth__key', 'MIDDLEWARE'),
          el('dd', 'truth__value', `${real.middleware.length} entries, in order`),
          el('dt', 'truth__key', 'ResolverMatch'),
          el(
            'dd',
            'truth__value',
            `${real.urlName} · ${real.route} · ${JSON.stringify(real.kwargs)}`,
          ),
          // The strongest thing this panel can say. Not "the shapes agree" —
          // the exact strings SQLCompiler.as_sql() returned are identical.
          el('dt', 'truth__key', 'SQLCompiler.as_sql()'),
          el(
            'dd',
            'truth__value',
            `identical for ${views.length} view${views.length === 1 ? '' : 's'}: ${views.join(', ')}`,
          ),
          el('dt', 'truth__key', 'connection.queries'),
          el(
            'dd',
            'truth__value',
            real.queries.length === 1
              ? '1 query, as the city says'
              : `${real.queries.length} queries, as the city says`,
          ),
        )
      } else {
        for (const difference of differences) {
          results.append(
            el('dt', 'truth__key', difference.field),
            el(
              'dd',
              'truth__value',
              `city: ${difference.modeled}\nDjango: ${difference.real}`,
            ),
          )
        }
      }
    } catch (error) {
      // The city does not depend on this. Failing here changes nothing else.
      status.dataset.state = 'error'
      status.textContent = `Could not run Django here: ${(error as Error).message}`
    } finally {
      run.disabled = false
      run.textContent = 'Run again'
    }
  }

  run.addEventListener('click', () => void onClick())

  return {
    dispose() {
      run.removeEventListener('click', () => void onClick())
      root.remove()
    },
  }
}
