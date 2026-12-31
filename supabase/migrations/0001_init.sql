-- C4L1N initial schema.
-- Every table is private to its owner (row level security) and carries the sync
-- fields: updated_at / deleted_at / device_id come from the client, and
-- server_updated_at is set by the server and used as the pull cursor.

create table public.courses (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  color text not null,
  updated_at bigint not null,
  deleted_at bigint,
  device_id text not null,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table public.notes (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  body text not null,
  course_id uuid,
  tags text[] not null default '{}',
  pinned boolean not null default false,
  updated_at bigint not null,
  deleted_at bigint,
  device_id text not null,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table public.events (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  description text not null,
  start bigint not null,
  "end" bigint not null,
  all_day boolean not null,
  course_id uuid,
  note_id uuid,
  updated_at bigint not null,
  deleted_at bigint,
  device_id text not null,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table public.files (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  mime text not null,
  size bigint not null,
  storage_path text not null,
  course_id uuid,
  note_id uuid,
  updated_at bigint not null,
  deleted_at bigint,
  device_id text not null,
  server_updated_at timestamptz not null default clock_timestamp()
);

create index on public.courses (user_id, server_updated_at);
create index on public.notes (user_id, server_updated_at);
create index on public.events (user_id, server_updated_at);
create index on public.files (user_id, server_updated_at);

-- Last write wins, with the same ordering as src/core/merge.ts: later updated_at
-- wins, and equal timestamps are broken by device_id. A stale push is ignored
-- instead of failing, so pushes are idempotent.
create function public.c4_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if new.user_id <> old.user_id then
      raise exception 'user_id cannot change';
    end if;
    if new.updated_at < old.updated_at
       or (new.updated_at = old.updated_at
           and new.device_id collate "C" <= old.device_id collate "C") then
      return null;
    end if;
  end if;
  new.server_updated_at := clock_timestamp();
  return new;
end;
$$;

create trigger c4_guard before insert or update on public.courses
  for each row execute function public.c4_guard();
create trigger c4_guard before insert or update on public.notes
  for each row execute function public.c4_guard();
create trigger c4_guard before insert or update on public.events
  for each row execute function public.c4_guard();
create trigger c4_guard before insert or update on public.files
  for each row execute function public.c4_guard();

alter table public.courses enable row level security;
alter table public.notes enable row level security;
alter table public.events enable row level security;
alter table public.files enable row level security;

create policy owner_all on public.courses for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy owner_all on public.notes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy owner_all on public.events for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy owner_all on public.files for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Explicit grants so the API works whether or not the project auto-exposes new tables.
-- Only signed-in users get access; row level security still limits them to their own rows.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.courses, public.notes, public.events, public.files to authenticated;

-- Private bucket for file contents. Objects live under "<user id>/<file id>".
insert into storage.buckets (id, name, public)
values ('files', 'files', false)
on conflict (id) do nothing;

create policy files_owner_select on storage.objects for select to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy files_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy files_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy files_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);

-- Realtime: lets other devices hear about changes at once. The app then runs a normal sync.
alter publication supabase_realtime add table public.courses, public.notes, public.events, public.files;
