-- +party — Convites direcionados para uma conta existente.
-- Aplicar depois de protecoes.sql, equipe.sql e equipe_convites.sql.
-- O destinatário aceita na própria conta; só então nasce a solicitação
-- que o gerente aprova pelo fluxo de equipe já existente.

begin;

create table if not exists public.convites_diretos_equipe (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.perfis(id) on delete cascade,
  estabelecimento_id uuid not null references public.estabelecimentos(id) on delete cascade,
  criado_por uuid references public.perfis(id) on delete set null,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null default now() + interval '48 hours',
  status text not null default 'pendente'
    check (status in ('pendente', 'aceito', 'recusado', 'expirado')),
  respondido_em timestamptz
);

-- Um convite pendente por pessoa e bar. Convites de outros bares podem
-- coexistir, mas aceitar um deles cria a única solicitação em aberto.
create unique index if not exists convites_diretos_equipe_pendente
  on public.convites_diretos_equipe (usuario_id, estabelecimento_id)
  where status = 'pendente';
create index if not exists convites_diretos_equipe_destinatario
  on public.convites_diretos_equipe (usuario_id, expira_em)
  where status = 'pendente';

-- Preserva a origem da solicitação para auditoria. Convites por link
-- continuam usando convite_id, e solicitações anteriores mantêm NULL.
alter table public.solicitacoes_equipe
  add column if not exists convite_direto_id uuid
  references public.convites_diretos_equipe(id) on delete set null;
create unique index if not exists solicitacoes_equipe_convite_direto
  on public.solicitacoes_equipe (convite_direto_id)
  where convite_direto_id is not null;

-- Nenhuma leitura ou escrita direta pela API. As funções abaixo devolvem
-- apenas os dados necessários à pessoa autenticada.
alter table public.convites_diretos_equipe enable row level security;
revoke all on table public.convites_diretos_equipe from public, anon, authenticated;

create or replace function public.criar_convite_direto_equipe(p_email text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bar uuid := public.meu_estabelecimento_id();
  v_usuario uuid;
begin
  if auth.uid() is null or public.meu_tipo() is distinct from 'gerente' or v_bar is null then
    raise exception 'Só o gerente do estabelecimento pode enviar este convite.';
  end if;

  if p_email is null or length(btrim(p_email)) not between 3 and 254 then
    raise exception 'Não foi possível convidar esta conta. Confira o e-mail e a situação da pessoa.';
  end if;

  -- O e-mail vem de auth.users, e o vínculo vem de perfis. O bloqueio
  -- serializa convites simultâneos para a mesma conta.
  select p.id into v_usuario
  from public.perfis p
  join auth.users u on u.id = p.id
  where lower(btrim(u.email)) = lower(btrim(p_email))
    and p.tipo = 'cliente'
    and p.estabelecimento_id is null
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

  -- Libera uma nova tentativa depois do prazo, preservando o histórico.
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

create or replace function public.listar_convites_diretos_equipe()
returns table(id uuid, estabelecimento_nome text, expira_em timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, e.nome::text, c.expira_em
  from public.convites_diretos_equipe c
  join public.estabelecimentos e on e.id = c.estabelecimento_id
  where auth.uid() is not null
    and c.usuario_id = auth.uid()
    and public.meu_tipo() = 'cliente'
    and c.status = 'pendente'
    and c.expira_em > now()
  order by c.criado_em desc
$$;

create or replace function public.responder_convite_direto_equipe(
  p_convite_id uuid,
  p_aceitar boolean,
  p_telefone text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_convite public.convites_diretos_equipe%rowtype;
  v_tipo text;
  v_bar uuid;
begin
  if auth.uid() is null or p_aceitar is null then
    raise exception 'Entre na sua conta para responder ao convite.';
  end if;

  -- Mesma ordem de bloqueio da criação: perfil antes do convite.
  select tipo::text, estabelecimento_id into v_tipo, v_bar
  from public.perfis where id = auth.uid()
  for update;
  if not found then
    raise exception 'Perfil não encontrado.';
  end if;

  select * into v_convite
  from public.convites_diretos_equipe
  where id = p_convite_id and usuario_id = auth.uid()
  for update;
  if not found or v_convite.status <> 'pendente' or v_convite.expira_em <= now() then
    raise exception 'Convite indisponível ou expirado.';
  end if;

  if p_aceitar then
    if v_tipo is distinct from 'cliente' or v_bar is not null then
      raise exception 'Esta conta já faz parte de uma equipe.';
    end if;
    if p_telefone is null
       or btrim(p_telefone) !~ '^[0-9[:space:]()+-]{8,20}$'
       or length(regexp_replace(p_telefone, '[^0-9]', '', 'g')) not between 8 and 15
    then
      raise exception 'Informe um telefone com 8 a 15 dígitos e apenas espaços, parênteses, + ou hífen.';
    end if;
    if exists (
      select 1 from public.solicitacoes_equipe
      where usuario_id = auth.uid() and status <> 'aprovada'
    ) then
      raise exception 'Você já tem uma solicitação em aberto.';
    end if;

    -- O perfil continua cliente. responder_solicitacao faz a mudança
    -- somente depois da aprovação do gerente do estabelecimento.
    begin
      insert into public.solicitacoes_equipe (usuario_id, estabelecimento_id, telefone, convite_direto_id)
      values (auth.uid(), v_convite.estabelecimento_id, btrim(p_telefone), v_convite.id);
    exception when unique_violation then
      raise exception 'Você já tem uma solicitação em aberto.';
    end;
  end if;

  update public.convites_diretos_equipe
  set status = case when p_aceitar then 'aceito' else 'recusado' end,
      respondido_em = now()
  where id = v_convite.id;
end;
$$;

-- O Supabase pode conceder EXECUTE a anon por padrão. Revogar também
-- desse papel evita que as funções SECURITY DEFINER sejam públicas.
revoke all on function public.criar_convite_direto_equipe(text) from public, anon;
revoke all on function public.listar_convites_diretos_equipe() from public, anon;
revoke all on function public.responder_convite_direto_equipe(uuid, boolean, text) from public, anon;
grant execute on function public.criar_convite_direto_equipe(text) to authenticated;
grant execute on function public.listar_convites_diretos_equipe() to authenticated;
grant execute on function public.responder_convite_direto_equipe(uuid, boolean, text) to authenticated;

notify pgrst, 'reload schema';
commit;
