-- Jai Bhawani jobs: two tables, plus the list of people allowed to manage them.

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table public.jobs (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(title) between 1 and 80),
  organisation text not null default '' check (char_length(organisation) <= 80),
  category     text not null check (category in ('security','office','accounts','it','health','technical','driving','housekeeping','education','other')),
  city         text not null check (char_length(city) between 1 and 80),
  mode         text not null default 'onsite' check (mode in ('onsite','remote','hybrid')),
  openings     int  not null check (openings between 1 and 999),
  filled       int  not null default 0 check (filled >= 0),
  pay          text not null default '' check (char_length(pay) <= 60),
  shift        text not null default '' check (char_length(shift) <= 80),
  needs        text not null default '' check (char_length(needs) <= 120),
  notes        text not null default '' check (char_length(notes) <= 500),
  urgent       boolean not null default false,
  hidden       boolean not null default false,
  created_at   timestamptz not null default now(),
  check (filled <= openings)
);

-- kind 'staff': someone needs workers and wants a quotation.
-- kind 'job':   someone wants work and asked for a call back.
create table public.enquiries (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('staff','job')),
  name       text not null check (char_length(name) between 1 and 80),
  phone      text not null check (phone ~ '^[6-9][0-9]{9}$'),
  email      text not null default '' check (char_length(email) <= 120),
  role       text not null check (char_length(role) between 1 and 80),
  count      int  not null default 1 check (count between 1 and 999),
  city       text not null default '' check (char_length(city) <= 80),
  pay        text not null default '' check (char_length(pay) <= 60),
  notes      text not null default '' check (char_length(notes) <= 500),
  status     text not null default 'new' check (status in ('new','contacted','closed')),
  created_at timestamptz not null default now()
);
create index enquiries_phone_time on public.enquiries (phone, created_at);
create index enquiries_time on public.enquiries (created_at);

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;

-- Who can do what. Visitors: read jobs that are not hidden, nothing else.
-- Enquiries are only ever added by the server function, never by the browser.
alter table public.admins    enable row level security;
alter table public.jobs      enable row level security;
alter table public.enquiries enable row level security;

revoke all on public.admins, public.jobs, public.enquiries from anon, authenticated;
grant select on public.jobs to anon;
grant select, insert, update, delete on public.jobs to authenticated;
grant select, insert, update, delete on public.enquiries to authenticated;
grant select, insert on public.enquiries to service_role;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

create policy "anyone reads visible jobs" on public.jobs for select to anon using (not hidden);
create policy "signed-in reads jobs"      on public.jobs for select to authenticated using (not hidden or public.is_admin());
create policy "admin adds jobs"           on public.jobs for insert to authenticated with check (public.is_admin());
create policy "admin edits jobs"          on public.jobs for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin deletes jobs"        on public.jobs for delete to authenticated using (public.is_admin());
create policy "admin manages enquiries"   on public.enquiries for all to authenticated using (public.is_admin()) with check (public.is_admin());
