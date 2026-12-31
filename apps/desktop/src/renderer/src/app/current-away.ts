// How the Drops page tells the shell that Current has scrolled out of view, so the bottom bar
// slides in there.
import { createContext, useContext, useEffect } from 'react'

export const CurrentAway = createContext<(away: boolean) => void>(() => {})

export function useReportCurrentAway(away: boolean): void {
  const report = useContext(CurrentAway)
  useEffect(() => report(away), [away, report])
}
