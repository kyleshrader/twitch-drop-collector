// Upstash's REST API: a command is a JSON array, /pipeline takes a list of them.

export type Command = (string | number)[]

export interface Redis {
  command(command: Command, timeoutMs: number): Promise<unknown>
  pipeline(commands: Command[], timeoutMs: number): Promise<unknown[]>
}

export function redisClient(url: string, token: string, fetcher: typeof fetch): Redis {
  async function post(path: string, body: unknown, timeoutMs: number): Promise<unknown> {
    const response = await fetcher(`${url}${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs)
    })
    if (!response.ok) throw new Error('redis')
    return response.json()
  }

  function result(reply: unknown): unknown {
    if (typeof reply !== 'object' || reply === null || !('result' in reply))
      throw new Error('redis')
    return reply.result
  }

  return {
    command: async (command, timeoutMs) => result(await post('', command, timeoutMs)),
    pipeline: async (commands, timeoutMs) => {
      const replies = await post('/pipeline', commands, timeoutMs)
      if (!Array.isArray(replies)) throw new Error('redis')
      return replies.map(result)
    }
  }
}
