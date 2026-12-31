// The app's window (docs/new-ui/ui-design.md). It reads live state from main and calls the typed
// IPC; styles are CSS modules.
import '@fontsource-variable/archivo'
import '@fontsource-variable/inter'
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { invoke } from '../ipc'
import { useApiIssues, useSettings, useUpdates } from '../live'
import { useMiddleClickScroll } from './autoscroll'
import { useNow } from './data'
import { UpNextPage } from './drops/UpNextPage'
import { useKeyboard } from './keyboard'
import { NotesPopup } from './notes/NotesPopup'
import { HistoryPage } from './pages/HistoryPage'
import { LibraryPage } from './pages/LibraryPage'
import { PriorityPage } from './pages/PriorityPage'
import { SettingsPage } from './pages/SettingsPage'
import { SignInPage } from './pages/SignInPage'
import { TwitchApiPage } from './pages/TwitchApiPage'
import { UpdateNotesPage } from './pages/UpdateNotesPage'
import { UpdatesPage } from './pages/UpdatesPage'
import { Players } from './Players'
import { useHistoryKeys, useRoute, type Route } from './router'
import { useSources } from './sources'
import { strings } from './strings'
import { TopBar } from './TopBar'
import ui from './ui.module.css'

const { app, main, autoscrollMarker } = ui

export function NextApp(): ReactNode {
  // Kick's campaigns are public: they show before (or without) signing in there.
  useEffect(() => {
    void invoke('kick:open')
  }, [])
  const sources = useSources()
  const settings = useSettings()
  const updates = useUpdates()
  const apiIssues = useApiIssues()
  const route = useRoute()
  const now = useNow()
  useHistoryKeys()
  useKeyboard()
  useMiddleClickScroll(autoscrollMarker)
  // Every page scrolls in the same element: each one opens at its top.
  const scroller = useRef<HTMLElement>(null)
  const shown = route.page === 'library' ? `library/${route.gameId ?? ''}` : route.page
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0
  }, [shown])

  const page = (r: Route): ReactNode => {
    if (!settings) return null
    if (r.page === 'settings') return <SettingsPage settings={settings} sources={sources} />
    if (r.page === 'updates') return <UpdatesPage updates={updates} />
    if (r.page === 'updateNotes') return <UpdateNotesPage current={updates?.currentVersion} />
    if (r.page === 'twitchApi') {
      return <TwitchApiPage issues={apiIssues} settings={settings} issueId={r.issueId} />
    }
    if (r.page === 'history') return <HistoryPage sources={sources} now={now} />
    if (r.page === 'priority') return <PriorityPage sources={sources} settings={settings} />
    if (r.page === 'library') {
      return (
        <LibraryPage
          sources={sources}
          settings={settings}
          gameId={r.gameId}
          group={r.group}
          view={r.view}
        />
      )
    }
    if (sources.every((s) => !s.signedIn)) return <SignInPage sources={sources} />
    return <UpNextPage sources={sources} settings={settings} target={r.target} />
  }

  return (
    <div className={app} data-testid="next-ui" data-theme={settings?.general.theme ?? 'system'}>
      <TopBar route={route} sources={sources} updates={updates} apiIssues={apiIssues} now={now} />
      <main ref={scroller} className={main} aria-label={strings.title}>
        {page(route)}
      </main>
      {settings && <Players sources={sources} settings={settings} />}
      {settings && updates && <NotesPopup settings={settings} current={updates.currentVersion} />}
    </div>
  )
}
