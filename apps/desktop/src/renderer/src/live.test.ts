import type { SettingsView } from '@tdc/ipc-contract'
import { MutationObserver, QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { SAVING_SETTINGS_KEY, SETTINGS_KEY, settingsPushed, settingsSaved } from './live'

// Only what tells two apart; nothing here reads the rest.
const themed = (theme: 'light' | 'dark'): SettingsView => ({ general: { theme } }) as SettingsView

describe('settings pushed by main', () => {
  it('are shown at once when this window isn’t saving', () => {
    const client = new QueryClient()
    settingsPushed(client, themed('light'))
    expect(client.getQueryData(SETTINGS_KEY)).toEqual(themed('light'))
  })

  it('wait for this window’s save, so they can’t undo what it already shows', async () => {
    const client = new QueryClient()
    client.setQueryData(SETTINGS_KEY, themed('dark'))
    let answer = (): void => {}
    const save = new MutationObserver(client, {
      mutationKey: SAVING_SETTINGS_KEY,
      mutationFn: () => new Promise<void>((resolve) => (answer = resolve)),
      onSettled: () => settingsSaved(client)
    })
    const saved = save.mutate()
    await Promise.resolve()

    // Older than what this window shows.
    settingsPushed(client, themed('light'))
    expect(client.getQueryData(SETTINGS_KEY)).toEqual(themed('dark'))
    // The latest from main, which has the save in it.
    settingsPushed(client, themed('dark'))
    answer()
    await saved
    expect(client.getQueryData(SETTINGS_KEY)).toEqual(themed('dark'))
  })
})
