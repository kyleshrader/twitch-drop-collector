// The design's icons (its assets/icons), path for path.
import type { CSSProperties, ReactNode } from 'react'

const PATHS = {
  /** The app mark's arrow. */
  brand: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  activity: 'M3 12h4l3 8 4-16 3 8h4',
  sort: 'm3 16 4 4 4-4M7 20V4M21 8l-4-4-4 4M17 4v16',
  back: 'M19 12H5M12 19l-7-7 7-7',
  up: 'm5 12 7-7 7 7M12 19V5',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  box: 'm21 8-9-5-9 5v8l9 5 9-5zM3.3 7.3 12 12l8.7-4.7M12 22V12',
  check: 'M20 6 9 17l-5-5',
  down: 'm6 9 6 6 6-6',
  right: 'm9 18 6-6-6-6',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  external: 'M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
  note: 'M14 3v5h5M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM9 13h6M9 17h4',
  folder: 'M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  steam: 'M4 7h16v11H4zM8 21h8M9 11h2M10 10v2M15 11h.01',
  gift: 'M3 8h18v4H3zM12 8v13M19 12v9H5v-9M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5',
  grid: 'M3 4h4v4H3zM10 4h4v4h-4zM17 4h4v4h-4zM3 10h4v4H3zM10 10h4v4h-4zM17 10h4v4h-4zM3 16h4v4H3zM10 16h4v4h-4zM17 16h4v4h-4z',
  grip: 'M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01',
  groups: 'M4 5h16M4 5v5h16V5M4 14h16M4 14v5h16v-5',
  home: 'M15 21v-8H9v8M3 10l9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  layout: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  logOut: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  maximize: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  menu: 'M3 6h18M3 12h18M3 18h18',
  minimize: 'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  pencil: 'M12 20h9M16.500 3.500a2.100 2.100 0 0 1 3 3L7 19l-4 1 1-4z',
  pip: 'M21 11V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h4M13 13h8v7h-8z',
  pin: 'M12 17v5M9 10.800V4h6v6.800l3 3.200v3H6v-3z',
  play: 'M6 3l14 9-14 9z',
  plus: 'M12 5v14M5 12h14',
  power: 'M12 2v10M18.400 6.600a9 9 0 1 1-12.800 0',
  channel:
    'M12 12h.01M7.8 16.2a6 6 0 0 1 0-8.5M16.2 7.8a6 6 0 0 1 0 8.5M4.900 19.1a10 10 0 0 1 0-14.2M19.1 4.900a10 10 0 0 1 0 14.2',
  swap: 'm17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3',
  search: 'M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16M21 21l-4.3-4.3',
  settings:
    'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M19.4 15a1.700 1.700 0 0 0 .3 1.900l.1.1a2 2 0 1 1-2.900 2.900l-.1-.1a1.700 1.700 0 0 0-2.900 1.200v.2a2 2 0 1 1-4 0v-.2a1.700 1.700 0 0 0-2.900-1.200l-.1.1a2 2 0 1 1-2.900-2.900l.1-.1a1.700 1.700 0 0 0-1.200-2.900H2.900a2 2 0 1 1 0-4h.2a1.700 1.700 0 0 0 1.200-2.900l-.1-.1a2 2 0 1 1 2.900-2.900l.1.1a1.700 1.700 0 0 0 2.900-1.200V2.900a2 2 0 1 1 4 0v.2a1.700 1.700 0 0 0 2.900 1.200l.1-.1a2 2 0 1 1 2.900 2.900l-.1.1a1.700 1.700 0 0 0 1.200 2.900h.2a2 2 0 1 1 0 4h-.2a1.700 1.700 0 0 0-1.600 1',
  spark: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6',
  warn: 'm21.7 18-8-14a2 2 0 0 0-3.5 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3M12 9v4M12 17h.01',
  x: 'M18 6 6 18M6 6l12 12',
  zap: 'M13 2 3 14h9l-1 8 10-12h-9l1-8z',
  arrowDown: 'M12 5v14M19 12l-7 7-7-7',
  ban: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M4.900 4.900l14.200 14.200',
  bug: 'M8 2l1.900 1.900M14.100 3.900 16 2M9 7.100v-1a3 3 0 1 1 6 0v1M12 20a6 6 0 0 1-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3a6 6 0 0 1-6 6M12 20v-9M6.500 9A4 4 0 0 1 3 5M6 13H2M3 21a4 4 0 0 1 3.800-4M21 5a4 4 0 0 1-3.500 4M22 13h-4M17.200 17a4 4 0 0 1 3.800 4',
  circleHelp:
    'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M9.100 9a3 3 0 0 1 5.800 1c0 2-2.900 3-2.900 3M12 17h.01',
  circlePlay: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M10 8l6 4-6 4z',
  circleX: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M15 9l-6 6M9 9l6 6',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M12 6v6l4 2',
  copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
  download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  globe:
    'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20',
  info: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M12 16v-4M12 8h.01',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  logIn: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3',
  rotateCw: 'M21 12a9 9 0 1 1-9-9c2.500 0 4.900 1 6.700 2.700L21 8M21 3v5h-5',
  turn: 'M20.500 9.500C21.400 10.200 22 11 22 12c0 2.800-4.500 5-10 5S2 14.800 2 12s4.500-5 10-5c1.300 0 2.500.1 3.600.3M12 4l3.600 3.300L12 10.500',
  undo: 'M9 14 4 9l5-5M4 9h10.500a5.500 5.500 0 0 1 0 11H11',
  unlink:
    'm18.800 12.300 1.700-1.700a5 5 0 0 0-.1-7.100 5 5 0 0 0-7 0l-1.700 1.700M5.200 11.800l-1.700 1.700a5 5 0 0 0 .1 7.100 5 5 0 0 0 7 0l1.700-1.700M8 2v3M2 8h3M16 19v3M19 16h3',
  wifiOff:
    'M12 20h.01M8.500 16.400a5 5 0 0 1 7 0M5 12.900a10 10 0 0 1 5.200-2.700M19 12.900a10 10 0 0 0-2-1.500M2 8.800a15 15 0 0 1 4.200-2.600M22 8.800a15 15 0 0 0-11.300-3.800M2 2l20 20'
} as const

export type IconName = keyof typeof PATHS

export function Icon(props: {
  name: IconName
  /** Pixels; 16 unless said. */
  size?: number
  /** Stroke width; 2 unless said. */
  stroke?: number
  className?: string | undefined
  style?: CSSProperties | undefined
}): ReactNode {
  const { name, size = 16, stroke = 2, className, style } = props
  return (
    <svg
      className={className}
      style={{ flex: 'none', display: 'block', ...style }}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
