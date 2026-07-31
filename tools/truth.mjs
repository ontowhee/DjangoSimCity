#!/usr/bin/env node
/**
 * Runs the Ground Truth panel for real.
 *
 * Downloads a Python distribution and a Django wheel, so it is kept out of
 * `probe.mjs` and out of CI's default path — but it is the check that decides
 * whether this whole project is telling the truth.
 *
 * Shares the browser lock.
 *
 *   node tools/truth.mjs
 */
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { build, preview } from 'vite'
import { ROOT, acquireLock, releaseLock } from './lock.mjs'

async function run() {
  await build({ root: ROOT, logLevel: 'error' })
  const server = await preview({ root: ROOT, preview: { port: 0 } })
  const url = server.resolvedUrls?.local?.[0]
  if (!url) throw new Error('Preview server did not report a URL')

  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
    await page.goto(url, { waitUntil: 'load' })
    await page.waitForFunction(() => window.DJANGOSIMCITY?.ready === true)

    console.log('Running real Django in the browser — this downloads Python…')
    await page.click('.truth .btn--play')

    await page.waitForFunction(
      () => {
        const state = document.querySelector('.truth__status')?.dataset.state
        return state === 'match' || state === 'differs' || state === 'error'
      },
      null,
      { timeout: 300_000 },
    )

    const state = await page.getAttribute('.truth__status', 'data-state')
    const status = await page.textContent('.truth__status')
    console.log(`\n${status}`)

    // The recording in observability/recorded.ts comes from here. Print it so
    // refreshing the fixture is a copy from a real run, never a rewrite.
    const captured = await page.evaluate(() => window.DJANGOSIMCITY?.groundTruth ?? null)
    if (captured && process.argv.includes('--capture')) {
      console.log('\n--- captured ground truth ---')
      console.log(JSON.stringify(captured, null, 2))
    }

    await page.screenshot({ path: resolve(ROOT, 'shots/ground-truth.png') })

    if (state !== 'match') {
      console.error('\nThe city disagrees with Django. That is a bug in the city.')
      process.exitCode = 1
      return
    }
    console.log('\nThe model matches real Django.')
  } finally {
    await browser.close()
    await server.close()
  }
}

await acquireLock()
try {
  await run()
} finally {
  await releaseLock()
}
