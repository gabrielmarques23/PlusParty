import { Injectable, inject } from '@angular/core';
import {
  AvaliacaoGerente,
  Item,
  NovoItem,
  AvaliacoesPeriodo,
  EventoDoBar,
  NovoEvento,
  ResultadosPeriodo,
} from '../models';
import { AuthService } from './auth.service';
import { SupabaseService } from './supabase.service';

export type FiltroAvaliacoesGerente = 'todas' | 'sem_resposta' | 'baixas';
export const TAMANHO_PAGINA_AVALIACOES = 30;

type LinhaAvaliacao = Omit<AvaliacaoGerente, 'autor'> & { autor: { nome: string | null } | null };
const COLUNAS_AVALIACAO =
  'id, nota, comentario, criada_em, resposta, respondida_em, denunciada_em, autor:perfis!avaliacoes_usuario_id_fkey(nome)';

function avaliarLinha(linha: LinhaAvaliacao): AvaliacaoGerente {
  return { ...linha, autor: primeiroNome(linha.autor?.nome) };
}

/**
 * O que o gerente consulta e cuida do próprio bar: resultados por período,
 * avaliações (responder e denunciar) e a agenda de eventos. As somas e as
 * regras ficam no banco (resultados_periodo.sql, avaliacoes.sql,
 * agenda_eventos.sql); aqui só se pede e se grava.
 */
@Injectable({ providedIn: 'root' })
export class GerenteBarService {
  private supabase = inject(SupabaseService);
  private auth = inject(AuthService);

  // ------------------------------------------------------------ resultados
  async resultados(dias: number): Promise<ResultadosPeriodo> {
    const { data, error } = await this.supabase.client.rpc('resultados_periodo', { p_dias: dias });
    if (error) throw error;
    return data as ResultadosPeriodo;
  }

  // ------------------------------------------------------------ avaliações
  async numerosDasAvaliacoes(dias: number): Promise<AvaliacoesPeriodo> {
    const { data, error } = await this.supabase.client.rpc('avaliacoes_periodo', { p_dias: dias });
    if (error) throw error;
    return data as AvaliacoesPeriodo;
  }

  /** Avaliações do bar no período, das mais novas, com o primeiro nome de quem avaliou. */
  async avaliacoes(dias: number): Promise<AvaliacaoGerente[]> {
    const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
    const { data, error } = await this.supabase.client
      .from('avaliacoes')
      .select(COLUNAS_AVALIACAO)
      .eq('estabelecimento_id', await this.meuBar())
      .gte('criada_em', desde)
      .order('criada_em', { ascending: false })
      .limit(100);

    if (error) throw error;
    return ((data ?? []) as unknown as LinhaAvaliacao[]).map(avaliarLinha);
  }

  /** Filtra e conta no banco para que os totais incluam todas as páginas. */
  async paginaAvaliacoes(dias: number, filtro: FiltroAvaliacoesGerente, pagina: number): Promise<{
    itens: AvaliacaoGerente[];
    total: number;
  }> {
    const inicio = Math.max(0, Math.floor(pagina)) * TAMANHO_PAGINA_AVALIACOES;
    const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
    let consulta = this.supabase.client.from('avaliacoes')
      .select(COLUNAS_AVALIACAO, { count: 'exact' })
      .eq('estabelecimento_id', await this.meuBar())
      .gte('criada_em', desde);
    if (filtro === 'sem_resposta') consulta = consulta.is('resposta', null);
    if (filtro === 'baixas') consulta = consulta.lte('nota', 2);
    const { data, count, error } = await consulta
      .order('criada_em', { ascending: false })
      .order('id', { ascending: false })
      .range(inicio, inicio + TAMANHO_PAGINA_AVALIACOES - 1);
    if (error) throw error;
    return { itens: ((data ?? []) as unknown as LinhaAvaliacao[]).map(avaliarLinha), total: count ?? 0 };
  }

  async responder(avaliacaoId: string, texto: string): Promise<void> {
    const { error } = await this.supabase.client.rpc('responder_avaliacao', {
      p_avaliacao: avaliacaoId,
      p_texto: texto,
    });
    if (error) throw error;
  }

  async denunciar(avaliacaoId: string, motivo: string): Promise<void> {
    const { error } = await this.supabase.client.rpc('denunciar_avaliacao', {
      p_avaliacao: avaliacaoId,
      p_motivo: motivo,
    });
    if (error) throw error;
  }

  // -------------------------------------------------------------- cardápio
  /** Todos os itens do bar, inclusive os esgotados, por categoria e nome. */
  async itens(): Promise<Item[]> {
    const { data, error } = await this.supabase.client
      .from('itens')
      .select('*')
      .eq('estabelecimento_id', await this.meuBar())
      .order('categoria')
      .order('nome');
    if (error) throw error;
    return (data ?? []) as Item[];
  }

  async criarItem(item: NovoItem): Promise<Item> {
    const { data, error } = await this.supabase.client
      .from('itens')
      .insert({ ...item, estabelecimento_id: await this.meuBar() })
      .select('*')
      .single();
    if (error) throw error;
    return data as Item;
  }

  /** O preço novo vale para os próximos pedidos; os já feitos guardam o preço da hora. */
  async editarItem(id: string, mudanca: Partial<NovoItem>): Promise<Item> {
    const { data, error } = await this.supabase.client
      .from('itens')
      .update(mudanca)
      .eq('id', id)
      .eq('estabelecimento_id', await this.meuBar())
      .select('*')
      .single();
    if (error) throw error;
    return data as Item;
  }

  /**
   * Apaga o item. Item que já foi pedido não pode sumir (os pedidos antigos
   * apontam para ele): nesse caso devolve `false`, e o certo é marcar como
   * esgotado.
   */
  async apagarItem(id: string): Promise<boolean> {
    const { data, error } = await this.supabase.client.from('itens').delete()
      .eq('id', id).eq('estabelecimento_id', await this.meuBar()).select('id');
    if (error?.code === '23503') return false;
    if (error) throw error;
    if (!data?.length) throw new Error('Item não encontrado ou sem permissão.');
    return true;
  }

  // ---------------------------------------------------------------- agenda
  /**
   * Eventos do bar que ainda vão acontecer (os semanais sempre), com o número
   * de interessados. Cancelados vêm por último.
   */
  async eventos(): Promise<EventoDoBar[]> {
    const bar = await this.meuBar();
    const [eventos, agenda] = await Promise.all([
      this.supabase.client
        .from('eventos')
        .select('id, titulo, descricao, inicio, fim, entrada, repete_semanal, cancelado_em')
        .eq('estabelecimento_id', bar)
        .or(`repete_semanal.eq.true,inicio.gte.${new Date(Date.now() - 6 * 3_600_000).toISOString()}`)
        .order('inicio'),
      this.supabase.client.rpc('agenda_do_bar', { p_estabelecimento: bar, p_dias: 120 }),
    ]);
    if (eventos.error) throw eventos.error;
    if (agenda.error) throw agenda.error;

    // O gerente não lê quem marcou interesse; a contagem vem da agenda pública.
    const interessados = new Map<string, number>();
    for (const linha of (agenda.data ?? []) as { evento_id: string; interessados: number }[]) {
      interessados.set(linha.evento_id, linha.interessados);
    }

    return ((eventos.data ?? []) as Omit<EventoDoBar, 'interessados'>[])
      .map((evento) => ({ ...evento, interessados: interessados.get(evento.id) ?? 0 }))
      .sort((a, b) => Number(!!a.cancelado_em) - Number(!!b.cancelado_em));
  }

  async criarEvento(evento: NovoEvento): Promise<void> {
    const { error } = await this.supabase.client
      .from('eventos')
      .insert({ ...evento, estabelecimento_id: await this.meuBar() });
    if (error) throw error;
  }

  async editarEvento(id: string, evento: NovoEvento): Promise<void> {
    const { data, error } = await this.supabase.client.from('eventos').update(evento)
      .eq('id', id).eq('estabelecimento_id', await this.meuBar()).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Evento não encontrado ou sem permissão.');
  }

  /** Cancela (a série inteira, se for semanal). O banco avisa quem marcou interesse. */
  async cancelarEvento(id: string): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('eventos')
      .update({ cancelado_em: new Date().toISOString() })
      .eq('id', id)
      .eq('estabelecimento_id', await this.meuBar())
      .select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Evento não encontrado ou sem permissão.');
  }

  private async meuBar(): Promise<string> {
    const id = (await this.auth.perfilAtual())?.estabelecimento?.id;
    if (!id) throw new Error('Gerente sem bar');
    return id;
  }
}

function primeiroNome(nome: string | null | undefined): string {
  return nome?.trim().split(/\s+/)[0] || 'Cliente';
}
