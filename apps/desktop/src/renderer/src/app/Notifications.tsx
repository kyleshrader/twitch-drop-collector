// The list behind the bell (the design's App-Bell): each notification with what solves it.
import { useState, type ReactNode } from 'react'
import { barStrings } from './bar-strings'
import { useLists } from './data'
import { navigate } from './router'
import type { Notice, NoticeButton } from './notices'
import { useAddToGroup, type Notices } from './use-notices'
import styles from './TopBar.module.css'
import { Button } from './ui/Button'
import { Cover } from './ui/Cover'
import { Icon } from './ui/Icon'
import { MenuItem } from './ui/menu'
import { PlatformMark } from './ui/PlatformMark'
import { ProgressBar } from './ui/ProgressBar'
import { Spinner } from './ui/Spinner'

const t = barStrings.notices

function Row(props: { notice: Notice; notices: Notices; close: () => void }): ReactNode {
  const { notice: n, notices, close } = props
  const { lists } = useLists()
  const addToGroup = useAddToGroup()
  const [choosing, setChoosing] = useState(false)
  const openNewGames = (): void => {
    close()
    navigate({ page: 'newGames' })
  }
  const press = (button: NoticeButton): void => {
    if (button.busy) return
    if (button.menu) {
      setChoosing((was) => !was)
      return
    }
    const { type } = button.action
    // What leads elsewhere takes the list with it.
    if (type === 'checks' || type === 'notes' || type === 'newGames' || type === 'signIn') close()
    notices.act(button.action)
  }
  const first = n.buttons.find((b) => b.action.type === 'group')
  const game = first?.action.type === 'group' ? first.action.game : undefined
  return (
    <div
      className={`${styles['notice']} ${n.opensNewGames ? styles['noticeLink'] : ''}`}
      data-testid="notice"
    >
      <Icon name={n.icon} style={{ color: n.color }} />
      <div className={styles['noticeBody']}>
        <div
          className={`${styles['noticeTitle']} ${n.dismiss === undefined ? '' : styles['dismissRoom']}`}
        >
          {n.opensNewGames ? (
            // The whole row is this link's.
            <a
              className={styles['wholeRow']}
              href="#/library/new"
              onClick={(event) => {
                event.preventDefault()
                openNewGames()
              }}
            >
              {n.title}
            </a>
          ) : (
            n.title
          )}
        </div>
        {n.detail && (
          <div className={styles['noticeDetail']}>
            {n.marks.map((platform) => (
              <PlatformMark key={platform} platform={platform} />
            ))}
            <span>{n.detail}</span>
          </div>
        )}
        {n.progress !== undefined && (
          <div className={styles['download']}>
            <div className={styles['noticeBody']}>
              <ProgressBar label={t.downloadBar} value={n.progress} />
            </div>
            <span>{n.progress}%</span>
          </div>
        )}
        {n.covers && (
          <div className={styles['covers']} aria-hidden="true">
            {n.covers.map((cover) => (
              <Cover
                key={cover.game}
                game={cover.game}
                url={cover.url}
                width={27}
                height={36}
                letterSize={15}
                letterPadding="3px 5px"
              />
            ))}
            {n.more !== undefined && <span className={styles['moreCovers']}>+{n.more}</span>}
          </div>
        )}
        {n.buttons.length > 0 && (
          <div className={styles['actions']}>
            {n.buttons.map((button) => (
              <Button
                key={button.label}
                variant={button.tone ?? 'plain'}
                aria-disabled={button.busy || undefined}
                aria-expanded={button.menu ? choosing : undefined}
                onClick={() => press(button)}
              >
                {button.busy && <Spinner size={12} />}
                {button.label}
                {button.menu && <Icon name="down" size={13} />}
              </Button>
            ))}
            {choosing && game !== undefined && (
              <div className={styles['groupMenu']} role="group" aria-label={t.addToGroup}>
                {lists.groups.map((group) => (
                  <MenuItem key={group.id} onClick={() => addToGroup(game, group.id)}>
                    {group.name}
                  </MenuItem>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {n.dismiss !== undefined && (
        <button
          type="button"
          className={styles['dismiss']}
          aria-label={t.dismiss(n.title)}
          title={t.dismissTip}
          onClick={() => notices.dismiss(n)}
        >
          <Icon name="x" size={13} />
        </button>
      )}
    </div>
  )
}

export function NoticeList(props: { notices: Notices; close: () => void }): ReactNode {
  const { notices, close } = props
  const list = notices.notices
  return (
    <>
      <div className={styles['noticesHead']}>
        <h2>{t.title}</h2>
        {list.length > 0 && (
          <Button
            variant="ghost"
            disabled={list.every((n) => n.dismiss === undefined)}
            onClick={notices.clear}
          >
            {t.clearAll}
          </Button>
        )}
      </div>
      {list.length === 0 && <div className={styles['nothingNew']}>{t.empty}</div>}
      <div className={styles['noticeRows']}>
        {list.map((n) => (
          <Row key={n.key} notice={n} notices={notices} close={close} />
        ))}
      </div>
    </>
  )
}
