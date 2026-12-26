-- Atualização pontual para bancos com seguranca_autorizacao.sql aplicado.
-- Revisar e testar em homologação antes de aplicar em produção.
begin;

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
commit;
notify pgrst, 'reload schema';
