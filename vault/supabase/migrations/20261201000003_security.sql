-- VAULT: row level security and privileges.
-- Security never relies on the client hiding data: every table is closed to anon, and each signed-in user can
-- read and change only rows whose user_id is their own auth.uid().

do $$
declare t text;
begin
  foreach t in array array['categories', 'accounts', 'exchange_rates', 'assets', 'asset_snapshots', 'liabilities',
                           'recurring_transactions', 'transactions', 'liability_payments', 'budgets', 'goals'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, public', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete_own', t);
  end loop;
end $$;

-- profiles: created by the sign-up trigger, readable and editable by the owner, never deleted directly
alter table public.profiles enable row level security;
alter table public.profiles force row level security;
revoke all on public.profiles from anon, public;
grant select, update (display_name, monthly_savings_target_minor) on public.profiles to authenticated;
create policy profiles_select_own on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- audit log: read-only for the owner; written only by the audit trigger (security definer)
alter table public.audit_log enable row level security;
alter table public.audit_log force row level security;
revoke all on public.audit_log from anon, authenticated, public;
grant select on public.audit_log to authenticated;
create policy audit_log_select_own on public.audit_log for select to authenticated using (user_id = (select auth.uid()));

-- functions: callable by signed-in users only (they run as the caller, under RLS)
revoke all on function public.fx_rate_on(text, date) from public, anon;
revoke all on function public.account_balance(uuid, date) from public, anon;
revoke all on function public.record_asset_purchase(uuid, uuid, bigint, date, text, text) from public, anon;
revoke all on function public.record_asset_sale(uuid, uuid, bigint, date, boolean, text, text) from public, anon;
revoke all on function public.record_liability_payment(uuid, uuid, bigint, bigint, date, text, text) from public, anon;
revoke all on function public.record_balance_adjustment(uuid, bigint, date, text) from public, anon;
revoke all on function public.materialize_recurring(date) from public, anon;
revoke all on function public.ensure_profile() from public, anon;
grant execute on function public.fx_rate_on(text, date) to authenticated;
grant execute on function public.account_balance(uuid, date) to authenticated;
grant execute on function public.record_asset_purchase(uuid, uuid, bigint, date, text, text) to authenticated;
grant execute on function public.record_asset_sale(uuid, uuid, bigint, date, boolean, text, text) to authenticated;
grant execute on function public.record_liability_payment(uuid, uuid, bigint, bigint, date, text, text) to authenticated;
grant execute on function public.record_balance_adjustment(uuid, bigint, date, text) to authenticated;
grant execute on function public.materialize_recurring(date) to authenticated;
grant execute on function public.ensure_profile() to authenticated;

-- internal helpers stay unreachable from the API
revoke all on all functions in schema private from public, anon, authenticated;
