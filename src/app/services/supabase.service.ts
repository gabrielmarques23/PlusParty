import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';

export interface TabelaEscutada {
  tabela: string;
  /** Filtro do Supabase Realtime, ex.: 'id=eq.123'. */
  filtro?: string;
}

export type EstadoConexaoRealtime = 'conectando' | 'conectado' | 'desconectado';

@Injectable({
  providedIn: 'root',
})
export class SupabaseService {
  /**
   * A sessão fica no sessionStorage: cada aba tem o seu login. Com o padrão
   * (localStorage) todas as abas compartilham um login, e entrar como cliente
   * numa aba fazia a tela do atendente, aberta em outra, agir como cliente.
   * Custo: fechar a aba encerra a sessão.
   */
  readonly client: SupabaseClient = createClient(environment.supabaseUrl, environment.supabaseKey, {
    auth: { storage: sessionStorage },
  });

  /**
   * Chama `aoMudar` quando alguma linha visível dessas tabelas for criada ou
   * alterada. Vários avisos seguidos (ex.: um pedido com 3 itens) viram uma
   * chamada só. Devolve a função que para de escutar.
   *
   * Só funciona para tabelas na publicação `supabase_realtime`
   * (ver supabase/realtime.sql). O RLS também vale aqui: cada um só recebe
   * avisos das linhas que pode ver.
   */
  escutarMudancas(
    tabelas: TabelaEscutada[],
    aoMudar: () => void,
    aoMudarConexao?: (estado: EstadoConexaoRealtime) => void,
  ): () => void {
    let espera: ReturnType<typeof setTimeout> | undefined;
    let ativo = true;
    let estado: EstadoConexaoRealtime | undefined;
    const mudarConexao = (novo: EstadoConexaoRealtime) => {
      if (!ativo || estado === novo) return;
      estado = novo;
      aoMudarConexao?.(novo);
    };
    let geracao = 0;
    const offline = () => mudarConexao('desconectado');
    const online = () => {
      if (!ativo) return;
      mudarConexao('conectando');
      geracao++;
      void this.client.removeChannel(canal);
      canal = criarCanal();
      assinar();
    };
    const avisar = () => {
      clearTimeout(espera);
      espera = setTimeout(aoMudar, 300);
    };

    const criarCanal = () => {
      const canal = this.client.channel(`mudancas-${crypto.randomUUID()}`);
      const atual = geracao;
      for (const { tabela, filtro } of tabelas) {
        canal.on('postgres_changes', { event: '*', schema: 'public', table: tabela, filter: filtro }, () => {
          if (ativo && atual === geracao) avisar();
        });
      }
      return canal;
    };
    let canal = criarCanal();
    const assinar = () => {
      const atual = geracao;
      canal.subscribe((status) => {
        if (!ativo || atual !== geracao) return;
        if (status === 'SUBSCRIBED') {
          mudarConexao(typeof navigator !== 'undefined' && !navigator.onLine ? 'desconectado' : 'conectado');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          mudarConexao('desconectado');
        }
      });
    };
    if (aoMudarConexao) {
      mudarConexao(typeof navigator !== 'undefined' && !navigator.onLine ? 'desconectado' : 'conectando');
      if (typeof window !== 'undefined') {
        window.addEventListener('offline', offline);
        window.addEventListener('online', online);
      }
      assinar();
    } else {
      canal.subscribe();
    }

    return () => {
      ativo = false;
      clearTimeout(espera);
      if (aoMudarConexao && typeof window !== 'undefined') {
        window.removeEventListener('offline', offline);
        window.removeEventListener('online', online);
      }
      void this.client.removeChannel(canal);
    };
  }
}
