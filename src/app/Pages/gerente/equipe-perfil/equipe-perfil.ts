import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Carregando } from '../../../components/carregando/carregando';
import { mensagemDoBanco } from '../../../erros-banco';
import { FuncionarioDetalhe } from '../../../models';
import { Desempenho, DesempenhoService, NOITES_DO_PERFIL } from '../../../services/desempenho.service';
import { EquipeService } from '../../../services/equipe.service';
import { Avatar } from '../componentes/avatar';
import { FocoDialogo } from '../componentes/foco-dialogo';
import { GraficoBarras, barraMaisAlta } from '../componentes/grafico-barras';

type Periodo = 'hoje' | 'semana';

/** Perfil de um atendente para o gerente: desempenho, cadastro e permissões. */
@Component({
  selector: 'app-equipe-perfil',
  imports: [Avatar, Carregando, DatePipe, GraficoBarras, RouterLink, FocoDialogo],
  templateUrl: './equipe-perfil.html',
  styleUrl: './equipe-perfil.scss',
})
export class EquipePerfil {
  private equipeService = inject(EquipeService);
  private desempenhoService = inject(DesempenhoService);
  private router = inject(Router);

  /** id do atendente, vindo da rota. */
  readonly id = input.required<string>();

  protected readonly noites = NOITES_DO_PERFIL;
  protected readonly carregando = signal(true);
  protected readonly funcionario = signal<FuncionarioDetalhe | null>(null);
  /** null quando os números não puderam ser lidos (o resto do perfil aparece mesmo assim). */
  protected readonly desempenho = signal<Desempenho | null>(null);
  protected readonly periodo = signal<Periodo>('hoje');
  protected readonly erro = signal<string | null>(null);
  protected readonly confirmandoRemocao = signal(false);
  protected readonly removendo = signal(false);
  /** null indica que a permissão ainda não pôde ser consultada. */
  protected readonly podeConvidar = signal<boolean | null>(null);
  protected readonly carregandoPermissao = signal(false);
  protected readonly alterandoPermissao = signal(false);
  protected readonly confirmandoPermissao = signal<boolean | null>(null);
  protected readonly erroPermissao = signal<string | null>(null);
  protected readonly avisoPermissao = signal<string | null>(null);
  private versaoPerfil = 0;

  constructor() {
    // A rota pode reutilizar o componente ao trocar de atendente no desktop.
    effect(() => {
      const id = this.id();
      untracked(() => void this.carregarPerfil(id));
    });
  }

  /** Os números do período escolhido, já com os textos de cada um. */
  protected readonly painel = computed(() => {
    const desempenho = this.desempenho();
    if (!desempenho) return null;

    const hoje = this.periodo() === 'hoje';
    const resumo = hoje ? desempenho.hoje : desempenho.semana;
    const pico = barraMaisAlta(resumo.barras);

    return {
      resumo,
      total: resumo.pedidos,
      rotuloTotal: hoje ? 'pedidos entregues hoje' : `pedidos nas últimas ${NOITES_DO_PERFIL} noites`,
      media: desempenho.semana.mediaPorNoite,
      rotuloMedia: hoje
        ? `média por noite (${NOITES_DO_PERFIL} noites)`
        : 'por noite trabalhada, em média',
      descricaoGrafico: hoje ? 'Pedidos entregues por hora, hoje' : 'Pedidos entregues por noite',
      leitura: !pico
        ? hoje
          ? 'Nenhum pedido entregue hoje ainda.'
          : `Nenhum pedido entregue nas últimas ${NOITES_DO_PERFIL} noites.`
        : hoje
          ? `O pico foi às ${pico.rotulo}, com ${pico.valor} ${pico.valor === 1 ? 'pedido entregue' : 'pedidos entregues'}.`
          : `A melhor noite foi ${pico.rotulo === 'Hoje' ? 'hoje' : pico.rotulo.toLowerCase()}, com ${pico.valor} ${pico.valor === 1 ? 'pedido' : 'pedidos'}.`,
      temBarras: pico !== null,
    };
  });

  private async carregarPerfil(id: string): Promise<void> {
    const versao = ++this.versaoPerfil;
    this.carregando.set(true);
    this.funcionario.set(null);
    this.desempenho.set(null);
    this.podeConvidar.set(null);
    this.carregandoPermissao.set(false);
    this.alterandoPermissao.set(false);
    this.confirmandoPermissao.set(null);
    this.erroPermissao.set(null);
    this.avisoPermissao.set(null);
    this.confirmandoRemocao.set(false);
    this.removendo.set(false);
    this.erro.set(null);
    try {
      const [funcionario, desempenho] = await Promise.all([
        this.equipeService.buscarFuncionario(id),
        // O desempenho é um complemento: sem ele, o perfil continua aparecendo.
        this.desempenhoService.buscar(id).catch(() => null),
      ]);
      if (versao !== this.versaoPerfil) return;
      this.funcionario.set(funcionario);
      this.desempenho.set(desempenho);
      if (funcionario) void this.carregarPermissao();
    } catch {
      if (versao === this.versaoPerfil) {
        this.erro.set('Não foi possível carregar o perfil. Atualize a página para tentar de novo.');
      }
    } finally {
      if (versao === this.versaoPerfil) this.carregando.set(false);
    }
  }

  protected async carregarPermissao(): Promise<void> {
    if (this.carregandoPermissao() || this.alterandoPermissao()) return;
    this.carregandoPermissao.set(true);
    this.erroPermissao.set(null);
    const versao = this.versaoPerfil;
    try {
      const permitido = await this.equipeService.permissaoConvites(this.id());
      if (versao === this.versaoPerfil) this.podeConvidar.set(permitido);
    } catch {
      if (versao === this.versaoPerfil) {
        this.podeConvidar.set(null);
        this.erroPermissao.set('Não foi possível consultar a permissão de convites.');
      }
    } finally {
      if (versao === this.versaoPerfil) this.carregandoPermissao.set(false);
    }
  }

  protected solicitarAlteracaoPermissao(): void {
    const atual = this.podeConvidar();
    if (atual === null || this.alterandoPermissao()) return;
    this.erroPermissao.set(null);
    this.avisoPermissao.set(null);
    this.confirmandoPermissao.set(!atual);
  }

  protected cancelarAlteracaoPermissao(): void {
    if (!this.alterandoPermissao()) this.confirmandoPermissao.set(null);
  }

  protected async alterarPermissao(): Promise<void> {
    const permitir = this.confirmandoPermissao();
    const id = this.funcionario()?.id;
    if (permitir === null || this.alterandoPermissao() || !id || id !== this.id()) return;
    this.alterandoPermissao.set(true);
    this.erroPermissao.set(null);
    const versao = this.versaoPerfil;
    try {
      await this.equipeService.definirPermissaoConvites(id, permitir);
      if (versao !== this.versaoPerfil) return;
      this.podeConvidar.set(permitir);
      this.avisoPermissao.set(permitir ? 'Permissão de convites concedida.' : 'Permissão de convites revogada.');
    } catch (erro) {
      if (versao === this.versaoPerfil) {
        this.erroPermissao.set(mensagemDoBanco(erro) ?? 'Não foi possível alterar a permissão. Tente novamente.');
      }
    } finally {
      if (versao === this.versaoPerfil) {
        this.alterandoPermissao.set(false);
        this.confirmandoPermissao.set(null);
      }
    }
  }

  protected cancelarRemocao(): void {
    if (this.removendo()) return;
    this.confirmandoRemocao.set(false);
  }

  protected async remover(): Promise<void> {
    if (this.removendo()) return;

    this.removendo.set(true);
    this.erro.set(null);
    try {
      await this.equipeService.remover(this.id());
      await this.router.navigateByUrl('/gerente/equipe', { replaceUrl: true });
    } catch (erro) {
      this.erro.set(mensagemDoBanco(erro) ?? 'Não foi possível remover. Tente novamente.');
      this.confirmandoRemocao.set(false);
      this.removendo.set(false);
    }
  }
}
