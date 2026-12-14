-- Canonical SIFUP schema (idempotent for fresh setups and additive upgrades).
-- Run `npm run db:schema` to apply this file plus db/migrations/20261028-court-payments.sql.

create table if not exists players (
  id text primary key,
  name text not null,
  nickname text not null default '',
  phone text not null default '',
  payment_plan text not null check (payment_plan in ('monthly', 'perMatch')),
  skill_level integer not null check (skill_level between 1 and 5),
  active boolean not null default true,
  short_name text not null default '',
  is_goalkeeper boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists private_team_rules (
  kind text not null check (kind in ('impact','apart','Arquero','Defensa','Mediocampista','Delantero')),
  a text not null references players(id) on delete cascade,
  b text not null references players(id) on delete cascade,
  value smallint not null check (value between -2 and 2),
  primary key (kind, a, b),
  check ((kind = 'impact' and a = b) or (kind <> 'impact' and a collate "C" < b collate "C")),
  check (kind <> 'apart' or value = 1)
);
revoke all on private_team_rules from public;

create table if not exists app_users (
  id text primary key,
  email text not null unique,
  password_hash text not null,
  role text not null default 'member' check (role in ('admin', 'member')),
  active boolean not null default true,
  player_id text references players(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists user_permissions (
  user_id text not null references app_users(id) on delete cascade,
  permission text not null check (permission in ('dashboard', 'matches', 'players', 'payments', 'standings', 'users')),
  primary key (user_id, permission)
);

create table if not exists matches (
  id text primary key,
  match_date date not null,
  match_time text not null,
  location text not null,
  status text not null check (status in ('open', 'confirmed', 'played', 'roster_locked', 'closed', 'suspended')),
  total_cost integer not null default 0,
  week_label text not null default '',
  month_key text not null default '',
  court_cost integer not null default 35000,
  court_prepaid boolean not null default false,
  notes text not null default '',
  match_format text not null default '7x7' check (match_format in ('clasico', 'rey_de_la_cancha', '7x7')),
  squad_target integer not null default 14,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists match_teams (
  id text primary key,
  match_id text not null references matches(id) on delete cascade,
  name text not null,
  color text not null default 'red' check (color in ('red', 'gold', 'green', 'cyan')),
  seq integer not null default 1,
  final_rank integer check (final_rank between 1 and 3),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (match_id, seq)
);

create table if not exists match_players (
  id text primary key,
  match_id text not null references matches(id) on delete cascade,
  player_id text references players(id) on delete set null,
  name text not null,
  phone text not null default '',
  attendance_status text not null check (attendance_status in ('confirmed', 'maybe', 'out', 'waitlist', 'banca', 'galleta')),
  payment_status text not null check (payment_status in ('paid', 'unpaid', 'promised')),
  amount_due integer not null default 0,
  amount_paid integer not null default 0,
  paid_at timestamptz,
  paid_date date,
  note text not null default '',
  team text not null check (team in ('A', 'B', 'none')),
  team_id text references match_teams(id) on delete set null,
  whatsapp_order integer,
  goals integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists match_results (
  id text primary key,
  match_id text not null unique references matches(id) on delete cascade,
  score_a integer not null default 0,
  score_b integer not null default 0,
  winner text not null check (winner in ('A', 'B', 'draw')),
  notes text not null default ''
);

create table if not exists match_games (
  id text primary key,
  match_id text not null references matches(id) on delete cascade,
  seq integer not null,
  home_team_id text not null references match_teams(id) on delete cascade,
  away_team_id text not null references match_teams(id) on delete cascade,
  waiting_team_id text references match_teams(id) on delete cascade,
  score_home integer not null default 0,
  score_away integer not null default 0,
  status text not null default 'in_progress' check (status in ('in_progress', 'finished')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  end_reason text check (end_reason in ('goal_diff', 'time_limit')),
  winner_team_id text references match_teams(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (match_id, seq)
);

create table if not exists monthly_payments (
  id text primary key,
  player_id text not null references players(id) on delete cascade,
  month_key text not null,
  expected_amount integer not null default 20000,
  amount_paid integer not null default 0,
  payment_status text not null check (payment_status in ('paid', 'unpaid', 'promised')),
  note text not null default '',
  paid_at timestamptz,
  paid_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (player_id, month_key)
);

create table if not exists club_finances (
  id text primary key,
  bank text not null,
  account text not null,
  email text not null,
  rut text not null,
  court_cost integer not null,
  prepaid_courts integer not null,
  prepaid_total integer not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists club_expenses (
  id text primary key,
  expense_date date not null,
  label text not null,
  amount integer not null,
  category text not null check (category in ('court', 'equipment', 'other')),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Additive upgrades for databases initialized before the columns above existed.
alter table players add column if not exists is_goalkeeper boolean not null default false;
alter table players add column if not exists position_profile jsonb;
alter table app_users add column if not exists player_id text references players(id) on delete set null;
-- Keep historical matches classic. The new defaults apply only to future inserts.
alter table matches add column if not exists match_format text not null default 'clasico';
alter table matches add column if not exists squad_target integer not null default 12;
alter table matches alter column match_format set default '7x7';
alter table matches alter column squad_target set default 14;
alter table matches drop constraint if exists matches_squad_target_check;
alter table matches drop constraint if exists matches_match_format_check;
alter table matches add constraint matches_match_format_check check (match_format in ('clasico', 'rey_de_la_cancha', '7x7'));
alter table match_players drop constraint if exists match_players_attendance_status_check;
alter table match_players add constraint match_players_attendance_status_check check (attendance_status in ('confirmed', 'maybe', 'out', 'waitlist', 'banca', 'galleta'));
alter table match_players add column if not exists whatsapp_order integer;
alter table match_players add column if not exists phone text not null default '';
alter table match_players add column if not exists team_id text references match_teams(id) on delete set null;
alter table match_players add column if not exists paid_at timestamptz;
alter table match_players add column if not exists paid_date date;
alter table monthly_payments add column if not exists paid_at timestamptz;
alter table monthly_payments add column if not exists paid_date date;

-- Append missing positions without renumbering existing WhatsApp lists.
with missing as (
  select id, match_id, row_number() over (partition by match_id order by created_at, id) as position
  from match_players where whatsapp_order is null or whatsapp_order = 0
), last_positions as (
  select match_id, max(whatsapp_order) as last_position from match_players
  where whatsapp_order > 0 group by match_id
)
update match_players p set whatsapp_order = coalesce(last_position, 0) + missing.position
from missing left join last_positions using (match_id)
where p.id = missing.id;

create unique index if not exists idx_app_users_player_id on app_users(player_id) where player_id is not null;
create index if not exists idx_match_players_match_id on match_players(match_id);
create index if not exists idx_match_players_player_id on match_players(player_id);
create index if not exists idx_match_players_whatsapp_order on match_players(match_id, whatsapp_order);
create index if not exists idx_match_players_team_id on match_players(team_id);
create index if not exists idx_match_teams_match_id on match_teams(match_id);
create index if not exists idx_match_games_match_id on match_games(match_id);
create index if not exists idx_matches_month_key on matches(month_key);
create index if not exists idx_monthly_payments_month_key on monthly_payments(month_key);
create index if not exists idx_club_expenses_expense_date on club_expenses(expense_date);
