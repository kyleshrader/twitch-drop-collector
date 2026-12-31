// Asking another part of the page to show something of its own.

export const SHOW_LINKS = 'tdc:show-links'
export const SHOW_ROW = 'tdc:show-row'

/** "6 to link": unfolds Link accounts, scrolls to it and moves the focus there. */
export const showLinkAccounts = (): void => {
  window.dispatchEvent(new Event(SHOW_LINKS))
}

/** Two pulses of the glow (Lists.module.css). */
const POINT_OUT_MS = 5000
let pointedOut: { el: HTMLElement; timer: number } | undefined

/** Glows a row that was jumped to for a few seconds, one row at a time. */
export const pointOut = (el: HTMLElement): void => {
  if (pointedOut) {
    window.clearTimeout(pointedOut.timer)
    delete pointedOut.el.dataset['found']
    // The same row again: read its layout so the glow starts over.
    void el.offsetWidth
  }
  el.dataset['found'] = ''
  const timer = window.setTimeout(() => {
    delete el.dataset['found']
    pointedOut = undefined
  }, POINT_OUT_MS)
  pointedOut = { el, timer }
}

/** Unfolds Up next, shows every row, and scrolls to a campaign's. */
export const revealRow = (campaignId: string): void => {
  window.dispatchEvent(new CustomEvent(SHOW_ROW, { detail: campaignId }))
}
