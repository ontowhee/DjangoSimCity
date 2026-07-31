import { open, readFile, rm } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const LOCK_PATH = resolve(ROOT, '.shoot.lock')
const STALE_LOCK_MS = 5 * 60 * 1000

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code === 'EPERM'
  }
}

/**
 * NO PARALLEL BROWSERS. Concurrent headless GPU contexts exhaust memory and
 * fail in confusing ways, so one lock guards every browser-driving tool.
 * Stale locks from crashed runs are reclaimed.
 */
export async function acquireLock() {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const handle = await open(LOCK_PATH, 'wx')
      await handle.writeFile(JSON.stringify({ pid: process.pid, at: Date.now() }))
      await handle.close()
      return
    } catch (error) {
      if (error.code !== 'EEXIST') throw error

      let holder
      try {
        holder = JSON.parse(await readFile(LOCK_PATH, 'utf8'))
      } catch {
        holder = null
      }

      const stale =
        !holder || Date.now() - holder.at > STALE_LOCK_MS || !isProcessAlive(holder.pid)

      if (!stale) {
        throw new Error(
          `Another browser tool is running (pid ${holder.pid}). ` +
            `Wait for it, or remove ${LOCK_PATH} if you are sure it is dead.`,
        )
      }

      console.warn(`Reclaiming stale lock from pid ${holder?.pid ?? '?'}`)
      await rm(LOCK_PATH, { force: true })
    }
  }
  throw new Error('Could not acquire the browser lock')
}

export async function releaseLock() {
  await rm(LOCK_PATH, { force: true })
}
