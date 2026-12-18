begin;
-- Área privada de anexos restritos de visitas do Conecta.
-- Somente o servidor Apps Script usa a chave privada já existente.
-- Não conceder políticas de acesso direto a anon/authenticated para este bucket.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('conecta-visitas-evidencias','conecta-visitas-evidencias',false,5242880,array['image/jpeg','image/png','application/pdf'])
on conflict (id) do nothing;
do $$
begin
  if not exists (
    select 1 from storage.buckets
    where id='conecta-visitas-evidencias' and not public
      and file_size_limit=5242880
      and allowed_mime_types @> array['image/jpeg','image/png','application/pdf']::text[]
      and allowed_mime_types <@ array['image/jpeg','image/png','application/pdf']::text[]
  ) then
    raise exception 'Confirme a configuração privada do bucket de evidências antes de publicar.';
  end if;
end $$;
commit;
