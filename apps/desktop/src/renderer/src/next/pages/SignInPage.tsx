// Neither platform signed in: what the app does, over covers of games with drops now. The
// sign-in buttons are in the players below.
import type { ReactNode } from 'react'
import { gameKey } from '@tdc/ipc-contract'
import { Cover } from '../parts'
import type { PlatformState } from '../sources'
import { strings } from '../strings'
import styles from './Pages.module.css'

const t = strings.signedOut
const { signIn, signInCovers, signInCover, signInText } = styles

const COVERS = 9

export function SignInPage(props: { sources: readonly PlatformState[] }): ReactNode {
  const covers = new Map<string, { game: string; url: string }>()
  for (const c of props.sources.flatMap((s) => s.miner?.campaigns ?? [])) {
    if (c.boxArtUrl) covers.set(gameKey(c.game), { game: c.game, url: c.boxArtUrl })
  }
  return (
    <div className={signIn}>
      {covers.size >= COVERS && (
        <div className={signInCovers} aria-hidden="true">
          {[...covers.values()].slice(0, COVERS).map(({ game, url }) => (
            <Cover key={game} game={game} url={url} size={signInCover} />
          ))}
        </div>
      )}
      <div className={signInText}>
        <h1>{t.heading}</h1>
        <p>{t.lead}</p>
      </div>
    </div>
  )
}
