import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

/**
 * Explicitly disable Next.js App Router server `fetch` data-cache (`cache: 'no-store'`)
 * so admin user lists, deleted account records, couple spaces, chat locks, and realtime APIs
 * always query authoritative live state from Supabase instead of stale `.next/cache` snapshots.
 */
export const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
  global: {
    fetch: (input: RequestInfo | URL, init?: RequestInit) =>
      fetch(input, { ...init, cache: 'no-store' }),
  },
});
