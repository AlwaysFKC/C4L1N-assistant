# Supabase setup

C4L1N works without this in local-only mode. Do this to sync between devices.

1. Create a free project at https://supabase.com. Note the project URL and the **anon (public)** key
   under Project Settings, API. Do not use or share the service role key.
2. Apply the schema: open the SQL editor, paste `supabase/migrations/0001_init.sql`, and run it. Then do the same with `0002_tasks_and_repeat.sql` (tasks and repeating events). Run any later numbered file the same way, in order.
   (Or use the Supabase CLI: `supabase link` then `supabase db push`.)
3. Authentication, Providers: keep Email enabled. For personal use you can turn off
   "Confirm email" or add your address as a user by hand.
4. Create `.env.local` next to `package.json`:

   ```
   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon key>
   ```

5. Restart `pnpm dev`, open Settings, sign in or create the account. Sign in with the same account
   on the phone.

For a deployed copy, set the same two variables in the hosting provider's environment settings.

## Checks

- Tables `courses`, `notes`, `events`, `files`, `tasks` exist with row level security enabled.
- Storage has a private bucket named `files`.
- Signed in as user A, a note is not readable by user B.
