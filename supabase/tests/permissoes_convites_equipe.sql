-- Executar em banco de teste após permissoes_convites_equipe.sql.
-- Requer gerente com atendente no mesmo bar e cliente elegível.
-- Todas as alterações são revertidas.
begin;

do $$
declare
  gerente record;
  atendente record;
  cliente record;
  convite public.convites_equipe;
  falhou boolean;
begin
  if has_table_privilege('authenticated', 'public.permissoes_convites_equipe', 'SELECT')
     or has_table_privilege('authenticated', 'public.permissoes_convites_equipe', 'INSERT')
     or has_table_privilege('authenticated', 'public.permissoes_convites_equipe', 'UPDATE')
     or has_function_privilege('anon', 'public.definir_permissao_convites_equipe(uuid,boolean)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.bar_para_convidar_equipe()', 'EXECUTE')
  then
    raise exception 'A API expõe acesso direto à tabela ou ao auxiliar privado.';
  end if;

  select g.id, g.estabelecimento_id into gerente
  from public.perfis g
  where g.tipo = 'gerente' and g.estabelecimento_id is not null
    and exists (
      select 1 from public.perfis f where f.tipo = 'funcionario'
        and f.estabelecimento_id = g.estabelecimento_id
    )
  limit 1;
  if not found then raise exception 'É necessário gerente com atendente no banco de teste.'; end if;

  select id into atendente from public.perfis
  where tipo = 'funcionario' and estabelecimento_id = gerente.estabelecimento_id
  limit 1;

  select p.id, u.email into cliente
  from public.perfis p join auth.users u on u.id = p.id
  where p.tipo = 'cliente' and p.estabelecimento_id is null and u.email is not null
    and not exists (
      select 1 from public.solicitacoes_equipe s
      where s.usuario_id = p.id and s.status <> 'aprovada'
    )
    and not exists (
      select 1 from public.convites_diretos_equipe c
      where c.usuario_id = p.id and c.estabelecimento_id = gerente.estabelecimento_id
        and c.status = 'pendente' and c.expira_em > now()
    )
  limit 1;
  if not found then raise exception 'É necessário cliente elegível no banco de teste.'; end if;

  -- Começa sem permissão, mesmo que a conta de teste já a possua.
  perform set_config('request.jwt.claim.sub', gerente.id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', gerente.id)::text, true);
  perform public.definir_permissao_convites_equipe(atendente.id, false);
  if not public.minha_permissao_convites_equipe()
     or public.permissao_convites_equipe(atendente.id) then
    raise exception 'A consulta de permissões do gerente falhou.';
  end if;

  perform set_config('request.jwt.claim.sub', atendente.id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', atendente.id)::text, true);
  if public.minha_permissao_convites_equipe() then
    raise exception 'Atendente sem permissão foi autorizado.';
  end if;
  falhou := false;
  begin
    perform public.criar_convite();
  exception when others then
    if sqlerrm <> 'Você não tem permissão para convidar para a equipe.' then raise; end if;
    falhou := true;
  end;
  if not falhou then raise exception 'Atendente sem permissão criou link.'; end if;
  falhou := false;
  begin
    perform public.definir_permissao_convites_equipe(atendente.id, true);
  exception when others then
    if sqlerrm <> 'Só o gerente pode alterar esta permissão.' then raise; end if;
    falhou := true;
  end;
  if not falhou then raise exception 'Atendente concedeu permissão.'; end if;

  perform set_config('request.jwt.claim.sub', gerente.id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', gerente.id)::text, true);
  perform public.definir_permissao_convites_equipe(atendente.id, true);
  if not public.permissao_convites_equipe(atendente.id) then
    raise exception 'Gerente não concedeu a permissão.';
  end if;
  if not exists (
    select 1 from public.auditoria_permissoes_convites_equipe
    where funcionario_id = atendente.id and estabelecimento_id = gerente.estabelecimento_id
      and ator_id = gerente.id and evento = 'concedido'
  ) then
    raise exception 'A concessão não foi registrada na auditoria.';
  end if;

  perform set_config('request.jwt.claim.sub', atendente.id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', atendente.id)::text, true);
  if not public.minha_permissao_convites_equipe() then
    raise exception 'Atendente autorizado não recebeu a permissão.';
  end if;
  convite := public.criar_convite();
  if convite.criado_por <> atendente.id or convite.estabelecimento_id <> gerente.estabelecimento_id then
    raise exception 'O link não registrou o autor e o estabelecimento corretos.';
  end if;
  perform public.criar_convite_direto_equipe(cliente.email);
  if not exists (
    select 1 from public.convites_diretos_equipe
    where usuario_id = cliente.id and estabelecimento_id = gerente.estabelecimento_id
      and criado_por = atendente.id and status = 'pendente'
  ) then
    raise exception 'O convite direto não registrou o autor correto.';
  end if;
  falhou := false;
  begin
    perform public.responder_solicitacao(gen_random_uuid(), true);
  exception when others then
    if sqlerrm <> 'Só o gerente pode responder solicitações.' then raise; end if;
    falhou := true;
  end;
  if not falhou then raise exception 'Atendente aprovou solicitação.'; end if;

  perform set_config('request.jwt.claim.sub', gerente.id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', gerente.id)::text, true);
  perform public.definir_permissao_convites_equipe(atendente.id, false);
  if not exists (
    select 1 from public.auditoria_permissoes_convites_equipe
    where funcionario_id = atendente.id and estabelecimento_id = gerente.estabelecimento_id
      and ator_id = gerente.id and evento = 'revogado'
  ) then
    raise exception 'A revogação não foi registrada na auditoria.';
  end if;
  perform set_config('request.jwt.claim.sub', atendente.id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', atendente.id)::text, true);
  if public.minha_permissao_convites_equipe() then
    raise exception 'A revogação não foi efetiva.';
  end if;
  falhou := false;
  begin
    perform public.criar_convite_direto_equipe(cliente.email);
  exception when others then
    if sqlerrm <> 'Você não tem permissão para convidar para a equipe.' then raise; end if;
    falhou := true;
  end;
  if not falhou then raise exception 'Atendente revogado criou convite direto.'; end if;
  if not exists (select 1 from public.convites_equipe where id = convite.id) then
    raise exception 'Revogar a permissão removeu um convite já emitido.';
  end if;

  -- Recontratar não restaura uma permissão antiga.
  perform set_config('request.jwt.claim.sub', gerente.id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', gerente.id)::text, true);
  perform public.definir_permissao_convites_equipe(atendente.id, true);
  perform public.remover_funcionario(atendente.id);
  if exists (
    select 1 from public.permissoes_convites_equipe
    where funcionario_id = atendente.id and permitido
  ) then
    raise exception 'O desligamento deixou uma permissão ativa.';
  end if;
end;
$$;

rollback;
