-- BR-075: private library of checklist models (Visits is the first supported application).
begin;
create table public.conecta_checklist_models (
  id uuid primary key default gen_random_uuid(),
  application text not null check (application in ('visitas')),
  name text not null check (length(btrim(name)) between 1 and 100),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 30),
  revision integer not null default 1 check (revision > 0),
  created_by text not null,
  updated_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index conecta_checklist_models_app_name_idx on public.conecta_checklist_models (application, lower(name));
alter table public.conecta_checklist_models enable row level security;
revoke all on table public.conecta_checklist_models from public, anon, authenticated, service_role;
grant select, insert, update on table public.conecta_checklist_models to service_role;
insert into public.conecta_checklist_models(application,name,items,created_by,updated_by)
values('visitas','Checklist de delivery','[["embalagens","Embalagens de delivery","Conferir estoque, tamanhos, vedação, lacres e montagem para transporte."],["acessos","Acesso às plataformas","Confirmar acesso e recuperação com a pessoa responsável em cada canal ativo. Nunca registrar senhas ou códigos."],["otter","Tablet e Otter","Conferir conexão, sincronização das lojas, toque e recebimento de pedidos."],["pdv","PDVs e integração","Conferir integração, impressão e fluxo de pedido até a expedição."],["cardapio","Gestão de cardápio","Conferir disponibilidade, motivos e previsões de retorno. Validar sabores e milkshakes nos dois cardápios quando aplicável."],["projecao","Planilha de projeção","Conferir projeções por dia, pico e campanha em relação à demanda real."],["pedidos","Pedidos e estoque","Conferir saldos, insumos críticos, pedidos da loja e previsão de recebimento."],["equipe","Escala e folgas","Conferir cobertura do delivery nos horários de pico, abertura e fechamento."],["plano","Plano operacional","Revisar papéis, preparo, conferência, expedição e contingência."],["cancelamentos","Cancelamentos e fechamentos","Revisar ocorrências e separar causas da loja, plataforma, logística e CD/TI."],["treinamento","Treinamento no local","Simular a rotina de conferência com a equipe e combinar como evitar reincidência."]]'::jsonb,'conecta','conecta');
commit;
