-- Run in the Supabase SQL editor. The application accesses these tables only
-- with the server-side service-role key; never expose that key to the browser.
create extension if not exists pgcrypto;

create table if not exists public.modelwise_leads (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  company text,
  role text,
  spend_band text not null default 'not-sure',
  interest text not null default 'general',
  created_at timestamptz not null default now()
);

create index if not exists modelwise_leads_created_at_idx
  on public.modelwise_leads (created_at desc);

create table if not exists public.modelwise_reports (
  id uuid primary key default gen_random_uuid(),
  report_data jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists modelwise_reports_created_at_idx
  on public.modelwise_reports (created_at desc);

alter table public.modelwise_leads enable row level security;
alter table public.modelwise_reports enable row level security;
-- Intentionally no anon/authenticated policies. Service-role server routes only.

revoke all on public.modelwise_leads from anon, authenticated;
revoke all on public.modelwise_reports from anon, authenticated;
grant all on public.modelwise_leads to service_role;
grant all on public.modelwise_reports to service_role;


create table if not exists public.modelwise_gemini_daily_budget (
  usage_date date primary key,
  reserved_usd numeric(12, 6) not null default 0 check (reserved_usd >= 0)
);

alter table public.modelwise_gemini_daily_budget enable row level security;
revoke all on public.modelwise_gemini_daily_budget from anon, authenticated;
grant all on public.modelwise_gemini_daily_budget to service_role;

create or replace function public.reserve_modelwise_gemini_budget(
  p_usage_date date,
  p_amount_usd numeric,
  p_limit_usd numeric default 4.5
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  accepted boolean := false;
begin
  if p_amount_usd <= 0 or p_limit_usd <= 0 or p_amount_usd > p_limit_usd then
    return false;
  end if;
  insert into public.modelwise_gemini_daily_budget (usage_date, reserved_usd)
  values (p_usage_date, p_amount_usd)
  on conflict (usage_date) do update
    set reserved_usd = public.modelwise_gemini_daily_budget.reserved_usd + excluded.reserved_usd
    where public.modelwise_gemini_daily_budget.reserved_usd + excluded.reserved_usd <= p_limit_usd
  returning true into accepted;
  return coalesce(accepted, false);
end;
$$;

revoke all on function public.reserve_modelwise_gemini_budget(date, numeric, numeric) from public, anon, authenticated;
grant execute on function public.reserve_modelwise_gemini_budget(date, numeric, numeric) to service_role;


create table if not exists public.modelwise_rate_limits (
  rate_key text not null,
  window_start timestamptz not null,
  hits integer not null default 0 check (hits >= 0),
  primary key (rate_key, window_start)
);

alter table public.modelwise_rate_limits enable row level security;
revoke all on public.modelwise_rate_limits from anon, authenticated;
grant all on public.modelwise_rate_limits to service_role;

-- Periodically run this statement (for example, daily via Supabase Cron) to
-- discard hashed request-window identifiers older than seven days:
-- delete from public.modelwise_rate_limits where window_start < now() - interval '7 days';

create or replace function public.consume_modelwise_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer,
  p_now timestamptz default now()
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  accepted boolean := false;
  bucket_start timestamptz;
begin
  if p_limit <= 0 or p_window_seconds <= 0 or length(p_key) > 128 then
    return false;
  end if;
  bucket_start := to_timestamp(
    floor(extract(epoch from p_now) / p_window_seconds) * p_window_seconds
  );
  insert into public.modelwise_rate_limits (rate_key, window_start, hits)
  values (p_key, bucket_start, 1)
  on conflict (rate_key, window_start) do update
    set hits = public.modelwise_rate_limits.hits + 1
    where public.modelwise_rate_limits.hits < p_limit
  returning true into accepted;
  return coalesce(accepted, false);
end;
$$;

revoke all on function public.consume_modelwise_rate_limit(text, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.consume_modelwise_rate_limit(text, integer, integer, timestamptz) to service_role;
