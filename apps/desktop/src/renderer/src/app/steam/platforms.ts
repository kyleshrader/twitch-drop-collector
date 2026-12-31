// Where Steam's games have a category, for the rows in view: each name is asked once while the
// app runs, a few at a time. Never all of them at once.
import { MAX_PLATFORM_LOOKUPS, type GamePlatforms } from '@tdc/ipc-contract'
import { useEffect, useRef, useState } from 'react'
import { invoke } from '../../ipc'

/** By name; an empty entry is still on its way. */
const cache = new Map<string, Omit<GamePlatforms, 'game'>>()
const listeners = new Set<() => void>()
const WAIT_MS = 150

export function batches(names: readonly string[]): string[][] {
  const all: string[][] = []
  for (let i = 0; i < names.length; i += MAX_PLATFORM_LOOKUPS) {
    all.push(names.slice(i, i + MAX_PLATFORM_LOOKUPS))
  }
  return all
}

/**
 * Asks about the names not asked yet. A name that couldn't be answered is added to `failed`
 * and forgotten, so the window asks again only when it's opened again.
 */
export async function askPlatforms(
  names: readonly string[],
  failed: Set<string>,
  ask: (games: string[]) => Promise<GamePlatforms[]>
): Promise<void> {
  const wanted = [...new Set(names)].filter((n) => !cache.has(n) && !failed.has(n))
  for (const name of wanted) cache.set(name, {})
  await Promise.all(
    batches(wanted).map(async (games) => {
      const answers = await ask(games).catch(() => [])
      const found = new Map(answers.map((a) => [a.game, a]))
      for (const name of games) {
        const { twitch, kick } = found.get(name) ?? {}
        if (twitch === undefined && kick === undefined) {
          cache.delete(name)
          failed.add(name)
        } else {
          cache.set(name, {
            ...(twitch === undefined ? {} : { twitch }),
            ...(kick === undefined ? {} : { kick })
          })
        }
      }
      listeners.forEach((changed) => changed())
    })
  )
}

/** What's known about these games' platforms; asks once the rows in view settle. */
export function usePlatforms(
  names: readonly string[]
): (name: string) => Omit<GamePlatforms, 'game'> | undefined {
  const [, setVersion] = useState(0)
  const failed = useRef(new Set<string>())
  useEffect(() => {
    const changed = (): void => setVersion((v) => v + 1)
    listeners.add(changed)
    return () => void listeners.delete(changed)
  }, [])
  const wanted = JSON.stringify(names)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void askPlatforms(JSON.parse(wanted) as string[], failed.current, (games) =>
        invoke('steam:platforms', { games })
      )
    }, WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [wanted])
  return (name) => cache.get(name)
}
