// Kick's website API: campaigns, live channels, and (signed in) progress and claims. Kick has no
// official API for drops, so responses are read leniently: only what the app uses is checked.
import { z } from 'zod'
import type { HttpClient } from '../http'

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
  /** One channel, with its livestream's ID (undefined while offline). */
  channel(
    slug: string,
    signal?: AbortSignal
  ): Promise<{ id: string; livestreamId?: string; live?: KickLiveChannel }>
  /** How often the website reports watching, in seconds. */
  watchInterval(signal?: AbortSignal): Promise<number>
  /** The account a token belongs to (default: the current session's). */
  user(signal?: AbortSignal, token?: string): Promise<KickUser>
  progress(signal?: AbortSignal): Promise<KickProgress[]>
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
      maxAttempts: MAX_ATTEMPTS,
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
      return readList(
        KickProgress,
        await request('GET', url, { signedIn: true, signal }),
        'progress list'
      )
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
