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
