// The app's window: the top bar, the page, and collecting now along the bottom.
import '@fontsource-variable/inter'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { invoke } from '../ipc'
import { useSettings, useUpdates } from '../live'
import styles from './App.module.css'
import { useMiddleClickScroll } from './autoscroll'
import { ChecksPage } from './checks/ChecksPage'
import { CurrentAway } from './current-away'
import { useNow } from './data'
import { DropsPage } from './drops/DropsPage'
import { GroupsPage } from './groups/GroupsPage'
import { HistoryPage } from './history/HistoryPage'
import { useKeyboard } from './keyboard'
import { LibraryPage } from './library/LibraryPage'
import { NotesPage } from './notes/NotesPage'
import { NotesPopup } from './notes/NotesPopup'
import { NowBar } from './NowBar'
import { QuitQuestion } from './QuitQuestion'
import { navigate, useHistoryKeys, useRoute, type Route } from './router'
import { SettingsPage } from './settings/SettingsPage'
import { useSignedOutGate } from './signed-out/gate'
import { SignedOut } from './signed-out/SignedOut'
import { useSources } from './sources'
import { SteamAutoImport } from './steam/SteamAutoImport'
import { strings } from './strings'
import tokens from './tokens.module.css'
import { TopBar } from './TopBar'
import { GameMenuHost } from './ui/GameMenu'
import { useSheetMaker } from './ui/item-sheets'
import { MessageBar } from './ui/Message'

export function App(): ReactNode {
  // Kick's campaigns are public: they show before (or without) signing in there.
  useEffect(() => {
    void invoke('kick:open')
  }, [])
  const sources = useSources()
  const settings = useSettings()
  const updates = useUpdates()
  const route = useRoute()
  const now = useNow()
  useHistoryKeys()
  // From the mini player, the tray or a desktop notification.
  useEffect(
    () =>
      window.api.on('app:show', (show) => {
        if (show.page === 'drops') {
          navigate({ page: 'drops', ...(show.campaignId ? { target: show.campaignId } : {}) })
        } else if (show.page === 'linkToClaim') {
          navigate({ page: 'drops', target: 'link-to-claim' })
        } else if (show.page === 'game') {
          navigate({ page: 'library', gameId: `name:${show.game}` })
        } else navigate({ page: show.page })
      }),
    []
  )
  useKeyboard()
  useMiddleClickScroll(styles['autoscrollMarker'])
  useSheetMaker()
  const signedOut = useSignedOutGate(sources)
  // Every page scrolls in the same element: each one opens at its top.
  const scroller = useRef<HTMLElement>(null)
  const shown = route.page === 'library' ? `library/${route.gameId ?? ''}` : route.page
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0
  }, [shown])
  // Drops reports when its Current has scrolled out of view.
  const [currentAway, setCurrentAway] = useState(false)

  const theme = settings?.general.theme ?? 'system'
  const newPage = (r: Route): ReactNode => {
    if (!settings) return null
    if (r.page === 'drops') {
      return <DropsPage sources={sources} settings={settings} target={r.target} />
    }
    if (r.page === 'settings') return <SettingsPage settings={settings} sources={sources} />
    if (r.page === 'updateNotes') {
      return <NotesPage settings={settings} sources={sources} current={updates?.currentVersion} />
    }
    // New games is a page inside the Library: its sidebar stays.
    if (r.page === 'library' || r.page === 'newGames') {
      return <LibraryPage sources={sources} settings={settings} route={r} />
    }
    if (r.page === 'history') return <HistoryPage sources={sources} />
    if (r.page === 'priority') return <GroupsPage sources={sources} game={r.game} />
    if (r.page === 'twitchApi' || r.page === 'kickApi') {
      const platform = r.page === 'kickApi' ? 'kick' : 'twitch'
      return <ChecksPage platform={platform} issueId={r.issueId} settings={settings} />
    }
    return null
  }
  const bar =
    route.page === 'library' ||
    route.page === 'newGames' ||
    route.page === 'history' ||
    (route.page === 'drops' && currentAway)
  const frame = {
    className: `${tokens['root']} ${styles['shell']}`,
    'data-theme': theme,
    'data-testid': 'next-ui'
  }
  // Until both saved sessions have been looked at, neither Drops nor signing in is right.
  if (sources.some((s) => s.auth === undefined)) return <div {...frame} />
  if (signedOut.open) {
    return (
      <div {...frame}>
        <SignedOut
          sources={sources}
          onStart={() => {
            navigate({ page: 'drops' })
            signedOut.start()
          }}
        />
        <QuitQuestion />
        <MessageBar />
      </div>
    )
  }
  return (
    <div {...frame}>
      <TopBar route={route} sources={sources} now={now} />
      <main ref={scroller} className={styles['main']} aria-label={strings.brand}>
        <CurrentAway value={setCurrentAway}>{newPage(route)}</CurrentAway>
      </main>
      {settings && bar && (
        <NowBar sources={sources} settings={settings} slide={route.page === 'drops'} />
      )}
      <SteamAutoImport sources={sources} />
      {settings && updates && route.page === 'drops' && (
        <NotesPopup settings={settings} sources={sources} current={updates.currentVersion} />
      )}
      <GameMenuHost />
      <QuitQuestion />
      {/* Above the bottom bar when it shows. */}
      <MessageBar up={bar && sources.some((source) => source.present)} />
    </div>
  )
}
