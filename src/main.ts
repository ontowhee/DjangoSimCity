import { DEFAULT_THEME, installDebugSurface, markReady } from './core'
import { prefersReducedMotion } from './core/motion'
import type { ThemeMode } from './core/theme'
import type { TraceState } from './core/types'
import {
  createBootAnimation,
  createLabels,
  createLod,
  createMote,
  createPicker,
  createViewer,
} from './engine'
import { createTracePlayer, lookupScenario, stopIndex, traceRequest } from './sim'
import {
  createAnatomy,
  createGroundTruthPanel,
  createInspector,
  createModeBar,
  type ModeBar,
  createPalette,
  createTimeline,
  createTour,
  createTranscript,
} from './ui'
import {
  CAMERA_SPINE,
  DISTRICTS,
  applySkyTheme,
  applyTheme,
  createAnimators,
  createCity,
  framingFor,
} from './world'

/** The canonical trace: a product page, the simplest complete journey. */
const trace = traceRequest('GET', '/p/aeron-chair/')

/**
 * Opens paused, part-way along the Boulevard, so the city explains itself
 * before anything moves — and so screenshots are deterministic.
 */
const OPENING_STAGE = 4

let player = createTracePlayer(trace)

// Always in the DOM, for screen readers and for browsers without a GPU.
const transcript = createTranscript(document.body)
let timeline = createTimeline(document.body, player)
const anatomy = createAnatomy(document.body)

const scene = createCity(DEFAULT_THEME)

function mount(): void {
  // Opens on the Boulevard, not the whole city: the request pipeline is the
  // thing this exists to explain.
  // The opening theme is settled before the viewer exists, because the lighting
  // rig and the tone-mapping operator are built per mode rather than swapped in
  // afterwards — see SPEC.md §4.2.
  // Both modes are nameable. This used to accept only ?theme=day, which was fine
  // while night was the default and became a one-way door the moment it was not.
  const requested = new URLSearchParams(location.search).get('theme')
  const opening: ThemeMode =
    requested === 'day' || requested === 'night' ? requested : DEFAULT_THEME
  const requestedTier = new URLSearchParams(location.search).get('quality')
  const viewer = createViewer(
    scene,
    document.body,
    CAMERA_SPINE,
    opening,
    requestedTier === 'plain' || requestedTier === 'full' ? requestedTier : undefined,
  )

  let theme: ThemeMode = opening
  const mote = createMote(theme)
  scene.add(mote.object)

  const labels = createLabels(scene, document.body)
  const inspector = createInspector(document.body)
  createGroundTruthPanel(document.body)

  /** Swaps what the city is showing — a request, or a scenario. */
  const setTrace = (next: TraceState, startPlaying: boolean): void => {
    timeline.dispose()
    player = createTracePlayer(next)
    timeline = createTimeline(document.body, player)
    // Autoplay is motion. Someone who asked for less of it gets the trace
    // held still, to step through at their own pace.
    if (startPlaying && !prefersReducedMotion()) player.play()
    if (window.DJANGOSIMCITY) window.DJANGOSIMCITY.player = player
  }

  createPicker(scene, viewer.camera, viewer.renderer.domElement, (id) =>
    inspector.show(id),
  )

  createPalette(document.body, (entry) => {
    inspector.show(entry.id)
    viewer.rig.flyTo(framingFor(DISTRICTS[entry.district]))

    // Scenarios are things to run, not places to look at.
    const scenario = lookupScenario(entry.id)
    if (scenario) setTrace(scenario.build(), true)
  })

  const boot = createBootAnimation(scene)
  boot.finish()

  const tour = createTour(document.body, {
    goTo(chapter) {
      viewer.rig.flyTo(framingFor(DISTRICTS[chapter.district]))
      inspector.show(chapter.district)
    },
    stopAt(chapter) {
      // A chapter names a moment; the trace engine supplies it.
      boot.finish()
      if (player.state().stages !== trace.stages) setTrace(trace, false)
      const index = stopIndex(chapter, player.state())
      if (index >= 0) player.seek(index)
    },
    boot(chapter) {
      if (chapter.stop.kind === 'boot') boot.runTo(chapter.stop.step)
    },
  })

  // Buildings that react to the request standing in them. applyTheme paints
  // by userData.token, so an animated material would be repainted flat on a
  // theme change; the animators are told the mode and repaint themselves.
  const animators = createAnimators(scene)

  // Declared before setTheme so the fan-out can reach it, and created after, so
  // the buttons can start lit on whichever mode the URL asked for.
  let modebar: ModeBar | undefined

  const setTheme = (mode: ThemeMode): void => {
    theme = mode
    applyTheme(scene, mode)
    // The light the city is seen under, not just the paint on it.
    viewer.setTheme(mode)
    applySkyTheme(scene, mode)
    mote.setTheme(mode)
    for (const animator of animators.all()) animator.setTheme(mode)
    document.documentElement.dataset.theme = mode
    // So the D key and the buttons can never disagree about which mode is on.
    modebar?.syncTheme(mode)
  }

  modebar = createModeBar(document.body, viewer.rig, {
    current: () => theme,
    set: setTheme,
  })
  setTheme(opening)

  window.addEventListener('keydown', (event) => {
    if (event.key === 'd' || event.key === 'D') {
      setTheme(theme === 'night' ? 'day' : 'night')
    }
  })

  player.seek(OPENING_STAGE)

  // Collected after the city is built, so it sees every detail mesh.
  const lod = createLod(scene)

  viewer.onFrame((delta) => {
    boot.update(delta)
    player.advance(delta)
    mote.update(player)
    for (const animator of animators.all()) animator.update(player)
    lod.update(viewer.camera)
    timeline.sync(player)
    anatomy.sync(player)
    transcript.sync(player)
    labels.render(scene, viewer.camera)
  })
  viewer.onResize((width, height) => labels.resize(width, height))

  installDebugSurface({
    tour,
    boot,
    scene,
    camera: viewer.camera,
    renderer: viewer.renderer,
    player,
    trace,
    rig: viewer.rig,
    setTheme,
    tier: viewer.tier,
    passNames: () => viewer.passNames(),
    labelsShown: () => labels.visibleCount(),
    detailShown: () => lod.detailShown(),
    runScenario(id) {
      const scenario = lookupScenario(id)
      if (!scenario) return false
      inspector.show(id)
      viewer.rig.flyTo(framingFor(DISTRICTS[scenario.district ?? 'orm-district']))
      setTrace(scenario.build(), true)
      return true
    },
  })
}

try {
  mount()
} catch (error) {
  // Without WebGL there is no city — but there is still a trace, and the
  // trace is the thing worth understanding. Fall back to it, not to nothing.
  document.documentElement.classList.add('no-webgl')
  transcript.reveal(
    `This browser could not start WebGL, so the city cannot be drawn (${(error as Error).message}). The full request trace is below.`,
  )
  player.seek(OPENING_STAGE)
  transcript.sync(player)
  timeline.sync(player)
}

// Two frames: one to draw, one to prove the loop is turning.
requestAnimationFrame(() => requestAnimationFrame(markReady))
