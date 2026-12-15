-- Supabase exposes the public schema through its Data API. These tables
-- hold password hashes and sessions, so block that route: RLS on with no
-- policies denies anon/authenticated. The backend connects as the table
-- owner, which RLS does not restrict.
ALTER TABLE "accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "auth_events" ENABLE ROW LEVEL SECURITY;
