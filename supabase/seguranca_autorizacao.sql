-- Proteções adicionais. Aplicar após os scripts de comandas e equipe.
-- Revisar e testar em homologação antes de aplicar em produção.
begin;

-- Não instalar parcialmente sobre um banco sem as validações anteriores.
do $$
declare requisito record;
begin
  for requisito in
    select * from (values
      ('comandas', 'validar_comanda'),
      ('comandas', 'registrar_responsaveis_comanda'),
      ('perfis', 'proteger_perfil'),
      ('pedido_itens', 'preparar_pedido_item'),
      ('pedido_itens', 'registrar_item_pronto')
    ) as r(tabela, trigger_nome)
  loop
    if not exists (
      select 1 from pg_trigger t
      where t.tgrelid = to_regclass(format('public.%I', requisito.tabela))
        and t.tgname = requisito.trigger_nome and t.tgenabled in ('O', 'A')
    ) then
      raise exception 'Trigger obrigatório ausente ou desativado: %.%',
        requisito.tabela, requisito.trigger_nome;
    end if;
  end loop;
end;
$$;

-- O histórico só é consultável pela equipe do bar, para um cliente com
-- comanda nesse local. O resumo considera apenas contas desse mesmo bar.
create or replace function public.historico_nao_paga(p_usuario uuid)
returns table (estabelecimento text, valor numeric, quando timestamptz, vezes int)
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not public.sou_staff()
     or public.meu_estabelecimento_id() is null
     or not exists (
       select 1 from public.comandas c
       where c.usuario_id = p_usuario
         and c.estabelecimento_id = public.meu_estabelecimento_id()
         and c.status in ('aguardando_liberacao', 'aberta', 'aguardando_pagamento')
     ) then
    return;
  end if;

  return query
  with nao_pagas as (
    select c.id, e.nome, coalesce(c.nao_paga_em, c.fechada_em, c.criada_em) as quando
    from public.comandas c
    join public.estabelecimentos e on e.id = c.estabelecimento_id
    where c.usuario_id = p_usuario
      and c.estabelecimento_id = public.meu_estabelecimento_id()
      and c.status = 'nao_paga'
  )
  select n.nome::text,
    coalesce((select sum(pi.quantidade * pi.preco_unitario)
              from public.pedidos p
              join public.pedido_itens pi on pi.pedido_id = p.id
              where p.comanda_id = n.id), 0)::numeric,
    n.quando, (select count(*) from nao_pagas)::int
  from nao_pagas n order by n.quando desc limit 1;
end;
$$;
revoke all on function public.historico_nao_paga(uuid) from public, anon;
grant execute on function public.historico_nao_paga(uuid) to authenticated;

-- Os triggers existentes validam o status e geram os campos de auditoria.
-- Impede alterações de outros campos por atualizações diretas da API.
create or replace function public.proteger_campos_comanda()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  campos_permitidos text[] := array['status', 'fechada_em', 'nao_paga_por',
    'nao_paga_em', 'liberada_por', 'liberada_em', 'pagamento_por', 'pagamento_em'];
begin
  -- Operações administrativas do banco podem não ter um usuário JWT.
  if auth.uid() is null then
    return new;
  end if;

  -- A correção da mesa acompanha exclusivamente a liberação pela equipe local.
  if old.status = 'aguardando_liberacao' and new.status = 'aberta'
     and public.sou_staff()
     and old.estabelecimento_id = public.meu_estabelecimento_id() then
    if new.mesa is distinct from old.mesa and
       (nullif(btrim(new.mesa), '') is null or length(btrim(new.mesa)) > 4) then
      raise exception 'Informe uma mesa válida.';
    end if;
    campos_permitidos := array_append(campos_permitidos, 'mesa');
  end if;

  if (to_jsonb(new) - campos_permitidos)
     is distinct from
     (to_jsonb(old) - campos_permitidos) then
    raise exception 'Campos da comanda não podem ser alterados.';
  end if;

  -- Sem transição, nenhum campo de auditoria pode mudar.
  if new.status is not distinct from old.status and
     (to_jsonb(new) is distinct from to_jsonb(old)) then
    raise exception 'Dados da comanda não podem ser alterados sem transição.';
  end if;
  return new;
end;
$$;
revoke all on function public.proteger_campos_comanda() from public, anon, authenticated;
-- Executa após os triggers existentes de validação e auditoria.
drop trigger if exists zz_proteger_campos_comanda on public.comandas;
create trigger zz_proteger_campos_comanda
  before update on public.comandas
  for each row execute function public.proteger_campos_comanda();

-- A equipe altera somente a etapa de preparo. Preço, quantidade e vínculo
-- permanecem iguais aos registrados no momento do pedido.
create or replace function public.proteger_atualizacao_item_pedido()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if (to_jsonb(new) - array['status', 'pronto_por', 'pronto_em'])
     is distinct from (to_jsonb(old) - array['status', 'pronto_por', 'pronto_em']) then
    raise exception 'Dados do item do pedido não podem ser alterados.';
  end if;

  if new.status is distinct from old.status and not coalesce(
    (old.status = 'novo' and new.status = 'em_andamento')
    or (old.status = 'em_andamento' and new.status = 'pronto'), false
  ) then
    raise exception 'Mudança de status do item não permitida.';
  end if;
  return new;
end;
$$;
revoke all on function public.proteger_atualizacao_item_pedido() from public, anon, authenticated;
drop trigger if exists zz_proteger_atualizacao_item_pedido on public.pedido_itens;
create trigger zz_proteger_atualizacao_item_pedido
  before update on public.pedido_itens
  for each row execute function public.proteger_atualizacao_item_pedido();

-- Exige identidade nas tabelas privadas mesmo se houver policies
-- permissivas antigas. As policies existentes continuam limitando cada linha.
do $$
declare tabela text;
begin
  foreach tabela in array array['perfis', 'comandas', 'pedidos', 'pedido_itens', 'alertas'] loop
    execute format('alter table public.%I enable row level security', tabela);
    execute format('drop policy if exists sessao_obrigatoria on public.%I', tabela);
    execute format('create policy sessao_obrigatoria on public.%I as restrictive for all to public using (auth.uid() is not null) with check (auth.uid() is not null)', tabela);
  end loop;
end;
$$;

-- Mesmo com uma policy permissiva antiga, cadastro direto só cria cliente.
drop policy if exists cadastro_sem_privilegio on public.perfis;
create policy cadastro_sem_privilegio on public.perfis as restrictive
  for insert to public
  with check (id = auth.uid() and tipo = 'cliente' and estabelecimento_id is null);

commit;
notify pgrst, 'reload schema';
