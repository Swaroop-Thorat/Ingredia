import { createApp } from '../src/app.js'

// Local test entry only. Fixed probe, no user input or knowledge returned.
export default {
  async fetch(_request, env) {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return new Response('missing bindings')
    const app = createApp('', env)
    const data = await app.locals.retrieveKnowledge([{ id: 'worker', identifier: 'E102' }])
    const ok = data.results?.[0].status === 'matched'
      && data.ingredients[data.results[0].candidates[0].ingredient_id].name.toLowerCase() === 'tartrazine'
    return new Response(null, { status: ok ? 204 : 503 })
  },
}
