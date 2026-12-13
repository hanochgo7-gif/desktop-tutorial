-- VAULT: schema.
-- Money is always bigint in minor units (agorot / cents). Exchange rates are numeric and kept with their date,
-- and every transaction stores the rate it was booked at, so history never changes retroactively.
-- Every user-owned table carries user_id, and child rows reference parents by (id, user_id): a row can never point
-- at another user's account, category, asset or liability, even with a guessed id.

create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------- helpers
create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) <= 80),
  -- v1: reporting currency is ILS. Accounts, assets and liabilities can be in any ISO currency.
  base_currency char(3) not null default 'ILS' check (base_currency = 'ILS'),
  monthly_savings_target_minor bigint check (monthly_savings_target_minor is null or monthly_savings_target_minor >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- categories
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  parent_id uuid,
  kind text not null check (kind in ('income', 'expense')),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  icon text check (icon is null or char_length(icon) <= 40),
  color text check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  -- System categories the engine relies on: interest (loan interest), other_expense, other_income.
  system_key text check (system_key is null or system_key in ('interest', 'other_expense', 'other_income')),
  sort_order int not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, system_key),
  foreign key (parent_id, user_id) references public.categories (id, user_id) on delete cascade,
  check (parent_id is null or parent_id <> id)
);
create unique index categories_unique_name on public.categories
  (user_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), kind, lower(btrim(name)));

-- ---------------------------------------------------------------- accounts
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  type text not null check (type in ('bank', 'cash', 'savings', 'investment', 'brokerage', 'deposit', 'credit_card', 'other')),
  institution text check (institution is null or char_length(institution) <= 80),
  currency char(3) not null default 'ILS' check (currency ~ '^[A-Z]{3}$'),
  opening_balance_minor bigint not null default 0,
  opening_date date not null default current_date,
  archived boolean not null default false,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create unique index accounts_unique_name on public.accounts (user_id, lower(btrim(name)));

-- ---------------------------------------------------------------- exchange rates
create table public.exchange_rates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$' and currency <> 'ILS'),
  -- 1 unit of currency = rate_to_base ILS
  rate_to_base numeric(20, 10) not null check (rate_to_base > 0 and rate_to_base < 1000000),
  as_of date not null default current_date,
  source text not null default 'manual' check (source in ('manual')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, currency, as_of)
);
create index exchange_rates_lookup on public.exchange_rates (user_id, currency, as_of desc);

-- ---------------------------------------------------------------- assets
create table public.assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  -- Cash, bank and savings live in accounts (they are assets too, counted once, from the account balance).
  category text not null check (category in ('portfolio', 'stock', 'etf', 'fund', 'pension', 'deposit', 'real_estate', 'vehicle', 'crypto', 'other')),
  currency char(3) not null default 'ILS' check (currency ~ '^[A-Z]{3}$'),
  purchase_price_minor bigint check (purchase_price_minor is null or purchase_price_minor >= 0),
  purchase_date date,
  -- Cache of the latest snapshot, maintained by triggers. Change it by adding a snapshot.
  current_value_minor bigint not null default 0 check (current_value_minor >= 0),
  value_updated_at date,
  is_liquid boolean not null default false,
  archived boolean not null default false,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.asset_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  asset_id uuid not null,
  as_of date not null default current_date,
  value_minor bigint not null check (value_minor >= 0),
  note text check (note is null or char_length(note) <= 200),
  transaction_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (asset_id, user_id) references public.assets (id, user_id) on delete cascade
);
create index asset_snapshots_asset on public.asset_snapshots (asset_id, as_of desc, created_at desc);

-- ---------------------------------------------------------------- liabilities
create table public.liabilities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  type text not null check (type in ('loan', 'mortgage', 'credit', 'debt', 'future_payment', 'other')),
  lender text check (lender is null or char_length(lender) <= 80),
  currency char(3) not null default 'ILS' check (currency ~ '^[A-Z]{3}$'),
  original_amount_minor bigint not null check (original_amount_minor >= 0),
  current_balance_minor bigint not null check (current_balance_minor >= 0),
  interest_rate numeric(7, 4) check (interest_rate is null or (interest_rate >= 0 and interest_rate <= 100)),
  interest_type text not null default 'fixed' check (interest_type in ('fixed', 'variable', 'prime', 'cpi_linked', 'none')),
  start_date date,
  end_date date,
  monthly_payment_minor bigint check (monthly_payment_minor is null or monthly_payment_minor >= 0),
  next_payment_date date,
  archived boolean not null default false,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (end_date is null or start_date is null or end_date >= start_date)
);

-- ---------------------------------------------------------------- recurring transactions
create table public.recurring_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null check (type in ('income', 'expense', 'transfer')),
  amount_minor bigint not null check (amount_minor > 0),
  account_id uuid not null,
  to_account_id uuid,
  to_amount_minor bigint check (to_amount_minor is null or to_amount_minor > 0),
  category_id uuid,
  subcategory_id uuid,
  description text check (description is null or char_length(description) <= 120),
  frequency text not null default 'monthly' check (frequency in ('weekly', 'monthly', 'yearly')),
  interval_count int not null default 1 check (interval_count between 1 and 12),
  start_date date not null default current_date,
  next_date date not null,
  end_date date,
  active boolean not null default true,
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (account_id, user_id) references public.accounts (id, user_id) on delete cascade,
  foreign key (to_account_id, user_id) references public.accounts (id, user_id) on delete cascade,
  foreign key (category_id, user_id) references public.categories (id, user_id) on delete restrict,
  foreign key (subcategory_id, user_id) references public.categories (id, user_id) on delete set null (subcategory_id),
  check ((type = 'transfer') = (to_account_id is not null)),
  check (to_account_id is null or to_account_id <> account_id),
  check (type = 'transfer' or category_id is not null),
  check (end_date is null or end_date >= start_date)
);
create index recurring_due on public.recurring_transactions (user_id, next_date) where active;

-- ---------------------------------------------------------------- transactions
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null check (type in ('income', 'expense', 'transfer', 'refund', 'asset_purchase', 'asset_sale', 'liability_payment', 'adjustment')),
  -- In the currency of account_id. Positive, except balance adjustments which carry a sign.
  amount_minor bigint not null,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  -- Rate to ILS used for this transaction (filled from exchange_rates by trigger when not given).
  fx_rate numeric(20, 10) check (fx_rate > 0),
  amount_base_minor bigint not null default 0,
  date date not null default current_date,
  account_id uuid not null,
  to_account_id uuid,
  to_amount_minor bigint,
  category_id uuid,
  subcategory_id uuid,
  asset_id uuid,
  liability_id uuid,
  -- Asset purchases add to cost basis; sales remove the sold share of it.
  asset_cost_delta_minor bigint,
  realized_gain_minor bigint,
  refund_of_id uuid,
  recurring_id uuid,
  occurrence_date date,
  description text check (description is null or char_length(description) <= 120),
  notes text check (notes is null or char_length(notes) <= 1000),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (account_id, user_id) references public.accounts (id, user_id) on delete restrict,
  foreign key (to_account_id, user_id) references public.accounts (id, user_id) on delete restrict,
  foreign key (category_id, user_id) references public.categories (id, user_id) on delete restrict,
  foreign key (subcategory_id, user_id) references public.categories (id, user_id) on delete set null (subcategory_id),
  foreign key (asset_id, user_id) references public.assets (id, user_id) on delete restrict,
  foreign key (liability_id, user_id) references public.liabilities (id, user_id) on delete restrict,
  foreign key (refund_of_id, user_id) references public.transactions (id, user_id) on delete set null (refund_of_id),
  foreign key (recurring_id, user_id) references public.recurring_transactions (id, user_id) on delete set null (recurring_id),
  check ((type = 'adjustment' and amount_minor <> 0) or (type <> 'adjustment' and amount_minor > 0)),
  check (abs(amount_minor) < 100000000000000),
  check ((type = 'transfer') = (to_account_id is not null)),
  check (to_account_id is null or to_account_id <> account_id),
  check (type <> 'transfer' or to_amount_minor > 0),
  check (type not in ('income', 'expense', 'refund') or category_id is not null),
  check ((type in ('asset_purchase', 'asset_sale')) = (asset_id is not null)),
  check ((type = 'liability_payment') = (liability_id is not null)),
  check (refund_of_id is null or type = 'refund'),
  unique (recurring_id, occurrence_date)
);
create index transactions_user_date on public.transactions (user_id, date desc, created_at desc);
create index transactions_account on public.transactions (account_id);
create index transactions_to_account on public.transactions (to_account_id) where to_account_id is not null;
create index transactions_category on public.transactions (category_id);
create index transactions_asset on public.transactions (asset_id) where asset_id is not null;
create index transactions_liability on public.transactions (liability_id) where liability_id is not null;

alter table public.asset_snapshots
  add foreign key (transaction_id, user_id) references public.transactions (id, user_id) on delete cascade;

create table public.liability_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  liability_id uuid not null,
  transaction_id uuid not null unique,
  date date not null,
  principal_minor bigint not null check (principal_minor >= 0),
  interest_minor bigint not null check (interest_minor >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (principal_minor + interest_minor > 0),
  foreign key (liability_id, user_id) references public.liabilities (id, user_id) on delete cascade,
  foreign key (transaction_id, user_id) references public.transactions (id, user_id) on delete cascade
);
create index liability_payments_liability on public.liability_payments (liability_id, date desc);

-- ---------------------------------------------------------------- budgets
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  -- null category = the overall monthly budget
  category_id uuid,
  amount_minor bigint not null check (amount_minor >= 0 and amount_minor < 100000000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (category_id, user_id) references public.categories (id, user_id) on delete cascade,
  unique nulls not distinct (user_id, month, category_id)
);

-- ---------------------------------------------------------------- goals
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  kind text not null check (kind in ('net_worth', 'savings', 'emergency_fund', 'purchase', 'debt_payoff', 'investment', 'other')),
  target_minor bigint not null check (target_minor > 0 and target_minor < 100000000000000),
  -- Manual progress; ignored when the goal is linked (net worth, an account or a liability).
  current_minor bigint not null default 0 check (current_minor >= 0),
  target_date date,
  monthly_contribution_minor bigint check (monthly_contribution_minor is null or monthly_contribution_minor >= 0),
  status text not null default 'active' check (status in ('active', 'achieved', 'paused', 'cancelled')),
  linked_account_id uuid,
  linked_liability_id uuid,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (linked_account_id, user_id) references public.accounts (id, user_id) on delete set null (linked_account_id),
  foreign key (linked_liability_id, user_id) references public.liabilities (id, user_id) on delete set null (linked_liability_id),
  check (kind <> 'debt_payoff' or linked_account_id is null)
);

-- ---------------------------------------------------------------- audit log
create table public.audit_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  table_name text not null,
  row_id uuid,
  action text not null check (action in ('UPDATE', 'DELETE')),
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_user on public.audit_log (user_id, created_at desc);

-- ---------------------------------------------------------------- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['profiles', 'categories', 'accounts', 'exchange_rates', 'assets', 'asset_snapshots', 'liabilities',
                           'recurring_transactions', 'transactions', 'liability_payments', 'budgets', 'goals'] loop
    execute format('create trigger %I before update on public.%I for each row execute function private.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;
