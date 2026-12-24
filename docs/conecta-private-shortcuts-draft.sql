-- BR-094 — DRAFT, não executar sem autorização específica e validação em homologação.
-- Nova tabela independente. O Apps Script autentica a identidade corporativa ativa,
-- deriva o hash (id cadastral + e-mail) no servidor e usa a chave de serviço existente.
-- A API não é concedida a clientes anon/authenticated; nenhum RPC SQL público.
begin;
create table public.bacio_conecta_private_shortcuts (
  owner_key text primary key check (owner_key ~ '^[a-f0-9]{64}$'),
  revision bigint not null check (revision > 0 and revision <= 9007199254740991),
  shortcuts jsonb not null check (jsonb_typeof(shortcuts) = 'array'
    and jsonb_array_length(shortcuts) <= 200
    and octet_length(shortcuts::text) <= 220000)
);
alter table public.bacio_conecta_private_shortcuts enable row level security;
alter table public.bacio_conecta_private_shortcuts force row level security;
revoke all on table public.bacio_conecta_private_shortcuts from public, anon, authenticated, service_role;
grant select, insert, update on table public.bacio_conecta_private_shortcuts to service_role;
-- Nenhuma policy para anon/authenticated: RLS deny-all + ausência de grants.
do $$
begin
  if has_table_privilege('anon','public.bacio_conecta_private_shortcuts','SELECT')
     or has_table_privilege('anon','public.bacio_conecta_private_shortcuts','INSERT')
     or has_table_privilege('anon','public.bacio_conecta_private_shortcuts','UPDATE')
     or has_table_privilege('anon','public.bacio_conecta_private_shortcuts','DELETE')
     or has_table_privilege('authenticated','public.bacio_conecta_private_shortcuts','SELECT')
     or has_table_privilege('authenticated','public.bacio_conecta_private_shortcuts','INSERT')
     or has_table_privilege('authenticated','public.bacio_conecta_private_shortcuts','UPDATE')
     or has_table_privilege('authenticated','public.bacio_conecta_private_shortcuts','DELETE')
     or not has_table_privilege('service_role','public.bacio_conecta_private_shortcuts','SELECT')
     or not has_table_privilege('service_role','public.bacio_conecta_private_shortcuts','INSERT')
     or not has_table_privilege('service_role','public.bacio_conecta_private_shortcuts','UPDATE')
     or has_table_privilege('service_role','public.bacio_conecta_private_shortcuts','DELETE')
  then raise exception 'Privilégios inesperados. Migration revertida.';
  end if;
end $$;
commit;
-- Rollback operacional: flag CONECTA_PRIVATE_SHORTCUTS_ENABLED=false e volta ao deploy anterior.
-- Preserve a tabela para não apagar os favoritos de ninguém; DROP apenas se vazia e autorizado.
