#!/usr/bin/env node
/**
 * Visual verification for DjangoSimCity.
 *
 * A successful build is not evidence that anything looks right — CLAUDE.md
 * requires visual changes to be checked against a real rendered frame.
 *
 * NO PARALLEL BROWSERS. Concurrent headless GPU contexts exhaust memory and
 * fail in confusing ways, so a lock file admits exactly one shoot at a time.
 *
 *   node tools/shoot.mjs [--out=shots/city.png] [--width=1600] [--height=900]
 *                        [--wait=30000] [--query=theme=day]
 *
 * Arguments are `--key=value`; a space instead of `=` silently yields undefined.
 *
 * `--query` is appended to the URL, which is how the two lighting regimes get
 * screenshotted. SPEC.md §4.2 defines day and night as genuinely different
 * pipelines, so a tool that can only photograph one of them cannot verify them.
 */
import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { chromium } from 'playwright'
import { build, preview } from 'vite'
import { ROOT, acquireLock, releaseLock } from './lock.mjs'


function parseArgs(argv) {
  const args = {
    out: 'shots/city.png',
    width: 1600,
    height: 900,
    wait: 30_000,
    query: '',
    // `--look=ex,ey,ez,tx,ty,tz` frames a specific district. Small geometry —
    // form racks, join graphs — cannot be judged from the opening overview, and
    // CLAUDE.md requires visible work to be reviewed at the scale a reader meets.
    look: '',
    scenario: '',
    // `--seek=QuerySet._fetch_all` or `--seek=12`. Several shapes only exist once
    // the request has reached them, so the opening stage cannot photograph them.
    seek: '',
  }
  for (const arg of argv) {
    // Split on the *first* = only: --query=theme=day is one key and one value.
    const body = arg.replace(/^--/, '')
    const split = body.indexOf('=')
    const key = split < 0 ? body : body.slice(0, split)
    const value = split < 0 ? undefined : body.slice(split + 1)
    if (value === undefined) {
      throw new Error(`--${key} needs a value as --${key}=… , not a space`)
    }
    if (key === 'out') args.out = value
    else if (key === 'width') args.width = Number(value)
    else if (key === 'height') args.height = Number(value)
    else if (key === 'wait') args.wait = Number(value)
    else if (key === 'query') args.query = value
    else if (key === 'look') args.look = value
    else if (key === 'scenario') args.scenario = value
    else if (key === 'seek') args.seek = value
    else throw new Error(`unknown argument --${key}`)
  }
  return args
}


async function shoot(args) {
  console.log('Building…')
  await build({ root: ROOT, logLevel: 'warn' })

  const server = await preview({ root: ROOT, preview: { port: 0 } })
  const url = server.resolvedUrls?.local?.[0]
  if (!url) throw new Error('Preview server did not report a URL')

  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({
      viewport: { width: args.width, height: args.height },
      deviceScaleFactor: 1,
    })

    const failures = []
    page.on('pageerror', (error) => failures.push(String(error)))
    page.on('console', (message) => {
      if (message.type() === 'error') failures.push(message.text())
    })

    const target = args.query ? `${url}?${args.query}` : url
    console.log(`Loading ${target}`)
    await page.goto(target, { waitUntil: 'load' })

    // Wait on a real signal, never on a sleep.
    await page.waitForFunction(() => window.DJANGOSIMCITY?.ready === true, null, {
      timeout: args.wait,
    })

    if (args.scenario) {
      const ran = await page.evaluate(
        (id) => window.DJANGOSIMCITY.runScenario(id),
        args.scenario,
      )
      if (!ran) throw new Error(`unknown scenario: ${args.scenario}`)
      await page.waitForTimeout(1500)
    }

    if (args.seek) {
      const index = await page.evaluate((wanted) => {
        const { player } = window.DJANGOSIMCITY
        const stages = player.state().stages
        const at = /^\d+$/.test(wanted)
          ? Number(wanted)
          : stages.findIndex((stage) => stage.symbol === wanted)
        if (at < 0 || at >= stages.length) return -1
        player.pause()
        player.seek(at)
        return at
      }, args.seek)
      if (index < 0) throw new Error(`no such stage: ${args.seek}`)
      // Two frames so the animators have run against the new position.
      await page.waitForTimeout(300)
    }

    if (args.look) {
      const numbers = args.look.split(',').map(Number)
      if (numbers.length !== 6 || numbers.some(Number.isNaN)) {
        throw new Error('--look needs six numbers: ex,ey,ez,tx,ty,tz')
      }
      await page.evaluate((view) => {
        const { rig } = window.DJANGOSIMCITY
        const [ex, ey, ez, tx, ty, tz] = view
        rig.flyTo({ position: { x: ex, y: ey, z: ez }, target: { x: tx, y: ty, z: tz } })
      }, numbers)
      // Long enough for flyTo's 0.8 s ease to settle before the shutter.
      await page.waitForTimeout(1500)
    }

    // A black PNG from a dead WebGL context is worse than a crash: it looks
    // like a rendering bug. Prove frames were actually drawn.
    const frames = await page.evaluate(
      () => window.DJANGOSIMCITY?.renderer.info.render.frame ?? 0,
    )
    if (frames < 1) throw new Error('Renderer drew no frames — WebGL unavailable?')

    const outPath = resolve(ROOT, args.out)
    await mkdir(dirname(outPath), { recursive: true })
    await page.screenshot({ path: outPath })

    if (failures.length > 0) {
      console.warn(`\nPage reported ${failures.length} error(s):`)
      for (const failure of failures) console.warn(`  ${failure}`)
    }

    console.log(`\nWrote ${args.out} (${frames} frames drawn)`)
    return outPath
  } finally {
    await browser.close()
    await server.close()
  }
}

const args = parseArgs(process.argv.slice(2))
await acquireLock()
try {
  await shoot(args)
} finally {
  await releaseLock()
}
