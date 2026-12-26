import { Injectable, inject } from '@angular/core';
import { ItemNaoRecebido } from '../models';
import { SupabaseService } from './supabase.service';

const CAMPOS = 'id, comanda_id, nome, setor, quantidade, preco_unitario, status_no_fechamento, motivo, criado_em, ciente_em';

/** Itens que saíram da conta porque o cliente fechou sem recebê-los. O RLS limita ao que cada um pode ver. */
@Injectable({ providedIn: 'root' })
export class ItensNaoRecebidosService {
  private readonly supabase = inject(SupabaseService);

  async daComanda(comandaId: string): Promise<ItemNaoRecebido[]> {
    const { data, error } = await this.supabase.client
      .from('itens_nao_recebidos')
      .select(CAMPOS)
      .eq('comanda_id', comandaId)
      .order('criado_em');
    if (error) throw error;
    return (data ?? []) as ItemNaoRecebido[];
  }

  /** Avisos da operação, mesmo quando o atendente também é cliente em outro local. */
  async pendentesDaEquipe(estabelecimentoId: string): Promise<ItemNaoRecebido[]> {
    if (!estabelecimentoId) throw new Error('Estabelecimento não informado.');
    const { data, error } = await this.supabase.client
      .from('itens_nao_recebidos')
      .select(CAMPOS)
      .eq('estabelecimento_id', estabelecimentoId)
      .is('ciente_em', null)
      .order('criado_em');
    if (error) throw error;
    return (data ?? []) as ItemNaoRecebido[];
  }

  async marcarCiente(id: string): Promise<void> {
    const { error } = await this.supabase.client.rpc('marcar_item_nao_recebido_ciente', { p_id: id });
    if (error) throw error;
  }
}
