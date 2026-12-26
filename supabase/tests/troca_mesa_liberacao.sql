-- Execute em ambiente de teste com o esquema e seguranca_autorizacao.sql aplicados.
-- Usa um perfil de equipe existente para testar o trigger em tabela temporária.
-- Nenhuma comanda real é alterada. O rollback remove os dados de teste.
begin;

create temporary table teste_campos_comanda (
  id integer primary key,
  estabelecimento_id uuid not null,
  status text not null,
  mesa text,
  observacao text
) on commit drop;

create trigger testar_campos_comanda
  before update on teste_campos_comanda
  for each row execute function public.proteger_campos_comanda();

do $$
declare
  equipe record;
begin
  select id, estabelecimento_id into equipe
  from public.perfis
  where tipo in ('funcionario', 'gerente') and estabelecimento_id is not null
  limit 1;
  if not found then
    raise exception 'É necessário um perfil de equipe no ambiente de teste.';
  end if;

  perform set_config('request.jwt.claim.sub', equipe.id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', equipe.id)::text, true);

  insert into teste_campos_comanda values
    (1, equipe.estabelecimento_id, 'aguardando_liberacao', '12', null),
    (2, gen_random_uuid(), 'aguardando_liberacao', '12', null),
    (3, equipe.estabelecimento_id, 'aberta', '12', null),
    (4, equipe.estabelecimento_id, 'aguardando_liberacao', '12', null);

  update teste_campos_comanda set status = 'aberta', mesa = '14' where id = 1;
  if not exists (select 1 from teste_campos_comanda where id = 1 and mesa = '14' and status = 'aberta') then
    raise exception 'A troca autorizada não foi aplicada.';
  end if;

  begin
    update teste_campos_comanda set status = 'aberta', mesa = '14' where id = 2;
    raise exception 'A troca de outro estabelecimento foi aceita.';
  exception when others then
    if sqlerrm <> 'Campos da comanda não podem ser alterados.' then raise; end if;
  end;

  begin
    update teste_campos_comanda set mesa = '14' where id = 3;
    raise exception 'A troca sem liberação foi aceita.';
  exception when others then
    if sqlerrm <> 'Campos da comanda não podem ser alterados.' then raise; end if;
  end;

  begin
    update teste_campos_comanda set status = 'aberta', mesa = '14', observacao = 'alterada' where id = 4;
    raise exception 'A alteração de outro campo foi aceita.';
  exception when others then
    if sqlerrm <> 'Campos da comanda não podem ser alterados.' then raise; end if;
  end;

  begin
    update teste_campos_comanda set status = 'aberta', mesa = ' ' where id = 4;
    raise exception 'A mesa vazia foi aceita.';
  exception when others then
    if sqlerrm <> 'Informe uma mesa válida.' then raise; end if;
  end;
end;
$$;

rollback;
