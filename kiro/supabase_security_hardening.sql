-- SGM security hardening: prevent users from changing another account's displayed identity.
-- Apply to the Glob Defenders Supabase project after supabase_setup.sql.
-- Safe to re-run. Does not change existing usernames or level ownership.

begin;

alter table public.sgm_links enable row level security;

drop policy if exists "sgm_links_insert_own" on public.sgm_links;
drop policy if exists "sgm_links_update_own" on public.sgm_links;
drop policy if exists "sgm_links_delete_own" on public.sgm_links;

revoke all on public.sgm_links from public, anon, authenticated;
grant select on public.sgm_links to authenticated;

create or replace function public.link_super_glob_maker_account(p_username text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_username text := trim(coalesce(p_username, ''));
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  select lower(u.email) into v_email
    from auth.users u
    where u.id = auth.uid();

  if v_email is null
     or v_email !~ '^[a-z0-9_.-]{3,24}@accounts[.]glob-defenders[.]invalid$' then
    raise exception 'La cuenta de Glob Defenders no tiene un nombre válido';
  end if;

  if lower(v_username) !~ '^[a-z0-9_.-]{3,24}$'
     or lower(v_username) <> split_part(v_email, '@', 1) then
    raise exception 'El nombre debe coincidir con la cuenta autenticada';
  end if;

  insert into public.sgm_links (user_id, username)
    values (auth.uid(), v_username)
    on conflict (user_id) do update set username = excluded.username;
end;
$$;

revoke all on function public.link_super_glob_maker_account(text) from public;
grant execute on function public.link_super_glob_maker_account(text) to authenticated;

commit;
