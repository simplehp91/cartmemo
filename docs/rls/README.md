# RLS check against a real Postgres

`auth-shim.sql` stubs Supabase's `auth.uid()` and roles. Then:

    createdb t
    psql -d t -f docs/rls/auth-shim.sql
    psql -d t -v ON_ERROR_STOP=1 -f docs/supabase.sql
    psql -d t -f docs/rls/rls-check.sql

Expected: a non-member sees 0 rows and cannot insert, `create_household` on a taken id fails, a bad or reused
invite token fails, a member cannot spoof `author`, and the invites table is unreadable by clients.
