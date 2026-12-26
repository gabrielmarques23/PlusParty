import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Carregando } from '../../components/carregando/carregando';
import { Logo } from '../../components/logo/logo';
import { MinhaSolicitacaoEquipe } from '../../models';
import { AuthService } from '../../services/auth.service';
import { EquipeService } from '../../services/equipe.service';
import { EstadoConexaoRealtime, SupabaseService } from '../../services/supabase.service';

/**
 * Acompanha o pedido para trabalhar num bar: esperando o gerente, aprovado ou
 * recusado. Muda sozinha quando o gerente responde.
 */
@Component({
  selector: 'app-atendente-aguardando',
  imports: [Carregando, Logo],
  templateUrl: './atendente-aguardando.html',
  styleUrls: ['../login/login.scss', './atendente-aguardando.scss'],
})
export class AtendenteAguardandoPage implements OnInit {
  private authService = inject(AuthService);
  private equipeService = inject(EquipeService);
  private supabase = inject(SupabaseService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  protected readonly carregando = signal(true);
  protected readonly solicitacao = signal<MinhaSolicitacaoEquipe | null>(null);
  protected readonly processando = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly estadoConexao = signal<EstadoConexaoRealtime>('conectando');

  /** Já saindo desta tela: os avisos do banco que chegarem não devem trazer de volta. */
  private saindo = false;
  private destruido = false;
  private versaoLeitura = 0;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destruido = true;
      this.versaoLeitura++;
    });
  }

  async ngOnInit(): Promise<void> {
    let usuario;
    try {
      usuario = await this.authService.usuarioAtual();
    } catch {
      if (!this.destruido) {
        this.erro.set('Não foi possível consultar sua sessão. Atualize a página para tentar de novo.');
        this.carregando.set(false);
      }
      return;
    }
    if (this.destruido) return;
    if (usuario) {
      const pararDeEscutar = this.supabase.escutarMudancas(
        [{ tabela: 'solicitacoes_equipe', filtro: `usuario_id=eq.${usuario.id}` }],
        () => void this.carregar(),
        (estado) => {
          this.estadoConexao.set(estado);
          if (estado === 'conectado') void this.carregar();
        },
      );
      this.destroyRef.onDestroy(pararDeEscutar);
    }

    await this.carregar();
  }

  /** O gerente aprovou: o perfil mudou no banco, então a cópia guardada na aba é descartada. */
  protected async entrar(): Promise<void> {
    if (this.saindo) return;
    this.saindo = true;
    try {
      this.authService.esquecerPerfil();
      await this.navegar('/atendente/pedidos', true);
    } catch {
      this.restaurarSaida();
    }
  }

  /** Enquanto espera, a pessoa continua sendo cliente e pode usar o app normalmente. */
  protected async usarComoCliente(): Promise<void> {
    if (this.saindo) return;
    this.saindo = true;
    await this.navegar('/cliente/home');
  }

  /** Cancela o pedido pendente ou dispensa o recusado e segue como cliente. */
  protected async cancelarPedido(): Promise<void> {
    await this.desistirEIrPara('/cliente/home');
  }

  protected async sair(): Promise<void> {
    if (this.saindo) return;
    this.saindo = true;
    try {
      await this.authService.sair();
      await this.navegar('/login');
    } catch {
      this.restaurarSaida();
    }
  }

  private async navegar(destino: string, replaceUrl = false): Promise<boolean> {
    try {
      const navegou = await this.router.navigateByUrl(destino, { replaceUrl });
      if (!navegou) this.restaurarSaida();
      return navegou;
    } catch {
      this.restaurarSaida();
      return false;
    }
  }

  private restaurarSaida(): void {
    this.saindo = false;
    this.processando.set(false);
    this.erro.set('Não foi possível concluir a saída. Tente novamente ou atualize a página.');
  }

  private async carregar(): Promise<void> {
    if (this.saindo || this.destruido) return;
    const versao = ++this.versaoLeitura;

    try {
      const solicitacao = await this.equipeService.buscarMinhaSolicitacao();
      if (this.saindo || this.destruido || versao !== this.versaoLeitura) return;

      // Sem pedido, não há o que acompanhar: entrar na equipe só por convite.
      if (!solicitacao) {
        await this.router.navigateByUrl('/cliente/home', { replaceUrl: true });
        return;
      }

      this.solicitacao.set(solicitacao);
      this.erro.set(null);
    } catch {
      if (this.destruido || versao !== this.versaoLeitura) return;
      this.erro.set('Não foi possível consultar o seu pedido. Atualize a página para tentar de novo.');
    } finally {
      if (!this.destruido && versao === this.versaoLeitura) this.carregando.set(false);
    }
  }

  /** Apaga o pedido (pendente ou recusado). Um convite novo pode criar outro. */
  private async desistirEIrPara(destino: string): Promise<void> {
    const solicitacao = this.solicitacao();
    if (!solicitacao || this.processando() || this.saindo) return;

    this.processando.set(true);
    this.erro.set(null);
    this.saindo = true;

    try {
      await this.equipeService.desistir(solicitacao.id);
      this.solicitacao.set(null);
      await this.navegar(destino, true);
    } catch {
      this.saindo = false;
      this.processando.set(false);
      await this.carregar();
      if (!this.erro() && this.solicitacao()?.status === 'pendente') {
        this.erro.set('Não foi possível cancelar agora. Tente novamente.');
      }
    }
  }
}
