-- VAULT: server-side rules. These run in the database, so no client (or bug in the app) can bypass them.
-- Trigger and RPC functions are SECURITY INVOKER: they run as the signed-in user, under RLS.
-- Only the new-user seed and the audit writer are SECURITY DEFINER, with an empty search_path.

-- ---------------------------------------------------------------- exchange rate lookup
-- Rate of p_currency to ILS on p_date: the latest rate on or before the date. Null when none exists.
create or replace function public.fx_rate_on(p_currency text, p_date date) returns numeric
language sql stable set search_path = '' as $$
  select case when p_currency = 'ILS' then 1::numeric else (
    select r.rate_to_base from public.exchange_rates r
    where r.user_id = (select auth.uid()) and r.currency = p_currency and r.as_of <= p_date
    order by r.as_of desc limit 1) end
$$;

-- ---------------------------------------------------------------- categories: kind and parent consistency
create or replace function private.categories_check() returns trigger
language plpgsql set search_path = '' as $$
declare parent_kind text; parent_parent uuid;
begin
  if new.parent_id is not null then
    select kind, parent_id into parent_kind, parent_parent from public.categories where id = new.parent_id and user_id = new.user_id;
    if parent_kind is distinct from new.kind then
      raise exception 'תת-קטגוריה חייבת להיות מאותו סוג כמו קטגוריית האב' using errcode = '23514';
    end if;
    if parent_parent is not null then
      raise exception 'אפשר ליצור תת-קטגוריה ברמה אחת בלבד' using errcode = '23514';
    end if;
  end if;
  if tg_op = 'UPDATE' and old.system_key is not null and (new.system_key is distinct from old.system_key or new.kind <> old.kind) then
    raise exception 'לא ניתן לשנות קטגוריית מערכת' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger categories_check before insert or update on public.categories
  for each row execute function private.categories_check();

create or replace function private.categories_protect_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Allowed when the whole user is being deleted (the auth.users cascade).
  if old.system_key is not null and exists (select 1 from auth.users where id = old.user_id) then
    raise exception 'לא ניתן למחוק קטגוריית מערכת' using errcode = '23514';
  end if;
  return old;
end $$;
create trigger categories_protect_delete before delete on public.categories
  for each row execute function private.categories_protect_delete();

-- ---------------------------------------------------------------- transactions: validation and base amount
create or replace function private.transactions_before_write() returns trigger
language plpgsql set search_path = '' as $$
declare
  acc_currency text; to_currency text; c_kind text; c_parent uuid; sub_parent uuid; other_currency text;
begin
  select currency into acc_currency from public.accounts where id = new.account_id and user_id = new.user_id;
  if acc_currency is null then
    raise exception 'החשבון לא נמצא' using errcode = '23503';
  end if;
  if new.currency is null then new.currency := acc_currency; end if;
  if new.currency <> acc_currency then
    raise exception 'מטבע התנועה (%) חייב להיות מטבע החשבון (%)', new.currency, acc_currency using errcode = '23514';
  end if;

  if new.type = 'transfer' then
    select currency into to_currency from public.accounts where id = new.to_account_id and user_id = new.user_id;
    if to_currency is null then raise exception 'חשבון היעד לא נמצא' using errcode = '23503'; end if;
    if new.to_amount_minor is null then
      if to_currency <> acc_currency then
        raise exception 'בהעברה בין מטבעות שונים יש להזין את הסכום שהתקבל בחשבון היעד' using errcode = '23514';
      end if;
      new.to_amount_minor := new.amount_minor;
    elsif to_currency = acc_currency and new.to_amount_minor <> new.amount_minor then
      raise exception 'בהעברה באותו מטבע הסכום שיצא חייב להיות שווה לסכום שנכנס' using errcode = '23514';
    end if;
  else
    new.to_amount_minor := null;
  end if;

  if new.category_id is not null then
    select kind, parent_id into c_kind, c_parent from public.categories where id = new.category_id and user_id = new.user_id;
    if c_parent is not null then
      -- a subcategory was given as the category: normalise to (parent, sub)
      new.subcategory_id := new.category_id;
      new.category_id := c_parent;
      select kind into c_kind from public.categories where id = new.category_id;
    end if;
    if (new.type = 'income' and c_kind <> 'income') or (new.type in ('expense', 'refund', 'liability_payment') and c_kind <> 'expense') then
      raise exception 'הקטגוריה לא מתאימה לסוג התנועה' using errcode = '23514';
    end if;
    if new.type in ('transfer', 'asset_purchase', 'asset_sale', 'adjustment') then
      new.category_id := null;
      new.subcategory_id := null;
    end if;
  end if;
  if new.subcategory_id is not null then
    select parent_id into sub_parent from public.categories where id = new.subcategory_id and user_id = new.user_id;
    if sub_parent is distinct from new.category_id then
      raise exception 'תת-הקטגוריה לא שייכת לקטגוריה שנבחרה' using errcode = '23514';
    end if;
  end if;

  if new.asset_id is not null then
    select currency into other_currency from public.assets where id = new.asset_id and user_id = new.user_id;
    if other_currency <> acc_currency then
      raise exception 'מטבע הנכס חייב להיות זהה למטבע החשבון' using errcode = '23514';
    end if;
  end if;
  if new.liability_id is not null then
    select currency into other_currency from public.liabilities where id = new.liability_id and user_id = new.user_id;
    if other_currency <> acc_currency then
      raise exception 'מטבע ההתחייבות חייב להיות זהה למטבע החשבון' using errcode = '23514';
    end if;
  end if;

  -- Exchange rate: ILS is always 1. Otherwise keep a given rate, or look up the rate for the date.
  if new.currency = 'ILS' then
    new.fx_rate := 1;
  elsif new.fx_rate is null
     or (tg_op = 'UPDATE' and new.fx_rate = old.fx_rate and (new.date <> old.date or new.currency <> old.currency)) then
    new.fx_rate := public.fx_rate_on(new.currency, new.date);
    if new.fx_rate is null then
      raise exception 'אין שער המרה ל-% בתאריך % או לפניו. יש להזין שער בהגדרות.', new.currency, new.date using errcode = '23514';
    end if;
  end if;
  new.amount_base_minor := round(new.amount_minor * new.fx_rate)::bigint;

  if tg_op = 'UPDATE' and old.type in ('asset_purchase', 'asset_sale', 'liability_payment', 'adjustment') and (
       new.type <> old.type or new.amount_minor <> old.amount_minor or new.account_id <> old.account_id
       or new.asset_id is distinct from old.asset_id or new.liability_id is distinct from old.liability_id) then
    raise exception 'בתנועה מסוג זה אפשר לערוך רק תיאור, הערות ותגיות. כדי לשנות סכום יש למחוק ולהזין מחדש.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and new.type <> old.type and (old.type in ('asset_purchase', 'asset_sale', 'liability_payment', 'adjustment')
       or new.type in ('asset_purchase', 'asset_sale', 'liability_payment', 'adjustment')) then
    raise exception 'לא ניתן לשנות את סוג התנועה' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' and new.type in ('asset_purchase', 'asset_sale', 'liability_payment', 'adjustment')
     and coalesce(current_setting('vault.compound', true), '') <> 'on' then
    raise exception 'תנועה מסוג זה נרשמת דרך הפעולה הייעודית בלבד' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger transactions_before_write before insert or update on public.transactions
  for each row execute function private.transactions_before_write();

-- ---------------------------------------------------------------- account balance (authoritative, mirrors the TS engine)
create or replace function public.account_balance(p_account_id uuid, p_as_of date default current_date) returns bigint
language sql stable set search_path = '' as $$
  select case when a.opening_date <= p_as_of then a.opening_balance_minor else 0 end
    + coalesce((
      select sum(case
        when t.to_account_id = a.id then t.to_amount_minor
        when t.type in ('income', 'refund', 'asset_sale', 'adjustment') then t.amount_minor
        else -t.amount_minor end)
      from public.transactions t
      where (t.account_id = a.id or t.to_account_id = a.id) and t.date <= p_as_of), 0)::bigint
  from public.accounts a where a.id = p_account_id
$$;

-- ---------------------------------------------------------------- assets: value comes from snapshots
create or replace function private.assets_after_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.current_value_minor > 0 then
    insert into public.asset_snapshots (user_id, asset_id, as_of, value_minor, note)
    values (new.user_id, new.id, coalesce(new.value_updated_at, current_date), new.current_value_minor, 'שווי פתיחה');
  end if;
  return new;
end $$;
create trigger assets_after_insert after insert on public.assets
  for each row execute function private.assets_after_insert();

create or replace function private.assets_guard_value() returns trigger
language plpgsql set search_path = '' as $$
begin
  if pg_trigger_depth() = 1 and (new.current_value_minor <> old.current_value_minor or new.value_updated_at is distinct from old.value_updated_at) then
    raise exception 'שווי הנכס מתעדכן דרך עדכון שווי (היסטוריית שווי)' using errcode = '23514';
  end if;
  if new.currency <> old.currency and exists (select 1 from public.asset_snapshots where asset_id = old.id) then
    raise exception 'לא ניתן לשנות מטבע של נכס שיש לו היסטוריית שווי' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger assets_guard_value before update on public.assets
  for each row execute function private.assets_guard_value();

create or replace function private.asset_snapshots_sync() returns trigger
language plpgsql set search_path = '' as $$
declare a uuid := coalesce(new.asset_id, old.asset_id); v bigint; d date;
begin
  select s.value_minor, s.as_of into v, d from public.asset_snapshots s
  where s.asset_id = a order by s.as_of desc, s.created_at desc limit 1;
  update public.assets set current_value_minor = coalesce(v, 0), value_updated_at = d where id = a;
  return null;
end $$;
create trigger asset_snapshots_sync after insert or update or delete on public.asset_snapshots
  for each row execute function private.asset_snapshots_sync();

-- ---------------------------------------------------------------- liabilities: payments move the balance
create or replace function private.liability_payments_sync() returns trigger
language plpgsql set search_path = '' as $$
declare nxt date;
begin
  if tg_op = 'INSERT' then
    select next_payment_date into nxt from public.liabilities where id = new.liability_id;
    -- a payment on or after the due date moves the next due date forward
    while nxt is not null and nxt <= new.date loop
      nxt := (nxt + interval '1 month')::date;
    end loop;
    update public.liabilities set current_balance_minor = current_balance_minor - new.principal_minor, next_payment_date = nxt
    where id = new.liability_id;
  elsif tg_op = 'DELETE' then
    update public.liabilities set current_balance_minor = current_balance_minor + old.principal_minor where id = old.liability_id;
  end if;
  return null;
end $$;
create trigger liability_payments_sync after insert or delete on public.liability_payments
  for each row execute function private.liability_payments_sync();

create or replace function private.liability_payments_no_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'לא ניתן לערוך תשלום. יש למחוק את התנועה ולהזין מחדש.' using errcode = '23514';
end $$;
create trigger liability_payments_no_update before update of principal_minor, interest_minor, liability_id on public.liability_payments
  for each row execute function private.liability_payments_no_update();

-- ---------------------------------------------------------------- compound operations (atomic)
create or replace function public.record_asset_purchase(
  p_account_id uuid, p_asset_id uuid, p_amount_minor bigint, p_date date default current_date,
  p_description text default null, p_notes text default null
) returns uuid
language plpgsql set search_path = '' as $$
declare tx uuid; cur_value bigint; last_date date; a_name text; uid uuid := auth.uid();
begin
  if p_amount_minor is null or p_amount_minor <= 0 then raise exception 'סכום הרכישה חייב להיות חיובי' using errcode = '23514'; end if;
  select current_value_minor, value_updated_at, name into cur_value, last_date, a_name from public.assets where id = p_asset_id and user_id = uid for update;
  if not found then raise exception 'הנכס לא נמצא' using errcode = '23503'; end if;
  if last_date is not null and p_date < last_date then
    raise exception 'תאריך הרכישה מוקדם מעדכון השווי האחרון של הנכס (%)', last_date using errcode = '23514';
  end if;
  perform set_config('vault.compound', 'on', true);
  insert into public.transactions (user_id, type, amount_minor, date, account_id, asset_id, asset_cost_delta_minor, description, notes)
  values (uid, 'asset_purchase', p_amount_minor, p_date, p_account_id, p_asset_id, p_amount_minor,
          coalesce(nullif(btrim(p_description), ''), 'רכישת ' || a_name), p_notes)
  returning id into tx;
  perform set_config('vault.compound', 'off', true);
  insert into public.asset_snapshots (user_id, asset_id, as_of, value_minor, note, transaction_id)
  values (uid, p_asset_id, p_date, cur_value + p_amount_minor, 'רכישה', tx);
  return tx;
end $$;

-- Sale proceeds go to the account. The sold share of cost basis is proceeds / value before the sale (all of it when
-- p_sell_all). Realized gain = proceeds - cost of the sold share. It is not income from work and not cash flow income.
create or replace function public.record_asset_sale(
  p_account_id uuid, p_asset_id uuid, p_amount_minor bigint, p_date date default current_date,
  p_sell_all boolean default false, p_description text default null, p_notes text default null
) returns uuid
language plpgsql set search_path = '' as $$
declare tx uuid; cur_value bigint; last_date date; base_cost bigint; cost bigint; cost_part bigint; share numeric; a_name text; uid uuid := auth.uid();
begin
  if p_amount_minor is null or p_amount_minor <= 0 then raise exception 'סכום המכירה חייב להיות חיובי' using errcode = '23514'; end if;
  select current_value_minor, value_updated_at, purchase_price_minor, name into cur_value, last_date, base_cost, a_name
  from public.assets where id = p_asset_id and user_id = uid for update;
  if not found then raise exception 'הנכס לא נמצא' using errcode = '23503'; end if;
  if last_date is not null and p_date < last_date then
    raise exception 'תאריך המכירה מוקדם מעדכון השווי האחרון של הנכס (%)', last_date using errcode = '23514';
  end if;
  if cur_value <= 0 then raise exception 'לנכס אין שווי למכירה. יש לעדכן שווי לפני המכירה.' using errcode = '23514'; end if;
  if not p_sell_all and p_amount_minor > cur_value then
    raise exception 'סכום המכירה גבוה מהשווי הרשום. סמנו "מכירת כל הנכס" או עדכנו שווי קודם.' using errcode = '23514';
  end if;
  share := case when p_sell_all then 1 else p_amount_minor::numeric / cur_value end;
  select coalesce(base_cost, 0) + coalesce(sum(t.asset_cost_delta_minor), 0) into cost
  from public.transactions t where t.asset_id = p_asset_id and t.user_id = uid;
  cost_part := round(greatest(cost, 0) * share)::bigint;
  perform set_config('vault.compound', 'on', true);
  insert into public.transactions (user_id, type, amount_minor, date, account_id, asset_id, asset_cost_delta_minor, realized_gain_minor, description, notes)
  values (uid, 'asset_sale', p_amount_minor, p_date, p_account_id, p_asset_id, -cost_part,
          case when base_cost is null and not exists (select 1 from public.transactions where asset_id = p_asset_id and type = 'asset_purchase') then null
               else p_amount_minor - cost_part end,
          coalesce(nullif(btrim(p_description), ''), 'מכירת ' || a_name), p_notes)
  returning id into tx;
  perform set_config('vault.compound', 'off', true);
  insert into public.asset_snapshots (user_id, asset_id, as_of, value_minor, note, transaction_id)
  values (uid, p_asset_id, p_date, case when p_sell_all then 0 else cur_value - p_amount_minor end, 'מכירה', tx);
  return tx;
end $$;

-- Principal reduces the liability (not an expense). Interest is an expense in the system "interest" category.
create or replace function public.record_liability_payment(
  p_account_id uuid, p_liability_id uuid, p_principal_minor bigint, p_interest_minor bigint default 0,
  p_date date default current_date, p_description text default null, p_notes text default null
) returns uuid
language plpgsql set search_path = '' as $$
declare tx uuid; bal bigint; interest_cat uuid; l_name text; uid uuid := auth.uid();
begin
  p_interest_minor := coalesce(p_interest_minor, 0);
  if p_principal_minor is null or p_principal_minor < 0 or p_interest_minor < 0 or p_principal_minor + p_interest_minor <= 0 then
    raise exception 'יש להזין קרן ו/או ריבית בסכום חיובי' using errcode = '23514';
  end if;
  select current_balance_minor, name into bal, l_name from public.liabilities where id = p_liability_id and user_id = uid for update;
  if not found then raise exception 'ההתחייבות לא נמצאה' using errcode = '23503'; end if;
  if p_principal_minor > bal then
    raise exception 'החזר הקרן גבוה מיתרת ההתחייבות' using errcode = '23514';
  end if;
  select id into interest_cat from public.categories where user_id = uid and system_key = 'interest';
  perform set_config('vault.compound', 'on', true);
  insert into public.transactions (user_id, type, amount_minor, date, account_id, liability_id, category_id, description, notes)
  values (uid, 'liability_payment', p_principal_minor + p_interest_minor, p_date, p_account_id, p_liability_id,
          interest_cat, coalesce(nullif(btrim(p_description), ''), 'תשלום ' || l_name), p_notes)
  returning id into tx;
  perform set_config('vault.compound', 'off', true);
  insert into public.liability_payments (user_id, liability_id, transaction_id, date, principal_minor, interest_minor)
  values (uid, p_liability_id, tx, p_date, p_principal_minor, p_interest_minor);
  return tx;
end $$;

-- Reconciliation: books the difference between the real balance and the computed one, documented, outside cash flow.
create or replace function public.record_balance_adjustment(
  p_account_id uuid, p_actual_balance_minor bigint, p_date date default current_date, p_notes text default null
) returns uuid
language plpgsql set search_path = '' as $$
declare tx uuid; computed bigint; diff bigint; uid uuid := auth.uid();
begin
  if not exists (select 1 from public.accounts where id = p_account_id and user_id = uid) then
    raise exception 'החשבון לא נמצא' using errcode = '23503';
  end if;
  computed := public.account_balance(p_account_id, p_date);
  diff := p_actual_balance_minor - computed;
  if diff = 0 then raise exception 'היתרה כבר תואמת, אין צורך בהתאמה' using errcode = '23514'; end if;
  perform set_config('vault.compound', 'on', true);
  insert into public.transactions (user_id, type, amount_minor, date, account_id, description, notes)
  values (uid, 'adjustment', diff, p_date, p_account_id, 'התאמת יתרה',
          concat_ws(' · ', 'יתרה מחושבת ' || computed || ', יתרה בפועל ' || p_actual_balance_minor || ' (ביחידות מטבע קטנות)', nullif(btrim(p_notes), '')))
  returning id into tx;
  perform set_config('vault.compound', 'off', true);
  return tx;
end $$;

-- ---------------------------------------------------------------- recurring: create due occurrences, idempotent
create or replace function public.materialize_recurring(p_today date default current_date) returns int
language plpgsql set search_path = '' as $$
declare r record; d date; created int := 0; guard int; uid uuid := auth.uid(); anchor_day int;
begin
  for r in select * from public.recurring_transactions
           where user_id = uid and active and next_date <= p_today for update loop
    d := r.next_date; guard := 0;
    anchor_day := extract(day from r.start_date);
    while d <= p_today and (r.end_date is null or d <= r.end_date) and guard < 120 loop
      insert into public.transactions (user_id, type, amount_minor, date, account_id, to_account_id, to_amount_minor,
                                       category_id, subcategory_id, description, tags, recurring_id, occurrence_date)
      values (uid, r.type, r.amount_minor, d, r.account_id, r.to_account_id, r.to_amount_minor,
              r.category_id, r.subcategory_id, r.description, r.tags, r.id, d)
      on conflict (recurring_id, occurrence_date) do nothing;
      if found then created := created + 1; end if;
      guard := guard + 1;
      d := case r.frequency
        when 'weekly' then d + 7 * r.interval_count
        when 'monthly' then (d + make_interval(months => r.interval_count))::date
        else (d + make_interval(years => r.interval_count))::date end;
      -- keep the start date's day: a payment on the 31st stays on the last day of short months instead of drifting
      if r.frequency = 'monthly' and anchor_day > extract(day from d) then
        d := least((date_trunc('month', d) + make_interval(days => anchor_day - 1))::date,
                   (date_trunc('month', d) + interval '1 month' - interval '1 day')::date);
      end if;
    end loop;
    update public.recurring_transactions set next_date = d,
      active = case when r.end_date is not null and d > r.end_date then false else active end
    where id = r.id;
  end loop;
  return created;
end $$;

-- ---------------------------------------------------------------- audit log (writes as definer; readable by owner)
create or replace function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    insert into public.audit_log (user_id, table_name, row_id, action, old_data, new_data)
    values (old.user_id, tg_table_name, old.id, 'UPDATE', to_jsonb(old), to_jsonb(new));
    return new;
  else
    -- skip rows removed because the whole user is being deleted
    if exists (select 1 from auth.users where id = old.user_id) then
      insert into public.audit_log (user_id, table_name, row_id, action, old_data)
      values (old.user_id, tg_table_name, old.id, 'DELETE', to_jsonb(old));
    end if;
    return old;
  end if;
end $$;
revoke all on function private.audit() from public;

do $$
declare t text;
begin
  foreach t in array array['accounts', 'transactions', 'assets', 'asset_snapshots', 'liabilities', 'liability_payments',
                           'goals', 'budgets', 'recurring_transactions', 'exchange_rates', 'categories'] loop
    execute format('create trigger %I after update or delete on public.%I for each row execute function private.audit()', t || '_audit', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- new user: profile and default categories
create or replace function private.seed_user(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p uuid; e record; s text;
begin
  insert into public.profiles (id) values (uid) on conflict (id) do nothing;
  if exists (select 1 from public.categories where user_id = uid) then return; end if;

  for e in select * from (values
    (1,  'expense', 'דיור',            'home',          '#7c8ba1', null, array['שכירות', 'ארנונה', 'חשמל', 'מים', 'גז', 'ועד בית', 'תחזוקה ותיקונים']),
    (2,  'expense', 'מזון',            'shopping-cart', '#5f9e7f', null, array['סופרמרקט', 'שוק, ירקות ופירות']),
    (3,  'expense', 'מסעדות ובתי קפה', 'utensils',      '#c08a4a', null, array['מסעדות', 'בתי קפה', 'משלוחים']),
    (4,  'expense', 'רכב ותחבורה',     'car',           '#5b8fa8', null, array['דלק', 'חניה', 'תחבורה ציבורית', 'טיפולים ותיקונים', 'רישוי וביטוח רכב']),
    (5,  'expense', 'קניות',           'shopping-bag',  '#a7799b', null, array['ביגוד והנעלה', 'בית ואלקטרוניקה', 'מתנות']),
    (6,  'expense', 'בריאות',          'heart-pulse',   '#c26d6d', null, array['קופת חולים', 'תרופות', 'רפואת שיניים']),
    (7,  'expense', 'בילויים',         'party-popper',  '#4fa3a0', null, array[]::text[]),
    (8,  'expense', 'לימודים',         'graduation-cap','#8f86c9', null, array[]::text[]),
    (9,  'expense', 'מנויים',          'repeat',        '#9a8f6b', null, array['טלפון ואינטרנט', 'סטרימינג', 'תוכנה ושירותים']),
    (10, 'expense', 'נסיעות',          'plane',         '#6a9bc9', null, array[]::text[]),
    (11, 'expense', 'ביטוחים',         'shield',        '#76858f', null, array[]::text[]),
    (12, 'expense', 'ריבית ועמלות',     'percent',       '#9a6b5b', 'interest', array[]::text[]),
    (13, 'expense', 'הוצאות אחרות',    'circle-ellipsis','#858a87', 'other_expense', array[]::text[]),
    (20, 'income',  'משכורת',          'briefcase',     '#3f9a73', null, array[]::text[]),
    (21, 'income',  'עצמאי ועסק',      'store',         '#4c8f9e', null, array[]::text[]),
    (22, 'income',  'דיבידנדים וריבית', 'trending-up',   '#6f9a4c', null, array[]::text[]),
    (23, 'income',  'הכנסה משכירות',   'key-round',     '#8a8f5a', null, array[]::text[]),
    (24, 'income',  'קצבאות והחזרי מס', 'landmark',      '#6b86a8', null, array[]::text[]),
    (25, 'income',  'מתנות',           'gift',          '#a8798f', null, array[]::text[]),
    (26, 'income',  'הכנסה אחרת',      'circle-plus',   '#858a87', 'other_income', array[]::text[])
  ) as v(ord, kind, name, icon, color, skey, subs) loop
    insert into public.categories (user_id, kind, name, icon, color, system_key, sort_order)
    values (uid, e.kind, e.name, e.icon, e.color, e.skey, e.ord) returning id into p;
    foreach s in array e.subs loop
      insert into public.categories (user_id, parent_id, kind, name, color, sort_order)
      values (uid, p, e.kind, s, e.color, e.ord);
    end loop;
  end loop;
end $$;
revoke all on function private.seed_user(uuid) from public;

create or replace function private.on_auth_user_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.seed_user(new.id);
  return new;
end $$;
revoke all on function private.on_auth_user_created() from public;

drop trigger if exists vault_on_auth_user_created on auth.users;
create trigger vault_on_auth_user_created after insert on auth.users
  for each row execute function private.on_auth_user_created();

-- Lets a signed-in user restore their defaults (e.g. a user created before this migration).
create or replace function public.ensure_profile() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  perform private.seed_user(auth.uid());
end $$;
