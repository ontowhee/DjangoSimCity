#!/usr/bin/env node
/**
 * Interaction verification for DjangoSimCity.
 *
 * `shoot.mjs` proves the city renders; this proves it responds. A screenshot
 * cannot tell you whether the palette finds anything, whether clicking a post
 * selects its arch, or whether typing in a search box quietly drives the
 * transport instead. Those are the failures worth catching.
 *
 * Shares the shoot lock: no parallel browsers.
 *
 *   node tools/probe.mjs
 */
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { build, preview } from 'vite'
import { ROOT, acquireLock, releaseLock } from './lock.mjs'

async function probe() {
  await build({ root: ROOT, logLevel: 'error' })
  const server = await preview({ root: ROOT, preview: { port: 0 } })
  const url = server.resolvedUrls?.local?.[0]
  if (!url) throw new Error('Preview server did not report a URL')

  const browser = await chromium.launch()
  const checks = []
  const check = (name, actual, expected) => {
    const ok =
      typeof expected === 'function' ? expected(actual) : actual === expected
    checks.push({ name, ok, actual })
  }

  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
    const errors = []
    page.on('pageerror', (error) => errors.push(String(error)))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })

    await page.goto(url, { waitUntil: 'load' })
    await page.waitForFunction(() => window.DJANGOSIMCITY?.ready === true)

    // The palette finds a district by the class name someone just read in a
    // traceback, not by a district name they have never heard of.
    await page.keyboard.press('/')
    check('palette opens on /', await page.isVisible('.palette'), true)
    await page.fill('.palette__input', 'URLResolver')
    check(
      'searching a Django symbol finds its district',
      await page.textContent('.palette__result .palette__name'),
      'Resolver Junction',
    )

    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    check('choosing closes the palette', await page.isVisible('.palette'), false)
    check(
      'choosing opens the inspector',
      await page.textContent('.inspector__name'),
      'Resolver Junction',
    )
    check(
      'the inspector cites real source',
      await page.textContent('.inspector__module'),
      'django/urls/resolvers.py',
    )
    check(
      'the camera travels to what was chosen',
      await page.evaluate(() => Math.round(window.DJANGOSIMCITY.camera.position.x)),
      (x) => Math.abs(x - 104) < 30,
    )

    // Clicking resolves to the nearest thing worth naming.
    await page.evaluate(() => window.DJANGOSIMCITY.rig.setMode('orbit'))
    await page.mouse.click(800, 450)
    await page.waitForTimeout(200)
    check('clicking a building selects something', await page.isVisible('.inspector'), true)
    check(
      'the selection has a name',
      await page.textContent('.inspector__name'),
      (name) => Boolean(name && name.length > 0),
    )

    await page.keyboard.press('f')
    check('f switches to fly', await page.evaluate(() => window.DJANGOSIMCITY.rig.mode()), 'fly')
    await page.keyboard.press('o')
    check('o switches to orbit', await page.evaluate(() => window.DJANGOSIMCITY.rig.mode()), 'orbit')

    // Typing in a search box must not scrub the trace behind it.
    await page.keyboard.press('/')
    const before = await page.evaluate(() => window.DJANGOSIMCITY.player.state().activeIndex)
    await page.fill('.palette__input', 'w')
    await page.keyboard.press('ArrowRight')
    const after = await page.evaluate(() => window.DJANGOSIMCITY.player.state().activeIndex)
    check('typing does not drive the transport', after, before)
    await page.keyboard.press('Escape')

    // Scenarios are things to run: choosing one must swap what plays.
    await page.keyboard.press('/')
    await page.fill('.palette__input', 'N+1')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    check(
      'choosing a scenario swaps the trace',
      await page.textContent('.panel__method'),
      'SCENARIO',
    )
    check(
      'the N+1 scenario reports its query count',
      await page.textContent('.panel__path'),
      (text) => text.includes('6 queries'),
    )

    // A failure scenario must be reachable and must show its verdict.
    await page.keyboard.press('/')
    await page.fill('.palette__input', 'migration you forgot')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    check(
      'a failure scenario is reachable from the palette',
      await page.textContent('.panel__path'),
      (text) => text.includes('unapplied'),
    )

    // The tour must run start to finish: every chapter narrated, no stuck
    // camera, and the boot animation actually hiding what does not exist yet.
    await page.keyboard.press('t')
    check('T starts the tour', await page.isVisible('.tour'), true)
    check(
      'the ORM District is dark before models are imported',
      await page.evaluate(
        () => window.DJANGOSIMCITY.scene.getObjectByName('orm-district').visible,
      ),
      false,
    )

    const chapters = []
    let cameras = []
    for (let index = 0; ; index += 1) {
      const narration = await page.textContent('.tour__narration')
      const title = await page.textContent('.tour__title')
      chapters.push({ title, length: narration?.length ?? 0 })
      cameras.push(
        await page.evaluate(() => Math.round(window.DJANGOSIMCITY.camera.position.x)),
      )
      const label = await page.textContent('.tour .btn--play')
      await page.click('.tour .btn--play')
      await page.waitForTimeout(120)
      if (label === 'done' || index > 30) break
    }

    check('the tour has ten chapters', chapters.length, 10)
    check(
      'every chapter is narrated',
      chapters.every((chapter) => chapter.length > 80),
      true,
    )
    check(
      'every chapter has a title',
      chapters.every((chapter) => (chapter.title?.length ?? 0) > 3),
      true,
    )
    check(
      'the camera does not sit still through the tour',
      new Set(cameras).size,
      (count) => count > 3,
    )
    check('finishing the tour closes it', await page.isVisible('.tour'), false)
    check(
      'the city is whole again afterwards',
      await page.evaluate(
        () => window.DJANGOSIMCITY.scene.getObjectByName('orm-district').visible,
      ),
      true,
    )

    // The city must not depend on the ground-truth panel in any way.
    const blocked = await browser.newPage({ viewport: { width: 1200, height: 800 } })
    await blocked.route('**cdn.jsdelivr.net**', (route) => route.abort())
    const blockedErrors = []
    blocked.on('pageerror', (e) => blockedErrors.push(String(e)))
    await blocked.goto(url, { waitUntil: 'load' })
    await blocked.waitForFunction(() => window.DJANGOSIMCITY?.ready === true)
    // The ground truth panel's headline claim, checked in the DOM.
    check(
      'the ground truth panel offers a SQL comparison',
      await page.textContent('.truth__blurb'),
      (text) => text.includes('compiled SQL'),
    )

    check('the city loads with Pyodide blocked', true, true)
    check(
      'and still renders frames',
      await blocked.evaluate(() => window.DJANGOSIMCITY.renderer.info.render.frame > 0),
      true,
    )
    await blocked.click('.truth .btn--play')
    await blocked.waitForTimeout(1500)
    check(
      'and says so rather than breaking',
      await blocked.textContent('.truth__status'),
      (text) => text.includes('Could not run Django'),
    )
    check('no errors escape into the page', blockedErrors.length, 0)
    await blocked.close()
    // Opening a second page took focus from the first; keyboard input goes
    // to the focused page, so take it back before pressing anything else.
    await page.bringToFront()

    // Query anatomy: the 2D instrument for what geometry cannot state. It
    // shows only where there is a query, and the two lanes must stay apart.
    await page.evaluate(() => {
      const player = window.DJANGOSIMCITY.player
      const index = player.state().stages.findIndex((s) => s.symbol === 'SQLCompiler.as_sql')
      player.seek(index)
    })
    await page.waitForTimeout(300)
    check('the anatomy panel opens where there is a query', await page.isVisible('.anatomy'), true)
    check(
      'it names the tables the query touches',
      await page.textContent('.anatomy__section--query'),
      (text) => text.includes('store_product'),
    )
    const anatomySql = await page.textContent('.anatomy__section--sql')
    check('it shows the statement with placeholders', anatomySql, (t) => t.includes('%s'))
    check(
      'and never lets a parameter into the statement lane',
      await page.textContent('.anatomy__section--sql .anatomy__value'),
      (text) => !text.includes('aeron-chair'),
    )

    await page.evaluate(() => {
      const player = window.DJANGOSIMCITY.player
      const index = player.state().stages.findIndex((s) => s.symbol === 'URLResolver.resolve')
      player.seek(index)
    })
    await page.waitForTimeout(300)
    check('and closes where there is not', await page.isVisible('.anatomy'), false)

    // The trace must be readable without a GPU, and without a mouse.
    await page.bringToFront()
    check(
      'the transcript lists every stage',
      await page.evaluate(() => document.querySelectorAll('.transcript__stage').length),
      (count) => count > 20,
    )
    check(
      'the transcript names real symbols',
      await page.textContent('.transcript__list'),
      (text) => text.includes('URLResolver.resolve') && text.includes('QuerySet._fetch_all'),
    )
    check(
      'the transcript marks where you are',
      await page.evaluate(
        () => document.querySelectorAll('.transcript__stage[aria-current]').length,
      ),
      1,
    )

    // Day mode is a recolour, not a rebuild.
    await page.evaluate(() => window.DJANGOSIMCITY.setTheme('day'))
    await page.waitForTimeout(120)
    check(
      'day mode repaints the city',
      await page.evaluate(() => window.DJANGOSIMCITY.scene.background.getHex()),
      0xeef2f0,
    )
    check(
      'and marks the document so the panels follow',
      await page.getAttribute('html', 'data-theme'),
      'day',
    )
    await page.evaluate(() => window.DJANGOSIMCITY.setTheme('night'))

    /*
     * The render pipeline, checked against its declared table.
     *
     * Vitest can only assert TIER_PASSES because a composer needs a GPU. This is
     * the other half: that the chain actually built matches what the table says.
     * Headless chromium rasterises in software and so auto-selects the plain
     * tier, which is why the full chain is requested explicitly on a second page.
     */
    check(
      'headless picks the composer-bypassing tier by itself',
      await page.evaluate(() => window.DJANGOSIMCITY.tier),
      'plain',
    )
    check(
      'and bypassing means no passes at all',
      await page.evaluate(() => window.DJANGOSIMCITY.passNames().length),
      0,
    )

    const composed = await browser.newPage({ viewport: { width: 900, height: 600 } })
    try {
      await composed.goto(`${url}?quality=full`, { waitUntil: 'load' })
      await composed.waitForFunction(() => window.DJANGOSIMCITY?.ready === true, null, {
        timeout: 120_000,
      })
      check(
        'the full tier builds the chain in the declared order',
        await composed.evaluate(() => window.DJANGOSIMCITY.passNames().join(' → ')),
        'RenderPass → GTAOPass → UnrealBloomPass → SMAAPass → OutputPass',
      )
      check(
        'and it draws frames rather than merely constructing',
        (await composed.evaluate(
          () => window.DJANGOSIMCITY.renderer.info.render.frame,
        )) > 0,
        true,
      )
    } finally {
      await composed.close()
    }

    /*
     * Labels and level of detail, both of which depend on where the camera is
     * and so cannot be asserted headlessly against a real CSS2D renderer.
     */
    const labelsNear = await page.evaluate(() => window.DJANGOSIMCITY.labelsShown())
    check('labels are drawn from the opening framing', labelsNear > 0, true)

    const far = await page.evaluate(async () => {
      const { camera } = window.DJANGOSIMCITY
      camera.position.set(0, 3000, 0)
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return {
        labels: window.DJANGOSIMCITY.labelsShown(),
        detail: window.DJANGOSIMCITY.detailShown(),
      }
    })
    check('and culled from far above the city', far.labels < labelsNear, true)
    check('detail geometry drops with altitude', far.detail, false)

    const back = await page.evaluate(async () => {
      const { camera, rig } = window.DJANGOSIMCITY
      camera.position.set(60, 12, 40)
      rig.flyTo?.({ position: { x: 60, y: 12, z: 40 }, target: { x: 68, y: 6, z: 0 } })
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return window.DJANGOSIMCITY.detailShown()
    })
    check('and comes back on the way down', back, true)

    /*
     * The theme control. Before this there was only the D key and a URL param,
     * hinted in 11px grey — which is not a control anyone finds.
     */
    check(
      'the theme toggle comes first in the bar',
      await page.$eval('.modebar', (bar) =>
        bar.firstElementChild.classList.contains('modebar__theme'),
      ),
      true,
    )
    check(
      'it offers the mode you are not in',
      await page.getAttribute('.modebar__theme', 'aria-label'),
      'Switch to day theme',
    )
    check(
      'and draws a sun to say so',
      await page.$eval('.modebar__theme svg', (svg) => svg.querySelectorAll('line').length),
      8,
    )

    await page.click('.modebar__theme')
    await page.waitForTimeout(150)
    check('clicking it switches the city', await page.getAttribute('html', 'data-theme'), 'day')
    check(
      'and the toggle now offers the way back',
      await page.getAttribute('.modebar__theme', 'aria-label'),
      'Switch to night theme',
    )
    check(
      'with a moon instead of a sun',
      await page.$eval('.modebar__theme svg', (svg) => svg.querySelectorAll('line').length),
      0,
    )

    // The key and the toggle must never disagree about which mode is on.
    await page.evaluate(() => window.DJANGOSIMCITY.setTheme('night'))
    await page.waitForTimeout(150)
    check(
      'the toggle follows a change made elsewhere',
      await page.getAttribute('.modebar__theme', 'aria-label'),
      'Switch to day theme',
    )

    /*
     * The invalid-form scenario, which is the only way the city shows the lesson
     * the racks exist for: two fields absent from cleaned_data, two error cards.
     */
    await page.keyboard.press('/')
    await page.fill('.palette__input', 'invalid form')
    await page.keyboard.press('Enter')
    // Longer than flyTo's 0.8 s ease: a shorter wait samples the camera in mid-air
    // and compares against wherever it happens to be passing.
    await page.waitForTimeout(1400)
    check(
      'the invalid-form scenario is reachable from the palette',
      await page.textContent('.panel__path'),
      (text) => text.includes('fields absent'),
    )
    check(
      'and looks at Validation Hall, not the ORM District',
      await page.evaluate(() => {
        // The rig's target, not the camera's position: a framing pulls the eye
        // back from its subject, so Validation Hall's framing leaves the eye
        // nearer the ORM District than the hall it is actually framing.
        const { rig, scene } = window.DJANGOSIMCITY
        const t = rig.target()
        const to = (name) => {
          const d = scene.getObjectByName(name)
          return Math.hypot(t.x - d.position.x, t.z - d.position.z)
        }
        return to('validation-hall') < to('orm-district')
      }),
      true,
    )

    check('no page errors', errors.length, 0)

    await mkdir(resolve(ROOT, 'shots'), { recursive: true })
    await page.screenshot({ path: resolve(ROOT, 'shots/explore.png') })

    // A tour frame, for looking at. Driven through the debug surface rather
    // than the keyboard, which depends on which page has focus.
    await page.evaluate(() => {
      window.DJANGOSIMCITY.tour.start()
      window.DJANGOSIMCITY.tour.next()
      window.DJANGOSIMCITY.tour.next()
    })
    await page.waitForTimeout(700)
    await page.screenshot({ path: resolve(ROOT, 'shots/tour.png') })

    for (const { name, ok, actual } of checks) {
      console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${ok ? '' : `  (got ${JSON.stringify(actual)})`}`)
    }
    if (errors.length > 0) for (const error of errors) console.error(`  ${error}`)

    const failed = checks.filter((entry) => !entry.ok).length
    console.log(`\n${checks.length - failed}/${checks.length} interaction checks passed`)
    if (failed > 0) process.exitCode = 1
  } finally {
    await browser.close()
    await server.close()
  }
}

await acquireLock()
try {
  await probe()
} finally {
  await releaseLock()
}
