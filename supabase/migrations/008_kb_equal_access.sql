-- Both UUID columns remain mandatory. Repeat one authorized UUID for a solo case.
-- No changes to table grants, RLS, user references, or existing cases.
begin;
set local lock_timeout = '5s';
lock table public.kb_access in access exclusive mode;
do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.kb_access'::regclass
      and conname = 'kb_access_check' and contype = 'c'
      and pg_get_expr(conbin, conrelid) = '(editor <> reviewer)'
  ) then
    raise exception 'Expected the original 007 kb_access_check constraint';
  end if;
end
$migration$;
alter table public.kb_access drop constraint kb_access_check;
commit;
