import { createClient } from '@supabase/supabase-js'

// One server client per app. Never attach an end-user session to it.
export function createServerClient({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY }) {
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(SUPABASE_URL) || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Missing or invalid Supabase configuration')
  }
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    // workerd accepts manual redirects. Never forward credentials to another origin.
    global: { fetch: (url, options) => fetch(url, { ...options, redirect: 'manual' }) },
  })
}
