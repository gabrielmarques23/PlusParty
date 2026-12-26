import { Injectable, inject } from '@angular/core';
import { PedidoSetor, SetorItem, StatusPedidoItem } from '../models';
import { SupabaseService } from './supabase.service';

/** Formato de cada linha que a consulta de itens pendentes devolve. */
export interface ItemPendente {
  id: string;
  quantidade: number;
  status: StatusPedidoItem;
  pedido_id: string;
  item: { nome: string; setor: SetorItem };
  pedido: {
    criado_em: string;
    comanda: { mesa: string | null; cliente: { nome: string } | null };
  };
}

/** O pedido mudou desde a leitura, ou algum item deixou de estar acessível. */
export class PedidoJaMudouError extends Error {
  constructor() {
    super('O pedido já foi atualizado.');
  }
}

@Injectable({
  providedIn: 'root',
})
export class PedidosAtendenteService {
  private supabase = inject(SupabaseService);

  /**
   * Restringe ao estabelecimento da operação, inclusive quando o funcionário
   * também possui pedidos próprios como cliente em outro local.
   */
  async listarPendentes(estabelecimentoId: string): Promise<PedidoSetor[]> {
    if (!estabelecimentoId) throw new Error('Estabelecimento não informado.');
    const { data, error } = await this.supabase.client
      .from('pedido_itens')
      .select(
        'id, quantidade, status, pedido_id, item:itens(nome, setor), ' +
          'pedido:pedidos!inner(criado_em, comanda:comandas!inner(mesa, cliente:perfis!comandas_usuario_id_fkey(nome)))',
      )
      .eq('pedido.comanda.estabelecimento_id', estabelecimentoId)
      .in('status', ['novo', 'em_andamento']);

    if (error) throw error;
    return this.agruparPorPedidoESetor((data ?? []) as unknown as ItemPendente[]);
  }

  async atualizarStatus(
    itensIds: string[],
    statusEsperado: StatusPedidoItem,
    novoStatus: StatusPedidoItem,
  ): Promise<void> {
    const ids = [...new Set(itensIds)];
    if (ids.length === 0 || ids.length !== itensIds.length) throw new PedidoJaMudouError();

    const { data, error } = await this.supabase.client
      .from('pedido_itens')
      .update({ status: novoStatus })
      .in('id', ids)
      .eq('status', statusEsperado)
      .select('id');

    if (error) throw error;
    if ((data ?? []).length !== ids.length) throw new PedidoJaMudouError();
  }

  /** Junta os itens de um mesmo pedido e setor num card, do mais antigo pro mais novo. */
  agruparPorPedidoESetor(itens: ItemPendente[]): PedidoSetor[] {
    const grupos = new Map<string, PedidoSetor>();

    for (const linha of itens) {
      const chave = `${linha.pedido_id}-${linha.item.setor}`;
      let grupo = grupos.get(chave);

      if (!grupo) {
        grupo = {
          id: chave,
          pedido_id: linha.pedido_id,
          setor: linha.item.setor,
          status: linha.status,
          mesa: linha.pedido.comanda.mesa,
          cliente: linha.pedido.comanda.cliente?.nome ?? 'Cliente',
          criado_em: linha.pedido.criado_em,
          itens_ids: [],
          itens: [],
        };
        grupos.set(chave, grupo);
      }

      // A ação afeta apenas os itens na etapa exibida pelo card.
      if (linha.status === 'novo' && grupo.status !== 'novo') {
        grupo.status = 'novo';
        grupo.itens_ids = [];
      }
      if (linha.status === grupo.status) grupo.itens_ids.push(linha.id);
      grupo.itens.push({ nome: linha.item.nome, quantidade: linha.quantidade });
    }

    return Array.from(grupos.values()).sort(
      (a, b) => new Date(a.criado_em).getTime() - new Date(b.criado_em).getTime(),
    );
  }
}
