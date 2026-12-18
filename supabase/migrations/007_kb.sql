begin;
create table kb_access (
 customer uuid primary key references customers on delete cascade,
 editor uuid not null references auth.users,
 reviewer uuid not null references auth.users,
 check(editor<>reviewer)
);
create table kb_rules (
 version bigint generated always as identity primary key,
 rules jsonb not null, author uuid not null, created_at timestamptz default now()
);
create table kb_cases (
 customer uuid primary key references kb_access on delete cascade,
 source text not null,
 report jsonb not null,
 stage text not null check(stage in ('정리 중','검토 요청','수정 요청','그대로 유지','제안서 생성')),
 revision integer not null default 1,
 actor uuid not null, updated_at timestamptz default now()
);
alter table kb_access enable row level security;
alter table kb_rules enable row level security;
alter table kb_cases enable row level security;
revoke all on kb_access,kb_rules,kb_cases from public,anon,authenticated;
grant select on kb_access to service_role;
grant select,insert on kb_rules to service_role;
grant select,insert,update on kb_cases to service_role;
grant usage on sequence kb_rules_version_seq to service_role;
commit;
