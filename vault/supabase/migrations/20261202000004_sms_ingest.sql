-- VAULT: automatic capture of card transactions from SMS (iPhone Shortcuts automation → /api/ingest/sms).
-- Each user creates personal ingest tokens. Only a SHA-256 hash of a token is stored; the token itself is shown once.
-- The endpoint has no session, so the write goes through one SECURITY DEFINER function that first resolves the token
-- to its owner and then writes only that owner's rows. No service key is involved.

alter table public.transactions
  add column if not exists source text not null default 'manual' check (source in ('manual', 'sms', 'import')),
  add column if not exists external_ref text check (external_ref is null or external_ref ~ '^[0-9a-f]{64}$');
create unique index if not exists transactions_external_ref on public.transactions (user_id, external_ref) where external_ref is not null;

create table if not exists public.ingest_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  label text check (label is null or char_length(label) <= 60),
  account_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  foreign key (account_id, user_id) references public.accounts (id, user_id) on delete cascade
);
create index if not exists ingest_tokens_user on public.ingest_tokens (user_id);

drop trigger if exists ingest_tokens_touch on public.ingest_tokens;
create trigger ingest_tokens_touch before update on public.ingest_tokens for each row execute function private.touch_updated_at();

alter table public.ingest_tokens enable row level security;
alter table public.ingest_tokens force row level security;
revoke all on public.ingest_tokens from anon, public;
grant select, insert, update, delete on public.ingest_tokens to authenticated;
drop policy if exists ingest_tokens_select_own on public.ingest_tokens;
drop policy if exists ingest_tokens_insert_own on public.ingest_tokens;
drop policy if exists ingest_tokens_update_own on public.ingest_tokens;
drop policy if exists ingest_tokens_delete_own on public.ingest_tokens;
create policy ingest_tokens_select_own on public.ingest_tokens for select to authenticated using (user_id = (select auth.uid()));
create policy ingest_tokens_insert_own on public.ingest_tokens for insert to authenticated with check (user_id = (select auth.uid()));
create policy ingest_tokens_update_own on public.ingest_tokens for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy ingest_tokens_delete_own on public.ingest_tokens for delete to authenticated using (user_id = (select auth.uid()));

-- SMS go to an account in shekels (Israeli cards bill in ILS); a foreign-currency purchase is converted with the
-- user's own rate for the date and the original amount is kept in the notes.
create or replace function private.ingest_tokens_check() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select currency from public.accounts where id = new.account_id and user_id = new.user_id) is distinct from 'ILS' then
    raise exception 'קליטת SMS אפשרית לחשבון בשקלים בלבד' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists ingest_tokens_check on public.ingest_tokens;
create trigger ingest_tokens_check before insert or update of account_id on public.ingest_tokens
  for each row execute function private.ingest_tokens_check();

create or replace function public.ingest_card_transaction(
  p_token text, p_kind text, p_amount_minor bigint, p_currency text, p_date date, p_merchant text, p_raw text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  tok record; acc_currency text; ref text; amt bigint; rate numeric; cat uuid; sub uuid; note text; tx uuid; recent int;
  merchant text := nullif(btrim(left(coalesce(p_merchant, ''), 120)), '');
begin
  if p_token is null or char_length(p_token) < 20 or char_length(p_token) > 200 then
    raise exception 'invalid token' using errcode = '28000';
  end if;
  select * into tok from public.ingest_tokens
  where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') and revoked_at is null;
  if not found then raise exception 'invalid token' using errcode = '28000'; end if;

  if p_kind not in ('expense', 'refund') then raise exception 'סוג תנועה לא נתמך' using errcode = '22023'; end if;
  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor >= 100000000000 then
    raise exception 'סכום לא תקין' using errcode = '22023';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'מטבע לא תקין' using errcode = '22023'; end if;
  if p_date is null or p_date > current_date + 1 or p_date < current_date - 400 then raise exception 'תאריך לא תקין' using errcode = '22023'; end if;
  if p_raw is null or char_length(p_raw) = 0 or char_length(p_raw) > 1000 then raise exception 'הודעה לא תקינה' using errcode = '22023'; end if;

  -- at most 30 messages per 10 minutes per user
  select count(*) into recent from public.transactions
  where user_id = tok.user_id and source = 'sms' and created_at > now() - interval '10 minutes';
  if recent >= 30 then raise exception 'יותר מדי הודעות בזמן קצר' using errcode = '54000'; end if;

  -- the same SMS twice (a re-run automation) is recorded once
  ref := encode(sha256(convert_to(btrim(p_raw), 'UTF8')), 'hex');
  if exists (select 1 from public.transactions where user_id = tok.user_id and external_ref = ref) then
    update public.ingest_tokens set last_used_at = now() where id = tok.id;
    return jsonb_build_object('status', 'duplicate');
  end if;

  select currency into acc_currency from public.accounts where id = tok.account_id and user_id = tok.user_id;
  amt := p_amount_minor;
  if p_currency <> acc_currency then
    select r.rate_to_base into rate from public.exchange_rates r
    where r.user_id = tok.user_id and r.currency = p_currency and r.as_of <= p_date order by r.as_of desc limit 1;
    if rate is null then
      raise exception 'אין שער המרה ל-% בהגדרות. העסקה לא נרשמה.', p_currency using errcode = '23514';
    end if;
    amt := round(p_amount_minor * rate)::bigint;
    note := 'סכום מקורי: ' || to_char(p_amount_minor / 100.0, 'FM999999990.00') || ' ' || p_currency || ', שער ' || rate::text;
  end if;

  -- category: whatever this merchant was categorised as last time, otherwise "other expenses"
  if merchant is not null then
    select t.category_id, t.subcategory_id into cat, sub from public.transactions t
    where t.user_id = tok.user_id and t.type in ('expense', 'refund') and t.category_id is not null
      and lower(btrim(t.description)) = lower(merchant)
    order by t.date desc, t.created_at desc limit 1;
  end if;
  if cat is null then
    select id into cat from public.categories where user_id = tok.user_id and system_key = 'other_expense';
    sub := null;
  end if;

  insert into public.transactions (user_id, type, amount_minor, currency, date, account_id, category_id, subcategory_id,
                                   description, notes, source, external_ref)
  values (tok.user_id, p_kind, amt, acc_currency, p_date, tok.account_id, cat, sub,
          coalesce(merchant, 'עסקה מ-SMS'), note, 'sms', ref)
  returning id into tx;
  update public.ingest_tokens set last_used_at = now() where id = tok.id;

  return jsonb_build_object('status', 'created', 'id', tx, 'kind', p_kind, 'amount_minor', amt, 'currency', acc_currency,
    'merchant', merchant, 'category', (select name from public.categories where id = cat));
end $$;

revoke all on function public.ingest_card_transaction(text, text, bigint, text, date, text, text) from public;
grant execute on function public.ingest_card_transaction(text, text, bigint, text, date, text, text) to anon, authenticated;
revoke all on function private.ingest_tokens_check() from public, anon, authenticated;
