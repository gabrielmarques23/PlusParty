-- Executar apenas em banco de teste com convites_diretos_equipe.sql aplicado.
-- Requer um gerente e um cliente elegível existentes. Tudo é revertido.
begin;

do $$
declare
  gerente record;
  cliente record;
  convite uuid;
  falhou boolean;
  telefone text;
begin
  if has_table_privilege('authenticated', 'public.convites_diretos_equipe', 'SELECT')
     or has_table_privilege('authenticated', 'public.convites_diretos_equipe', 'INSERT')
     or has_function_privilege('anon', 'public.criar_convite_direto_equipe(text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.responder_convite_direto_equipe(uuid,boolean,text)', 'EXECUTE')
  then
    raise exception 'A API expõe acesso direto ou execução anônima.';
  end if;

  select id, estabelecimento_id into gerente
  from public.perfis where tipo = 'gerente' and estabelecimento_id is not null
  limit 1;
  if not found then raise exception 'É necessário um gerente no banco de teste.'; end if;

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
  if not found then raise exception 'É necessário um cliente elegível no banco de teste.'; end if;

  perform set_config('request.jwt.claim.sub', gerente.id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', gerente.id)::text, true);
  perform public.criar_convite_direto_equipe(cliente.email);
  select id into strict convite from public.convites_diretos_equipe
  where usuario_id = cliente.id and estabelecimento_id = gerente.estabelecimento_id
    and status = 'pendente' and expira_em > now();

  falhou := false;
  begin
    perform public.criar_convite_direto_equipe(cliente.email);
  exception when others then
    if sqlerrm <> 'Já existe um convite ativo para esta pessoa neste estabelecimento.' then raise; end if;
    falhou := true;
  end;
  if not falhou then raise exception 'Convite duplicado foi aceito.'; end if;

  falhou := false;
  begin
    perform public.responder_convite_direto_equipe(convite, true, '15999999999');
  exception when others then
    if sqlerrm <> 'Convite indisponível ou expirado.' then raise; end if;
    falhou := true;
  end;
  if not falhou then raise exception 'Outra conta respondeu ao convite.'; end if;

  perform set_config('request.jwt.claim.sub', cliente.id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', cliente.id)::text, true);
  if not exists (select 1 from public.listar_convites_diretos_equipe() where id = convite) then
    raise exception 'O destinatário não encontrou o convite.';
  end if;

  falhou := false;
  begin
    perform public.criar_convite_direto_equipe(gerente.id::text);
  exception when others then
    if sqlerrm <> 'Só o gerente do estabelecimento pode enviar este convite.' then raise; end if;
    falhou := true;
  end;
  if not falhou then raise exception 'Cliente criou convite.'; end if;

  foreach telefone in array array['123', '159999abc99', '1234567890123456', '(1) 123456'] loop
    falhou := false;
    begin
      perform public.responder_convite_direto_equipe(convite, true, telefone);
    exception when others then
      if sqlerrm <> 'Informe um telefone com 8 a 15 dígitos e apenas espaços, parênteses, + ou hífen.' then raise; end if;
      falhou := true;
    end;
    if not falhou then raise exception 'Telefone inválido foi aceito.'; end if;
  end loop;

  perform public.responder_convite_direto_equipe(convite, true, '(15) 99999-9999');
  if not exists (
    select 1 from public.solicitacoes_equipe
    where usuario_id = cliente.id and estabelecimento_id = gerente.estabelecimento_id
      and status = 'pendente' and convite_direto_id = convite and convite_id is null
  ) or not exists (select 1 from public.perfis where id = cliente.id and tipo = 'cliente') then
    raise exception 'O aceite deve criar uma solicitação vinculada ao convite sem alterar o perfil.';
  end if;
  if not exists (
    select 1 from public.convites_diretos_equipe where id = convite and status = 'aceito'
  ) then
    raise exception 'O convite deve ficar marcado como aceito.';
  end if;

  falhou := false;
  begin
    perform public.responder_convite_direto_equipe(convite, true, '15999999999');
  exception when others then
    if sqlerrm <> 'Convite indisponível ou expirado.' then raise; end if;
    falhou := true;
  end;
  if not falhou then raise exception 'O convite foi usado duas vezes.'; end if;
end;
$$;

rollback;
