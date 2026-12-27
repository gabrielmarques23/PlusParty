import { CurrencyPipe, DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AlertaGerente, ComandaResumo, TipoAlertaGerente } from '../../../models';
import { Carregando } from '../../../components/carregando/carregando';
import { AuthService } from '../../../services/auth.service';
import { MovimentoService } from '../../../services/movimento.service';
import { ItensNaoRecebidosService } from '../../../services/itens-nao-recebidos.service';
import { SupabaseService } from '../../../services/supabase.service';
import { telaDesktop } from '../../../tela';
import { Icone, NomeIcone } from '../componentes/icone';
import { CartaoDivulgar } from '../divulgar/cartao-divulgar';
import { DetalheComanda } from './detalhe-comanda/detalhe-comanda';

type Filtro = 'todas' | ComandaResumo['status'];

/**
 * Os alertas dependem de quanto tempo passou (pedido parado há 15 min etc.),
 * então o painel também se atualiza sozinho de tempos em tempos.
 */
const INTERVALO_ATUALIZACAO_MS = 60_000;

const FILTROS: { valor: Filtro; rotulo: string }[] = [
  { valor: 'todas', rotulo: 'Todas' },
  { valor: 'aberta', rotulo: 'Abertas' },
  { valor: 'aguardando_pagamento', rotulo: 'Aguardando pagamento' },
  { valor: 'paga', rotulo: 'Pagas' },
];

const ROTULOS_STATUS: Record<ComandaResumo['status'], string> = {
  aberta: 'Aberta',
  aguardando_pagamento: 'Aguardando pagamento',
  paga: 'Paga',
  nao_paga: 'Não paga',
};

/** Como cada tipo de alerta aparece: o ícone e o texto do botão. */
const APARENCIA_ALERTA: Record<TipoAlertaGerente, { icone: NomeIcone; acao: string }> = {
  pagamento: { icone: 'cartao-pagamento', acao: 'Ver detalhes' },
  pedido_parado: { icone: 'relogio', acao: 'Ver comanda' },
  liberacao: { icone: 'relogio', acao: 'Aguardando atendente' },
  sem_pedido: { icone: 'clipboard-list', acao: 'Ver comanda' },
  nota_baixa: { icone: 'estrela', acao: 'Responder' },
  item_nao_recebido: { icone: 'alerta', acao: 'Marcar como visto' },
};

/** Painel principal do gerente: o que precisa de atenção, o faturamento e as comandas do dia. */
@Component({
  selector: 'app-movimento',
  imports: [
    Carregando,
    CartaoDivulgar,
    CurrencyPipe,
    DatePipe,
    DetalheComanda,
    Icone,
    NgTemplateOutlet,
    RouterLink,
  ],
  templateUrl: './movimento.html',
  styleUrls: ['./movimento.scss', './movimento.desktop.scss', './movimento.nao-paga.scss'],
})
export class Movimento implements OnInit {
  protected readonly movimento = inject(MovimentoService);
  private authService = inject(AuthService);
  private supabase = inject(SupabaseService);
  private destroyRef = inject(DestroyRef);
  private router = inject(Router);
  private itensNaoRecebidos = inject(ItensNaoRecebidosService);

  /** No desktop o cartão de faturamento sobe para o lado dos números. */
  protected readonly desktop = telaDesktop();
  protected readonly filtros = FILTROS;
  protected readonly hoje = new Date();
  protected readonly nomeDoBar = signal('');
  protected readonly filtro = signal<Filtro>('todas');
  protected readonly busca = signal('');
  /** O olho do cartão de faturamento: esconde os valores de quem está olhando por cima do ombro. */
  protected readonly valoresOcultos = signal(false);
  protected readonly acaoEmCurso = signal<string | null>(null);
  protected readonly erroAcao = signal<string | null>(null);

  /** Id da comanda com o detalhe aberto. */
  protected readonly comandaAberta = signal<string | null>(null);
  /** Recalcula a cada atualização, então o detalhe aberto acompanha o banco. */
  protected readonly detalhe = computed(() => {
    const id = this.comandaAberta();
    return id ? this.movimento.detalhe(id) : null;
  });

  /** Antes da primeira resposta do banco os números seriam zeros enganosos. */
  protected readonly carregandoPrimeiraVez = computed(
    () => this.movimento.atualizadoEm() === null && this.movimento.erro() === null,
  );

  protected readonly comandasFiltradas = computed(() => {
    const filtro = this.filtro();
    const termo = this.busca().trim().toLocaleLowerCase();

    return this.movimento.comandas().filter((comanda) => {
      if (filtro !== 'todas' && comanda.status !== filtro) return false;
      if (!termo) return true;

      return [comanda.numero, comanda.cliente, this.local(comanda)].some((texto) =>
        texto.toLocaleLowerCase().includes(termo),
      );
    });
  });

  async ngOnInit(): Promise<void> {
    // Comanda aberta, paga ou pedido novo mudam os números sem recarregar a página.
    const atualizar = () => void this.movimento.atualizar();
    const pararDeEscutar = this.supabase.escutarMudancas(
      [{ tabela: 'comandas' }, { tabela: 'pedido_itens' }],
      atualizar,
    );
    const relogio = setInterval(atualizar, INTERVALO_ATUALIZACAO_MS);
    this.destroyRef.onDestroy(() => {
      pararDeEscutar();
      clearInterval(relogio);
    });
    atualizar();

    const nome = await this.authService.buscarNomeEstabelecimentoAtual().catch(() => null);
    this.nomeDoBar.set(nome ?? '');
  }

  protected aparencia(alerta: AlertaGerente): { icone: NomeIcone; acao: string } {
    return APARENCIA_ALERTA[alerta.tipo];
  }

  protected rotuloStatus(comanda: ComandaResumo): string {
    return ROTULOS_STATUS[comanda.status];
  }

  protected local(comanda: ComandaResumo): string {
    return comanda.mesa === 'Balcão' ? 'Balcão' : `Mesa ${comanda.mesa}`;
  }

  protected async agir(alerta: AlertaGerente): Promise<void> {
    if (this.acaoEmCurso() || alerta.tipo === 'liberacao') return;
    this.erroAcao.set(null);
    if (alerta.tipo === 'nota_baixa') {
      void this.router.navigateByUrl('/gerente/avaliacoes');
      return;
    }
    if (alerta.comanda) {
      const comanda = [...this.movimento.comandas(), ...this.movimento.comandasAnteriores()]
        .find((c) => c.numero === alerta.comanda);
      const id = alerta.comandaId ?? comanda?.id;
      if (id) this.comandaAberta.set(id);
      return;
    }

    if (alerta.tipo === 'item_nao_recebido') {
      this.acaoEmCurso.set(alerta.id);
      try {
        await this.itensNaoRecebidos.marcarCiente(alerta.id.replace(/^nao-recebido-/, ''));
        await this.movimento.atualizar();
      } catch {
        this.erroAcao.set('Não foi possível marcar o alerta como visto. Tente de novo.');
      } finally {
        this.acaoEmCurso.set(null);
      }
    }
  }

  protected abrirDetalhe(comanda: ComandaResumo): void {
    this.comandaAberta.set(comanda.id);
  }

  protected fecharDetalhe(): void {
    this.comandaAberta.set(null);
  }

  protected alternarValores(): void {
    this.valoresOcultos.update((ocultos) => !ocultos);
  }

  protected atualizar(): void {
    if (this.movimento.atualizando()) return;
    void this.movimento.atualizar();
  }
}
