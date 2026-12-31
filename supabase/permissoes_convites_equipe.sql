-- +party — Delegação de convites para atendentes.
-- Aplicar após protecoes.sql, equipe.sql, equipe_convites.sql e
-- convites_diretos_equipe.sql. Convites já emitidos seguem válidos após
-- revogação, até o uso ou o vencimento. A aprovação continua com o gerente.
begin;

create table if not exists public.permissoes_convites_equipe (
  funcionario_id uuid not null references public.perfis(id) on delete cascade,
  estabelecimento_id uuid not null references public.estabelecimentos(id) on delete cascade,
  permitido boolean not null default false,
  concedido_por uuid references public.perfis(id) on delete set null,
  concedido_em timestamptz,
  revogado_por uuid references public.perfis(id) on delete set null,
  revogado_em timestamptz,
  primary key (funcionario_id, estabelecimento_id)
);

alter table public.permissoes_convites_equipe enable row level security;
revoke all on table public.permissoes_convites_equipe from public, anon, authenticated;

-- Histórico imutável pela API, inclusive depois de nova concessão ou saída.
create table if not exists public.auditoria_permissoes_convites_equipe (
  id uuid primary key default gen_random_uuid(),
  funcionario_id uuid not null,
  estabelecimento_id uuid not null,
  ator_id uuid,
  evento text not null check (evento in ('concedido', 'revogado')),
  ocorrido_em timestamptz not null default now()
);
alter table public.auditoria_permissoes_convites_equipe enable row level security;
revoke all on table public.auditoria_permissoes_convites_equipe from public, anon, authenticated;

create or replace function public.registrar_permissao_convites_equipe()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not new.permitido then return new; end if;
  elsif new.permitido is not distinct from old.permitido then
    return new;
  end if;
  insert into public.auditoria_permissoes_convites_equipe
    (funcionario_id, estabelecimento_id, ator_id, evento)
  values (
    new.funcionario_id, new.estabelecimento_id, auth.uid(),
    case when new.permitido then 'concedido' else 'revogado' end
  );
  return new;
end;
$$;

drop trigger if exists registrar_permissao_convites_equipe on public.permissoes_convites_equipe;
create trigger registrar_permissao_convites_equipe
  after insert or update of permitido on public.permissoes_convites_equipe
  for each row execute function public.registrar_permissao_convites_equipe();

-- Ao sair ou trocar de estabelecimento, o vínculo anterior não volta a
-- conceder acesso em uma contratação futura.
create or replace function public.revogar_convites_ao_mudar_vinculo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.tipo is distinct from new.tipo
     or old.estabelecimento_id is distinct from new.estabelecimento_id then
    update public.permissoes_convites_equipe
    set permitido = false, revogado_por = auth.uid(), revogado_em = now()
    where funcionario_id = new.id and permitido;
  end if;
  return new;
end;
$$;

drop trigger if exists revogar_convites_ao_mudar_vinculo on public.perfis;
create trigger revogar_convites_ao_mudar_vinculo
  after update of tipo, estabelecimento_id on public.perfis
  for each row execute function public.revogar_convites_ao_mudar_vinculo();

-- Auxiliar privado. O bloqueio do perfil também serializa concessão,
-- revogação e desligamento com a criação de um convite.
create or replace function public.bar_para_convidar_equipe()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tipo text;
  v_bar uuid;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta para convidar.';
  end if;
  select tipo::text, estabelecimento_id into v_tipo, v_bar
  from public.perfis where id = auth.uid()
  for share;

  if v_bar is null or not found then
    raise exception 'Sua conta não está vinculada a um estabelecimento.';
  end if;
  if v_tipo = 'gerente' then return v_bar; end if;
  if v_tipo = 'funcionario' and exists (
    select 1 from public.permissoes_convites_equipe
    where funcionario_id = auth.uid() and estabelecimento_id = v_bar and permitido
  ) then
    return v_bar;
  end if;
  raise exception 'Você não tem permissão para convidar para a equipe.';
end;
$$;

-- Indicação para a interface. A criação sempre revalida no auxiliar.
create or replace function public.minha_permissao_convites_equipe()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfis p
    where p.id = auth.uid() and p.estabelecimento_id is not null and (
      p.tipo = 'gerente' or (p.tipo = 'funcionario' and exists (
        select 1 from public.permissoes_convites_equipe m
        where m.funcionario_id = p.id and m.estabelecimento_id = p.estabelecimento_id
          and m.permitido
      ))
    )
  )
$$;

create or replace function public.permissao_convites_equipe(p_usuario_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bar uuid;
begin
  if auth.uid() is null or public.meu_tipo() is distinct from 'gerente' then
    raise exception 'Só o gerente pode consultar esta permissão.';
  end if;
  v_bar := public.meu_estabelecimento_id();
  if v_bar is null or not exists (
    select 1 from public.perfis
    where id = p_usuario_id and tipo = 'funcionario' and estabelecimento_id = v_bar
  ) then
    raise exception 'Atendente não encontrado na sua equipe.';
  end if;
  return exists (
    select 1 from public.permissoes_convites_equipe
    where funcionario_id = p_usuario_id and estabelecimento_id = v_bar and permitido
  );
end;
$$;

create or replace function public.definir_permissao_convites_equipe(
  p_usuario_id uuid, p_permitido boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bar uuid;
begin
  if auth.uid() is null or public.meu_tipo() is distinct from 'gerente' or p_permitido is null then
    raise exception 'Só o gerente pode alterar esta permissão.';
  end if;
  v_bar := public.meu_estabelecimento_id();
  -- Mesmo bloqueio utilizado na criação de convites e no desligamento.
  perform 1 from public.perfis
  where id = p_usuario_id and tipo = 'funcionario' and estabelecimento_id = v_bar
  for update;
  if not found or v_bar is null then
    raise exception 'Atendente não encontrado na sua equipe.';
  end if;

  if p_permitido then
    insert into public.permissoes_convites_equipe
      (funcionario_id, estabelecimento_id, permitido, concedido_por, concedido_em)
    values (p_usuario_id, v_bar, true, auth.uid(), now())
    on conflict (funcionario_id, estabelecimento_id) do update
      set permitido = true, concedido_por = excluded.concedido_por,
          concedido_em = excluded.concedido_em, revogado_por = null, revogado_em = null;
  else
    update public.permissoes_convites_equipe
    set permitido = false, revogado_por = auth.uid(), revogado_em = now()
    where funcionario_id = p_usuario_id and estabelecimento_id = v_bar and permitido;
  end if;
end;
$$;

-- Links seguem de uso único e expiram em 48 horas. O autor é quem
-- efetivamente gerou o convite, inclusive quando é um atendente.
create or replace function public.criar_convite()
returns public.convites_equipe
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bar uuid := public.bar_para_convidar_equipe();
  v_bruto text;
  v_convite public.convites_equipe;
begin
  v_bruto := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  insert into public.convites_equipe (codigo, estabelecimento_id, criado_por)
  values (
    substr(v_bruto, 1, 4) || '-' || substr(v_bruto, 5, 4) || '-' || substr(v_bruto, 9, 4),
    v_bar, auth.uid()
  )
  returning * into v_convite;
  return v_convite;
end;
$$;

create or replace function public.criar_convite_direto_equipe(p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bar uuid := public.bar_para_convidar_equipe();
  v_usuario uuid;
begin
  if p_email is null or length(btrim(p_email)) not between 3 and 254 then
    raise exception 'Não foi possível convidar esta conta. Confira o e-mail e a situação da pessoa.';
  end if;
  select p.id into v_usuario
  from public.perfis p
  join auth.users u on u.id = p.id
  where lower(btrim(u.email)) = lower(btrim(p_email))
    and p.tipo = 'cliente' and p.estabelecimento_id is null
  for update of p;

  if not found or v_usuario = auth.uid() then
    raise exception 'Não foi possível convidar esta conta. Confira o e-mail e a situação da pessoa.';
  end if;
  if exists (
    select 1 from public.solicitacoes_equipe
    where usuario_id = v_usuario and status <> 'aprovada'
  ) then
    raise exception 'Não foi possível convidar esta conta. A pessoa já tem uma solicitação em aberto.';
  end if;

  update public.convites_diretos_equipe
  set status = 'expirado', respondido_em = now()
  where usuario_id = v_usuario and estabelecimento_id = v_bar
    and status = 'pendente' and expira_em <= now();
  if exists (
    select 1 from public.convites_diretos_equipe
    where usuario_id = v_usuario and estabelecimento_id = v_bar and status = 'pendente'
  ) then
    raise exception 'Já existe um convite ativo para esta pessoa neste estabelecimento.';
  end if;
  insert into public.convites_diretos_equipe (usuario_id, estabelecimento_id, criado_por)
  values (v_usuario, v_bar, auth.uid());
end;
$$;

-- Nenhuma chamada direta à tabela ou aos auxiliares pela API.
revoke all on function public.revogar_convites_ao_mudar_vinculo() from public, anon, authenticated;
revoke all on function public.registrar_permissao_convites_equipe() from public, anon, authenticated;
revoke all on function public.bar_para_convidar_equipe() from public, anon, authenticated;
revoke all on function public.minha_permissao_convites_equipe() from public, anon;
revoke all on function public.permissao_convites_equipe(uuid) from public, anon;
revoke all on function public.definir_permissao_convites_equipe(uuid, boolean) from public, anon;
revoke all on function public.criar_convite() from public, anon;
revoke all on function public.criar_convite_direto_equipe(text) from public, anon;
grant execute on function public.minha_permissao_convites_equipe() to authenticated;
grant execute on function public.permissao_convites_equipe(uuid) to authenticated;
grant execute on function public.definir_permissao_convites_equipe(uuid, boolean) to authenticated;
grant execute on function public.criar_convite() to authenticated;
grant execute on function public.criar_convite_direto_equipe(text) to authenticated;

notify pgrst, 'reload schema';
commit;
