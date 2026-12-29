-- Customer login: tables and the rules for who may see and do what.
-- For a new, empty Supabase project. Not run on a real database yet: try it in a test project first.

begin;

-- Helpers live here, where the website cannot call them. Do not add this schema to "Exposed schemas".
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

/* Fields: one line for each field, with its whole design */

create table public.fields (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  design jsonb not null check (jsonb_typeof(design) = 'object' and octet_length(design::text) < 300000),
  changed_at timestamptz not null default now()
);
create index fields_owner on public.fields (owner);

/* People the owner let in */

create table public.field_people (
  field_id uuid not null references public.fields (id) on delete cascade,
  person uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('worker', 'viewer')),
  primary key (field_id, person)
);
create index field_people_person on public.field_people (person);

/* Every press on the control panel. Lines are only ever added. */

create table public.control_log (
  id bigint generated always as identity primary key,
  field_id uuid not null references public.fields (id) on delete cascade,
  person uuid default auth.uid() references auth.users (id) on delete set null,
  at timestamptz not null default now(),
  command jsonb not null check (jsonb_typeof(command) = 'object' and command ? 'do' and octet_length(command::text) < 4000)
);
create index control_log_field on public.control_log (field_id, at desc);

/* What the person who is signed in is to a field: owner, worker, viewer, or nothing (null) */

create function private.role_in(field uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when exists (select 1 from public.fields f where f.id = field and f.owner = (select auth.uid())) then 'owner'
    else (select p.role from public.field_people p where p.field_id = field and p.person = (select auth.uid()))
  end
$$;

/* What a worker may do. The same list as in src/data/pin.ts */

create function private.worker_may(command jsonb) returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(
    command ->> 'do' in ('stop', 'pump', 'valve', 'wash', 'pull', 'trouble', 'fixed', 'count', 'visit', 'seen', 'pretend', 'siren')
    or (
      command ->> 'do' = 'set'
      and jsonb_typeof(command -> 'change') = 'object'
      and command -> 'change' ? 'lights'
      and (command -> 'change') - 'lights' = '{}'::jsonb
    ),
    false
  )
$$;

create function private.note_change() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.changed_at := now();
  return new;
end
$$;
create trigger fields_changed before update on public.fields for each row execute function private.note_change();

revoke all on all functions in schema private from public, anon;
grant execute on function private.role_in(uuid), private.worker_may(jsonb) to authenticated;

/* First take every right away, then give back only what is needed */

alter table public.fields enable row level security;
alter table public.field_people enable row level security;
alter table public.control_log enable row level security;

revoke all on public.fields, public.field_people, public.control_log from public, anon, authenticated;
grant select, delete on public.fields to authenticated;
-- The owner, the times and the person are filled in by the server, so nobody can write them.
grant insert (id, name, design), update (name, design) on public.fields to authenticated;
grant select, insert, delete on public.field_people to authenticated;
grant update (role) on public.field_people to authenticated;
grant select, insert (field_id, command) on public.control_log to authenticated;

/* Fields */

create policy "see own fields and those you were let into" on public.fields for select to authenticated
  using (owner = (select auth.uid()) or private.role_in(id) is not null);
create policy "add own fields" on public.fields for insert to authenticated
  with check (owner = (select auth.uid()));
create policy "change own fields" on public.fields for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "delete own fields" on public.fields for delete to authenticated
  using (owner = (select auth.uid()));

/* People */

create policy "see your own place and the people on your fields" on public.field_people for select to authenticated
  using (person = (select auth.uid()) or private.role_in(field_id) = 'owner');
create policy "owner lets people in" on public.field_people for insert to authenticated
  with check (private.role_in(field_id) = 'owner' and person <> (select auth.uid()));
create policy "owner changes what they may do" on public.field_people for update to authenticated
  using (private.role_in(field_id) = 'owner') with check (private.role_in(field_id) = 'owner');
create policy "owner sends people away, and people can leave" on public.field_people for delete to authenticated
  using (person = (select auth.uid()) or private.role_in(field_id) = 'owner');

/* Control: no rule for changing or deleting, so the list stays as it was written */

create policy "see what was done" on public.control_log for select to authenticated
  using (private.role_in(field_id) is not null);
create policy "owner does all, worker does some" on public.control_log for insert to authenticated
  with check (
    person = (select auth.uid())
    and (
      private.role_in(field_id) = 'owner'
      or (private.role_in(field_id) = 'worker' and private.worker_may(command))
    )
  );

commit;

/*
CHECKS. Do these after running the file.

1. Rules are on. All three lines must say true:

     select relname, relrowsecurity from pg_class
     where relname in ('fields', 'field_people', 'control_log') and relkind = 'r';

2. Visitors who are not signed in have no rights. This must give no lines:

     select table_name, privilege_type from information_schema.role_table_grants
     where grantee = 'anon' and table_name in ('fields', 'field_people', 'control_log');

3. What a worker may do. This must say: true, false, true, false

     select private.worker_may('{"do":"pump","on":true}'), private.worker_may('{"do":"solar","on":false}'),
            private.worker_may('{"do":"set","change":{"lights":"on"}}'),
            private.worker_may('{"do":"set","change":{"lights":"on","saltStop":false}}');

4. Strangers see nothing. Add two users under "Authentication". Put their ids in place of A and B, then run
   this. The first number must be 1, the second 0. "rollback" takes the test field away again.

     begin;
     set local role authenticated;
     select set_config('request.jwt.claims', '{"sub":"A","role":"authenticated"}', true);
     insert into public.fields (name, design) values ('Test', '{}');
     select count(*) from public.fields;
     select set_config('request.jwt.claims', '{"sub":"B","role":"authenticated"}', true);
     select count(*) from public.fields;
     rollback;
*/
