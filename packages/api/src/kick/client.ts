// Kick's website API: campaigns, live channels, and (signed in) progress and claims. Kick has no
// official API for drops, so responses are read leniently: only what the app uses is checked.
import { gameKey } from '@tdc/kernel'
import { z } from 'zod'
import type { HttpClient } from '../http'
import {
  bestFirst,
  KICK_MIN_SEARCH,
  widerSearch,
  withAllWords,
  type KickFoundCategory
} from './search'

export interface KickEndpoints {
  /** The website: sign-in, the account, channels. */
  web: string
  /** Campaigns, progress, claims, live channels. */
  api: string
  /** Viewer tokens (https); the viewer socket is the same host over wss. */
  sockets: string
}

export const KICK_ENDPOINTS: KickEndpoints = {
  web: 'https://kick.com',
  api: 'https://web.kick.com',
  sockets: 'https://websockets.kick.com'
}

/** The client token Kick's own website sends with signed-in requests; the same for everyone. */
const CLIENT_TOKEN = 'e1393935a959b4020a4491574f6490129f678acdaa92760471263db43487f823'
const ASSETS = 'https://ext.cdn.kick.com/'
const MAX_ATTEMPTS = 3
/** Live channels asked for at a time (the most Kick returns). */
const PAGE = 100
/** Search results read when a category isn't at its own address. */
const SEARCHED = 200

export class KickError extends Error {
  constructor(
    message: string,
    readonly status = 0
  ) {
    super(message)
    this.name = 'KickError'
  }
}
/** Kick no longer accepts the session. */
export class KickSessionError extends KickError {
  constructor(status = 401) {
    super('Kick did not accept the session', status)
    this.name = 'KickSessionError'
  }
}

const Id = z.union([z.string(), z.number()]).transform(String)
const Text = z.string().nullish()

const RewardSchema = z.object({
  id: Id,
  name: z.string(),
  image_url: Text,
  required_units: z.number(),
  in_app_reward_type: Text
})
const CategorySchema = z.object({
  id: Id,
  name: z.string(),
  slug: Text,
  image_url: Text
})
export const KickCampaign = z.object({
  id: Id,
  name: z.string(),
  status: z.string(),
  starts_at: z.string(),
  ends_at: z.string(),
  connect_url: Text,
  category: CategorySchema,
  channels: z
    .array(z.object({ id: Id, slug: z.string(), user: z.object({ username: Text }).nullish() }))
    .nullish(),
  organization: z.object({ logo_url: Text }).nullish(),
  rewards: z.array(RewardSchema)
})
export type KickCampaign = z.infer<typeof KickCampaign>

export const KickProgress = z.object({
  id: Id,
  progress_units: z.number().nullish(),
  user_app_connected: z.boolean().nullish(),
  rewards: z
    .array(
      z.object({
        id: Id,
        /** 0 to 1. */
        progress: z.number().nullish(),
        claimed: z.boolean().nullish(),
        claim_id: Id.nullish()
      })
    )
    .nullish()
})
export type KickProgress = z.infer<typeof KickProgress>

const Livestream = z.object({
  title: Text,
  viewer_count: z.number().nullish(),
  channel: z.object({ id: Id, slug: z.string(), username: Text }),
  category: z.object({ id: Id, name: z.string(), slug: Text }).nullish()
})
const LivestreamPage = z.object({
  data: z.object({
    livestreams: z.array(Livestream).nullish(),
    pagination: z.object({ next_cursor: Text }).nullish()
  })
})
const ChannelSchema = z.object({
  id: Id,
  slug: z.string(),
  user: z.object({ username: Text }).nullish(),
  livestream: z
    .object({
      id: Id,
      is_live: z.boolean().nullish(),
      session_title: Text,
      viewer_count: z.number().nullish(),
      categories: z.array(z.object({ id: Id, name: z.string(), slug: Text })).nullish()
    })
    .nullish()
})
const FoundCategory = z.object({
  id: Id,
  name: z.string(),
  slug: Text,
  viewers: z.number().nullish(),
  banner: z.object({ src: Text }).nullish()
})
const UserSchema = z.object({ id: Id, username: z.string(), profile_pic: Text })
const WatchSettings = z.object({
  events: z.object({ 'tracking.user.watch.livestream': z.object({ interval: z.number() }) })
})

export interface KickCategory {
  id: string
  name: string
  slug?: string
}
export interface KickLiveChannel {
  id: string
  slug: string
  name: string
  title: string
  viewers: number
  category?: KickCategory
}
export interface KickUser {
  id: string
  username: string
  avatarUrl?: string
}

export interface KickClient {
  /** Every campaign Kick lists, ended ones included. No sign-in needed. */
  campaigns(signal?: AbortSignal): Promise<KickCampaign[]>
  /** A category's live channels, most viewers first; reads on until `enough` says to stop. */
  liveChannels(
    categoryId: string,
    options?: { pages?: number; enough?: (found: readonly KickLiveChannel[]) => boolean },
    signal?: AbortSignal
  ): Promise<KickLiveChannel[]>
  /** Categories by name, best match first. No sign-in needed; empty under three letters. */
  searchCategories(query: string, limit: number, signal?: AbortSignal): Promise<KickFoundCategory[]>
  /** Whether Kick has a category by this name. No sign-in needed. */
  hasCategory(name: string, signal?: AbortSignal): Promise<boolean>
  /** One channel, with its livestream's ID (undefined while offline). */
  channel(
    slug: string,
    signal?: AbortSignal
  ): Promise<{ id: string; livestreamId?: string; live?: KickLiveChannel }>
  /** How often the website reports watching, in seconds. */
  watchInterval(signal?: AbortSignal): Promise<number>
  /** The account a token belongs to (default: the current session's). */
  user(signal?: AbortSignal, token?: string): Promise<KickUser>
  /** `complete`: false when Kick sent no list, or entries that weren't understood. */
  progress(signal?: AbortSignal): Promise<{ list: KickProgress[]; complete: boolean }>
  claim(
    input: { campaignId: string; rewardId: string; claimId?: string },
    signal?: AbortSignal
  ): Promise<void>
  /** A token for the viewer socket. */
  viewerToken(signal?: AbortSignal): Promise<string>
}

/** A reward's or category's picture: Kick gives a full address or a path on its CDN. */
export function kickImageUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined
  return /^https?:/.test(path) ? path : ASSETS + path.replace(/^\/+/, '')
}

/** The address Kick gives a category: \u201cTom Clancy\u2019s Rainbow Six\u201d is tom-clancys-rainbow-six. */
const categorySlug = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['\u2018\u2019\u02bc]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')

const toCategory = (c: { id: string; name: string; slug?: string | null }): KickCategory => ({
  id: c.id,
  name: c.name,
  ...(c.slug ? { slug: c.slug } : {})
})

/** The entries that have the expected shape; one odd campaign doesn't hide the others. */
function readList<T>(schema: z.ZodType<T>, body: unknown, what: string): T[] {
  const parsed = z.object({ data: z.array(z.unknown()).nullish() }).safeParse(body)
  if (!parsed.success) throw new KickError(`Kick's ${what} had an unexpected format`)
  const items = parsed.data.data ?? []
  const valid = items.flatMap((item) => {
    const result = schema.safeParse(item)
    return result.success ? [result.data] : []
  })
  if (items.length > 0 && valid.length === 0) {
    throw new KickError(`Kick's ${what} had an unexpected format`)
  }
  return valid
}

function read<T>(schema: z.ZodType<T>, body: unknown, what: string): T {
  const result = schema.safeParse(body)
  if (!result.success) throw new KickError(`Kick's ${what} had an unexpected format`)
  return result.data
}

export function createKickClient(deps: {
  http: HttpClient
  endpoints: KickEndpoints
  /** The session token; undefined while signed out. */
  token: () => string | undefined
}): KickClient {
  const { http, endpoints, token } = deps

  const request = async (
    method: 'GET' | 'POST',
    url: string,
    options: {
      signedIn?: boolean
      as?: string | undefined
      json?: unknown
      signal?: AbortSignal | undefined
      attempts?: number
    } = {}
  ): Promise<unknown> => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Origin: endpoints.web,
      Referer: `${endpoints.web}/`
    }
    if (options.signedIn) {
      const session = options.as ?? token()
      if (!session) throw new KickSessionError()
      headers['Authorization'] = `Bearer ${session}`
      headers['X-Client-Token'] = CLIENT_TOKEN
    }
    const response = await http.request({
      method,
      url,
      headers,
      maxAttempts: options.attempts ?? MAX_ATTEMPTS,
      ...(options.json !== undefined ? { json: options.json } : {}),
      ...(options.signal ? { signal: options.signal } : {})
    })
    let body: unknown
    try {
      body = response.text.trim() ? JSON.parse(response.text) : {}
    } catch {
      // A web page instead of an answer: Kick's bot check. The app doesn't try to get past it.
      throw new KickError('Kick blocked the request', response.status)
    }
    if (options.signedIn && (response.status === 401 || response.status === 403)) {
      throw new KickSessionError(response.status)
    }
    if (response.status >= 400) {
      const message = z.object({ message: z.string() }).safeParse(body)
      throw new KickError(
        `Kick answered ${response.status}${message.success ? `: ${message.data.message}` : ''}`,
        response.status
      )
    }
    return body
  }

  const findCategories = async (
    query: string,
    signal: AbortSignal | undefined
  ): Promise<KickFoundCategory[]> => {
    const url = new URL('/api/search', endpoints.web)
    url.searchParams.set('searched_word', query)
    // Asked once: Kick answers very broad words ("the") with an error every time.
    const body = await request('GET', url.href, { signal, attempts: 1 })
    const { categories } = read(
      z.object({ categories: z.array(z.unknown()).nullish() }),
      body,
      'search'
    )
    return readList(FoundCategory, { data: categories }, 'search').map((c) => ({
      id: c.id,
      name: c.name,
      viewers: c.viewers ?? 0,
      ...(c.slug ? { slug: c.slug } : {}),
      ...(c.banner?.src ? { imageUrl: c.banner.src } : {})
    }))
  }

  const searchCategories = async (
    query: string,
    limit: number,
    signal?: AbortSignal
  ): Promise<KickFoundCategory[]> => {
    const text = query.trim()
    if (text.length < KICK_MIN_SEARCH) return []
    let found = await findCategories(text, signal)
    const wider = found.length === 0 ? widerSearch(text) : undefined
    if (wider) found = withAllWords(await findCategories(wider, signal), text)
    return bestFirst(found, text, limit)
  }

  return {
    async campaigns(signal) {
      const body = await request('GET', `${endpoints.api}/api/v1/drops/campaigns`, { signal })
      return readList(KickCampaign, body, 'campaign list')
    },

    async liveChannels(categoryId, { pages = 1, enough } = {}, signal) {
      const found: KickLiveChannel[] = []
      let cursor: string | undefined
      for (let page = 0; page < pages; page++) {
        const url = new URL('/api/v1/livestreams', endpoints.api)
        url.searchParams.set('limit', String(PAGE))
        url.searchParams.set('sort', 'viewer_count_desc')
        url.searchParams.set('category_id', categoryId)
        if (cursor) url.searchParams.set('cursor', cursor)
        const body = await request('GET', url.href, { signal })
        const { data } = read(LivestreamPage, body, 'channel list')
        for (const s of data.livestreams ?? []) {
          found.push({
            id: s.channel.id,
            slug: s.channel.slug,
            name: s.channel.username ?? s.channel.slug,
            title: s.title ?? '',
            viewers: s.viewer_count ?? 0,
            ...(s.category ? { category: toCategory(s.category) } : {})
          })
        }
        cursor = data.pagination?.next_cursor ?? undefined
        if (!cursor || enough?.(found)) break
      }
      return found
    },

    searchCategories,

    async hasCategory(name, signal) {
      const key = gameKey(name)
      const slug = categorySlug(name)
      // Its own address answers most games in one request.
      if (slug) {
        const url = `${endpoints.web}/api/v1/subcategories/${encodeURIComponent(slug)}`
        try {
          const body = await request('GET', url, { signal, attempts: 1 })
          if (gameKey(read(z.object({ name: z.string() }), body, 'category').name) === key) {
            return true
          }
        } catch (error) {
          if (!(error instanceof KickError && error.status === 404)) throw error
        }
      }
      const found = await searchCategories(name, SEARCHED, signal)
      return found.some((c) => gameKey(c.name) === key)
    },

    async channel(slug, signal) {
      const url = `${endpoints.web}/api/v2/channels/${encodeURIComponent(slug)}`
      const c = read(ChannelSchema, await request('GET', url, { signal }), 'channel')
      const stream = c.livestream
      if (!stream || stream.is_live === false) return { id: c.id }
      const category = stream.categories?.[0]
      return {
        id: c.id,
        livestreamId: stream.id,
        live: {
          id: c.id,
          slug: c.slug,
          name: c.user?.username ?? c.slug,
          title: stream.session_title ?? '',
          viewers: stream.viewer_count ?? 0,
          ...(category ? { category: toCategory(category) } : {})
        }
      }
    },

    async watchInterval(signal) {
      const url = `${endpoints.web}/api/internal/settings/global`
      const body = await request('GET', url, { signal })
      return read(WatchSettings, body, 'settings').events['tracking.user.watch.livestream'].interval
    },

    async user(signal, as) {
      const url = `${endpoints.web}/api/v1/user`
      // Signed out, Kick answers {} rather than an error.
      const parsed = UserSchema.safeParse(await request('GET', url, { signedIn: true, as, signal }))
      if (!parsed.success) throw new KickSessionError()
      const { id, username, profile_pic } = parsed.data
      return { id, username, ...(profile_pic ? { avatarUrl: profile_pic } : {}) }
    },

    async progress(signal) {
      const url = `${endpoints.api}/api/v1/drops/progress`
      const body = await request('GET', url, { signedIn: true, signal })
      const list = readList(KickProgress, body, 'progress list')
      const { data } = z.object({ data: z.array(z.unknown()).nullish() }).parse(body)
      return { list, complete: data !== undefined && list.length === (data?.length ?? 0) }
    },

    async claim({ campaignId, rewardId, claimId }, signal) {
      await request('POST', `${endpoints.api}/api/v1/drops/claim`, {
        signedIn: true,
        signal,
        json: {
          campaign_id: campaignId,
          reward_id: rewardId,
          ...(claimId ? { claim_id: claimId } : {})
        }
      })
    },

    async viewerToken(signal) {
      const url = `${endpoints.sockets}/viewer/v1/token`
      const body = await request('GET', url, { signedIn: true, signal })
      return read(z.object({ data: z.object({ token: z.string().min(1) }) }), body, 'viewer token')
        .data.token
    }
  }
}

/** What the client reads from each request, for Kick checks to compare answers with. */
export const KICK_SHAPES = {
  /** One entry of the lists under `data`. */
  campaign: KickCampaign,
  progressEntry: KickProgress,
  livestreams: LivestreamPage,
  channel: ChannelSchema,
  settings: WatchSettings,
  user: UserSchema,
  search: z.object({ categories: z.array(z.unknown()).nullish() }),
  category: z.object({ name: z.string() }),
  viewerToken: z.object({ data: z.object({ token: z.string().min(1) }) })
}
