-- Keep manual pilot permissions separate from dynamically authorized renewals.
-- Never manufacture permanent access rows when opening or saving a renewal.
begin;
set local lock_timeout = '5s';
alter table public.kb_cases
  add constraint kb_cases_crm_customer_fkey foreign key (customer)
    references public.customers(id) on delete cascade not valid;
alter table public.kb_cases validate constraint kb_cases_crm_customer_fkey;
alter table public.kb_cases drop constraint kb_cases_customer_fkey;
commit;
-- For rollback disable renewal access first. Retain this FK if any cases have
-- no manual assignment. Deleting an assignment now revokes manual access only.
