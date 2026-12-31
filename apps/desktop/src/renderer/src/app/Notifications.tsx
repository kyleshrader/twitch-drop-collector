// The notifications, each with the action that solves it.
import type { ReactNode } from 'react'
import { useLists } from './data'
import { EXCLUDED, putGame } from './lists'
import { startDay, type Notice } from './notices'
import type { Platform } from './platform'
import { useMoveAbove } from './queue-moves'
import { strings } from './strings'
import styles from './TopBar.module.css'
import { Button } from './ui/Button'
import { buttonClass } from './ui/button-class'
import { groupOptions } from './ui/group-options'
import { Icon } from './ui/Icon'
import { MenuItem } from './ui/menu'
import { PlatformMark } from './ui/PlatformMark'
import { Popover } from './ui/Popover'

const t = strings.notices

const platformsOf = (n: Notice): readonly Platform[] =>
  n.kind === 'claimFailed'
    ? [n.failure.platform]
    : n.kind === 'newGame'
      ? n.platforms
      : [n.platform]

function Row(props: { notice: Notice; now: number }): ReactNode {
  const { notice: n, now } = props
  const { lists, setLists } = useLists()
  const { move, saving } = useMoveAbove()
  const title =
    n.kind === 'wontFinish'
      ? t.wontFinish(n.game)
      : n.kind === 'claimFailed'
        ? t.claimFailed(n.failure.drop)
        : t.newGame(n.game)
  const detail =
    n.kind === 'wontFinish'
      ? t.wontFinishDetail(n.needMinutes, n.endsAfterStart)
      : n.kind === 'claimFailed'
        ? `${n.failure.game}, ${new Date(n.failure.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
        : n.starts
          ? t.starts(n.campaign, startDay(n.starts, now))
          : n.campaign
  const icon =
    n.kind === 'wontFinish' ? (
      <Icon name="warn" style={{ color: 'var(--warning)' }} />
    ) : n.kind === 'claimFailed' ? (
      <Icon name="x" style={{ color: 'var(--error)' }} />
    ) : (
      <Icon name="spark" style={{ color: 'var(--accent-text)' }} />
    )
  const moveTo = n.kind === 'wontFinish' ? n.moveAbove : undefined
  return (
    <div className={styles['notice']} data-testid="notice">
      {icon}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className={styles['noticeTitle']}>{title}</div>
        <div className={styles['noticeDetail']}>
          {platformsOf(n).map((platform) => (
            <PlatformMark key={platform} platform={platform} />
          ))}
          {detail}
        </div>
        {n.kind === 'wontFinish' && moveTo && (
          <div className={styles['actions']}>
            <Button
              variant="fix"
              disabled={saving}
              onClick={() => move(n.platform, n.campaignId, moveTo.campaignId)}
            >
              {t.moveAbove(moveTo.game)}
            </Button>
          </div>
        )}
        {n.kind === 'claimFailed' && (
          <div className={styles['actions']}>
            <Button onClick={n.failure.retry}>{t.tryAgain}</Button>
          </div>
        )}
        {n.kind === 'newGame' && (
          <div className={styles['actions']}>
            <Popover
              label={t.addToGroup}
              buttonClass={buttonClass()}
              button={
                <>
                  {t.addToGroup}
                  <Icon name="down" size={13} />
                </>
              }
            >
              {(close) =>
                groupOptions(lists)
                  .filter((o) => o.id !== 'notSet' && o.id !== EXCLUDED)
                  .map((o) => (
                    <MenuItem
                      key={o.id}
                      onClick={() => {
                        close()
                        setLists(putGame(lists, n.game, o.id))
                      }}
                    >
                      {o.name}
                    </MenuItem>
                  ))
              }
            </Popover>
            <Button variant="ghost" onClick={() => setLists(putGame(lists, n.game, EXCLUDED))}>
              {t.exclude}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

export function NoticeList(props: {
  notices: readonly Notice[]
  now: number
  onClear: () => void
}): ReactNode {
  const { notices, now, onClear } = props
  return (
    <>
      <div className={styles['noticesHead']}>
        <h2>{t.title}</h2>
        <Button variant="ghost" onClick={onClear}>
          {t.clearAll}
        </Button>
      </div>
      {notices.map((n) => (
        <Row key={n.key} notice={n} now={now} />
      ))}
    </>
  )
}
