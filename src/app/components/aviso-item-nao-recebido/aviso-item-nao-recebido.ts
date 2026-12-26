import { CurrencyPipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { ItemNaoRecebido } from '../../models';
import { AuthService } from '../../services/auth.service';
import { ItensNaoRecebidosService } from '../../services/itens-nao-recebidos.service';
import { SupabaseService } from '../../services/supabase.service';

/** Avisa a equipe, em tempo real, que o cliente fechou a conta sem receber um item. */
@Component({
  selector: 'app-aviso-item-nao-recebido',
  imports: [CurrencyPipe],
  templateUrl: './aviso-item-nao-recebido.html',
  styleUrl: './aviso-item-nao-recebido.scss',
})
export class AvisoItemNaoRecebido implements OnInit {
  private readonly servico = inject(ItensNaoRecebidosService);
  private readonly auth = inject(AuthService);
  private readonly supabase = inject(SupabaseService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly itens = signal<ItemNaoRecebido[]>([]);
  protected readonly erro = signal<string | null>(null);
  protected readonly erroCarga = signal(false);
  protected readonly confirmando = signal<ReadonlySet<string>>(new Set());
  private versaoLeitura = 0;

  ngOnInit(): void {
    const parar = this.supabase.escutarMudancas(
      [{ tabela: 'itens_nao_recebidos' }],
      () => void this.carregar(),
      (estado) => { if (estado === 'conectado') void this.carregar(); },
    );
    this.destroyRef.onDestroy(() => {
      ++this.versaoLeitura;
      parar();
    });
    void this.carregar();
  }

  protected async ciente(item: ItemNaoRecebido): Promise<void> {
    if (this.confirmando().has(item.id)) return;
    this.confirmando.update((ids) => new Set([...ids, item.id]));
    this.erro.set(null);
    try {
      await this.servico.marcarCiente(item.id);
      this.itens.update((lista) => lista.filter((i) => i.id !== item.id));
      // Uma consulta anterior pode ter sido iniciada por outro aviso durante a
      // confirmação. Recarrega para não perder esse aviso ao invalidá-la.
      void this.carregar();
    } catch {
      this.erro.set('Não foi possível confirmar o aviso. Tente novamente.');
    } finally {
      this.confirmando.update((ids) => new Set([...ids].filter((id) => id !== item.id)));
    }
  }

  protected async carregar(): Promise<void> {
    const versao = ++this.versaoLeitura;
    try {
      const estabelecimentoId = (await this.auth.perfilAtual())?.estabelecimento?.id;
      if (versao !== this.versaoLeitura) return;
      if (!estabelecimentoId) throw new Error('Estabelecimento não informado.');
      const itens = await this.servico.pendentesDaEquipe(estabelecimentoId);
      if (versao === this.versaoLeitura) {
        this.itens.set(itens);
        this.erroCarga.set(false);
      }
    } catch {
      if (versao === this.versaoLeitura) this.erroCarga.set(true);
    }
  }
}
