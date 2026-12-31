-- C4L1N: tasks, and repeating events.
-- Run this once in the Supabase SQL editor, after 0001_init.sql. It is safe to run twice.

create table if not exists public.tasks (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  done boolean not null default false,
  done_at bigint,
  due bigint,
  course_id uuid,
  note_id uuid,
  updated_at bigint not null,
  deleted_at bigint,
  device_id text not null,
  server_updated_at timestamptz not null default clock_timestamp()
);

create index if not exists tasks_user_cursor on public.tasks (user_id, server_updated_at);

drop trigger if exists c4_guard on public.tasks;
create trigger c4_guard before insert or update on public.tasks
  for each row execute function public.c4_guard();

alter table public.tasks enable row level security;

drop policy if exists owner_all on public.tasks;
create policy owner_all on public.tasks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.tasks to authenticated;

-- Repeating events. Older events keep repeat = 'none'.
alter table public.events add column if not exists repeat text not null default 'none';
alter table public.events add column if not exists repeat_until bigint;

-- Realtime: lets other devices hear about task changes at once.
do $$
begin
  alter publication supabase_realtime add table public.tasks;
exception when duplicate_object then
  null;
end $$;
