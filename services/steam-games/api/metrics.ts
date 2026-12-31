import { serve } from '../src/app.js'

export default {
  fetch: (request: Request): Promise<Response> => serve('metrics', request)
}
