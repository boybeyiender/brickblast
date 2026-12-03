/* Brickblast service config. Loaded before js/adapters.js.
   Only PUBLIC values belong here: a Supabase project URL and its anon key (protected by RLS + RPC checks, see design/BACKEND.sql).
   Never put a service_role key or any other secret in client code. While both are null the game stays fully offline. */
window.BB_CONFIG = Object.freeze({
  SUPABASE_URL: 'https://osifzhbxalzaqjxvsfsw.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_LDKfr6zvgnO7SU2bzUASfg_6mvNAQZX',
});
