// The two platforms the app collects on, and what differs between them for the pages.
import { invoke } from '../ipc'
import type {
  CampaignView,
  CollectedDropView,
  GameSearchResult,
  HistoryView
} from '@tdc/ipc-contract'

export type Platform = 'twitch' | 'kick'
export const PLATFORMS: readonly Platform[] = ['twitch', 'kick']
/** Which platforms a page shows, or a game is collected on. */
export type PlatformChoice = 'both' | Platform

export interface PlatformInfo {
  name: string
  inventoryUrl: string
  campaignsUrl: string
  channelUrl(login: string): string
  /** A game's page, or a search for it when its address isn't known. */
  gameUrl(game: { name: string; slug?: string }): string
}

export const PLATFORM_INFO: Readonly<Record<Platform, PlatformInfo>> = {
  twitch: {
    name: 'Twitch',
    inventoryUrl: 'https://www.twitch.tv/drops/inventory',
    campaignsUrl: 'https://www.twitch.tv/drops/campaigns',
    channelUrl: (login) => `https://www.twitch.tv/${encodeURIComponent(login.toLowerCase())}`,
    gameUrl: ({ name, slug }) =>
      slug
        ? `https://www.twitch.tv/directory/category/${encodeURIComponent(slug)}`
        : `https://www.twitch.tv/search?term=${encodeURIComponent(name)}&type=categories`
  },
  kick: {
    name: 'Kick',
    inventoryUrl: 'https://kick.com/drops/inventory',
    campaignsUrl: 'https://kick.com/drops/campaigns',
    channelUrl: (login) => `https://kick.com/${encodeURIComponent(login)}`,
    gameUrl: ({ slug }) =>
      slug ? `https://kick.com/category/${encodeURIComponent(slug)}` : 'https://kick.com/browse'
  }
}

interface PlatformCalls {
  signIn(): Promise<unknown>
  cancelSignIn(): Promise<unknown>
  signOut(): Promise<unknown>
  selectChannel(channelId: string | undefined): Promise<unknown>
  searchGames(query: string): Promise<GameSearchResult[]>
  history(): Promise<HistoryView>
  pastCampaigns(): Promise<CampaignView[]>
  collected(): Promise<CollectedDropView[]>
}

export const CALLS: Readonly<Record<Platform, PlatformCalls>> = {
  twitch: {
    signIn: () => invoke('auth:signIn', { method: 'loginWindow' }),
    cancelSignIn: () => invoke('auth:cancelSignIn'),
    signOut: () => invoke('auth:signOut'),
    selectChannel: (channelId) => invoke('miner:selectChannel', channelId ? { channelId } : {}),
    searchGames: (query) => invoke('games:search', { query }),
    history: () => invoke('history:get'),
    pastCampaigns: () => invoke('library:pastCampaigns'),
    collected: () => invoke('library:collected')
  },
  kick: {
    signIn: () => invoke('kick:signIn'),
    cancelSignIn: () => invoke('kick:cancelSignIn'),
    signOut: () => invoke('kick:signOut'),
    selectChannel: (channelId) => invoke('kick:selectChannel', channelId ? { channelId } : {}),
    searchGames: (query) => invoke('kick:searchGames', { query }),
    history: () => invoke('kick:history'),
    pastCampaigns: () => invoke('kick:pastCampaigns'),
    collected: () => invoke('kick:collected')
  }
}

/** A campaign, and where it runs. */
export type PlatformCampaign = CampaignView & { platform: Platform }
export const onPlatform = <T extends object>(
  items: readonly T[],
  platform: Platform
): (T & { platform: Platform })[] => items.map((item) => ({ ...item, platform }))
