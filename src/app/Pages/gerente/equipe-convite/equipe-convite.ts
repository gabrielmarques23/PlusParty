import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { Carregando } from '../../../components/carregando/carregando';
import { mensagemDoBanco } from '../../../erros-banco';
import { ConviteEquipe } from '../../../models';
import { EquipeService, ROTA_CONVITE } from '../../../services/equipe.service';
import { Icone } from '../componentes/icone';

/**
 * O gerente gera o link de convite e o envia para quem vai trabalhar no bar.
 * O link mostrado é o do convite em aberto mais recente; os outros aparecem
 * na lista, para cancelar.
 */
@Component({
  selector: 'app-equipe-convite',
  imports: [Carregando, DatePipe, Icone],
  templateUrl: './equipe-convite.html',
  styleUrl: './equipe-convite.scss',
})
export class EquipeConvite implements OnInit, OnDestroy {
  private equipeService = inject(EquipeService);
  private readonly agora = signal(Date.now());
  private readonly relogio = setInterval(() => this.agora.set(Date.now()), 30_000);
  private avisoCopia: ReturnType<typeof setTimeout> | undefined;
  private destruido = false;

  protected readonly convites = signal<ConviteEquipe[]>([]);
  protected readonly carregando = signal(true);
  protected readonly gerando = signal(false);
  protected readonly copiado = signal(false);
  protected readonly erro = signal<string | null>(null);
  /** id do convite sendo cancelado, para travar o botão dele. */
  protected readonly cancelando = signal<string | null>(null);

  /** O convite mais recente que ainda pode ser copiado e enviado. */
  protected readonly atual = computed(() => {
    const agora = this.agora();
    return this.convites().find((convite) => Date.parse(convite.expira_em) > agora) ?? null;
  });
  protected readonly link = computed(() => {
    const convite = this.atual();
    return convite ? location.origin + ROTA_CONVITE + convite.codigo : '';
  });
  protected readonly linkWhatsapp = computed(
    () =>
      'https://wa.me/?text=' +
      encodeURIComponent(`Você foi convidado para a equipe no +party. Crie sua conta por este link: ${this.link()}`),
  );

  async ngOnInit(): Promise<void> {
    try {
      this.convites.set(await this.equipeService.listarConvitesAbertos());
    } catch {
      this.erro.set('Não foi possível carregar os convites. Atualize a página para tentar de novo.');
    } finally {
      this.carregando.set(false);
    }
  }

  ngOnDestroy(): void {
    this.destruido = true;
    clearInterval(this.relogio);
    clearTimeout(this.avisoCopia);
  }

  protected async gerar(): Promise<void> {
    if (this.gerando()) return;

    this.gerando.set(true);
    this.erro.set(null);
    try {
      const novo = await this.equipeService.criarConvite();
      this.convites.update((convites) => [novo, ...convites]);
      this.limparConfirmacao();
    } catch (erro) {
      this.erro.set(mensagemDoBanco(erro) ?? 'Não foi possível gerar o convite. Tente novamente.');
    } finally {
      this.gerando.set(false);
    }
  }

  protected async copiar(): Promise<void> {
    this.erro.set(null);
    this.limparConfirmacao();
    this.agora.set(Date.now());
    const link = this.link();
    if (!link) {
      this.erro.set('Este convite expirou. Gere um novo link para compartilhar.');
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      if (this.destruido || this.link() !== link) return;
      this.copiado.set(true);
      this.avisoCopia = setTimeout(() => this.copiado.set(false), 3_000);
    } catch {
      if (this.destruido) return;
      this.erro.set('Não foi possível copiar. Segure o dedo sobre o link para copiar à mão.');
    }
  }

  protected validarCompartilhamento(event: MouseEvent): void {
    const linkExibido =
      event.currentTarget instanceof HTMLAnchorElement ? event.currentTarget.href : this.linkWhatsapp();
    this.agora.set(Date.now());
    if (!this.link() || this.linkWhatsapp() !== linkExibido) {
      event.preventDefault();
      this.limparConfirmacao();
      this.erro.set(
        this.link()
          ? 'O convite disponível mudou. Tente compartilhar novamente.'
          : 'Este convite expirou. Gere um novo link para compartilhar.',
      );
      return;
    }
    this.erro.set(null);
  }

  protected async cancelar(convite: ConviteEquipe): Promise<void> {
    if (this.cancelando()) return;

    this.cancelando.set(convite.id);
    this.erro.set(null);
    try {
      await this.equipeService.cancelarConvite(convite.id);
      this.convites.update((convites) => convites.filter((c) => c.id !== convite.id));
      this.limparConfirmacao();
    } catch {
      this.erro.set('Não foi possível cancelar o convite. Tente novamente.');
    } finally {
      this.cancelando.set(null);
    }
  }

  /** "expira em 47 h" ou "expira em 30 min". */
  protected expiraEm(convite: ConviteEquipe): string {
    const restante = Date.parse(convite.expira_em) - this.agora();
    if (!Number.isFinite(restante) || restante <= 0) return 'Expirado';
    const minutos = Math.max(1, Math.round(restante / 60_000));
    return minutos >= 60 ? `expira em ${Math.floor(minutos / 60)} h` : `expira em ${minutos} min`;
  }

  private limparConfirmacao(): void {
    clearTimeout(this.avisoCopia);
    this.avisoCopia = undefined;
    this.copiado.set(false);
  }
}
