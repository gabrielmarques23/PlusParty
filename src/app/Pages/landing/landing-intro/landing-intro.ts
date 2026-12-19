import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit, Component, inject, input, NgZone, OnDestroy, output, PLATFORM_ID, signal,
} from '@angular/core';
import { LINHAS_HERO } from '../hero-lines.geometry';

/** Abertura da landing. O progresso representa verificações concluídas. */
@Component({
  selector: 'app-landing-intro',
  standalone: true,
  templateUrl: './landing-intro.html',
  styleUrl: './landing-intro.scss',
  host: { '(document:keydown.escape)': 'pular()' },
})
export class LandingIntro implements AfterViewInit, OnDestroy {
  protected readonly linhasHero = LINHAS_HERO;
  readonly imagem = input.required<string>();
  readonly progresso = signal(0);
  readonly saindo = signal(false);
  readonly revelando = output<void>();
  readonly finalizada = output<void>();

  private readonly documento = inject(DOCUMENT);
  private readonly plataforma = inject(PLATFORM_ID);
  private readonly zona = inject(NgZone);
  private navegador: Window | null = null;
  private movimento: MediaQueryList | null = null;
  private imagemPendente: HTMLImageElement | null = null;
  private quadro = 0;
  private limite = 0;
  private espera = 0;
  private saida = 0;
  private inicio = 0;
  private ultimoQuadro = 0;
  private valor = 0;
  private etapas = 10; // A aplicação já foi renderizada.
  private overflowAnterior: { valor: string; prioridade: string } | null = null;
  private destruida = false;
  private encerrando = false;
  private concluida = false;

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.plataforma)) return;
    this.navegador = this.documento.defaultView;
    if (!this.navegador) return;
    this.movimento = this.navegador.matchMedia('(prefers-reduced-motion: reduce)');
    this.movimento.addEventListener('change', this.aoMudarMovimento);
    this.travarRolagem();

    // A emissão após a renderização evita alterar o pai durante a checagem.
    if (this.movimento.matches) {
      queueMicrotask(() => {
        if (!this.destruida) this.finalizarImediatamente();
      });
      return;
    }
    this.zona.runOutsideAngular(() => {
      const janela = this.navegador!;
      this.inicio = janela.performance.now();
      this.ultimoQuadro = this.inicio;
      this.carregarImagem();
      const fontes = this.documento.fonts;
      if (fontes) {
        fontes.load('900 1em "Obviously Narrow"').then(
          () => this.concluirEtapa(35),
          () => this.concluirEtapa(35),
        );
      } else {
        this.concluirEtapa(35);
      }
      // Recursos indisponíveis usam o fallback visual após este limite.
      this.limite = janela.setTimeout(() => {
        this.etapas = 100;
        this.limite = 0;
      }, 1400);
      this.quadro = janela.requestAnimationFrame(this.atualizar);
    });
  }

  private carregarImagem(): void {
    const imagem = this.documento.createElement('img');
    this.imagemPendente = imagem;
    let resolvida = false;
    const resolver = (): void => {
      if (resolvida) return;
      resolvida = true;
      imagem.onload = null;
      imagem.onerror = null;
      this.imagemPendente = null;
      this.concluirEtapa(55);
    };
    imagem.onload = resolver;
    imagem.onerror = resolver;
    imagem.src = this.imagem();
    if (imagem.complete) resolver();
  }

  private concluirEtapa(peso: number): void {
    if (!this.destruida && !this.encerrando && !this.concluida) {
      this.etapas = Math.min(100, this.etapas + peso);
    }
  }

  private readonly atualizar = (agora: number): void => {
    this.quadro = 0;
    if (!this.navegador || this.destruida || this.encerrando) return;
    const dt = Math.max(0, Math.min(100, agora - this.ultimoQuadro));
    this.ultimoQuadro = agora;
    const ritmo = Math.min(100, (agora - this.inicio) * 100 / 1100);
    const alvo = Math.min(this.etapas, ritmo);
    this.valor = Math.min(alvo, this.valor + dt * 0.18);
    const inteiro = Math.floor(this.valor);
    if (inteiro !== this.progresso()) this.zona.run(() => this.progresso.set(inteiro));
    if (inteiro >= 100) {
      this.iniciarSaida();
    } else {
      this.quadro = this.navegador.requestAnimationFrame(this.atualizar);
    }
  };

  /** Permite dispensar a abertura pelo teclado. */
  pular(): void {
    if (!this.navegador || this.destruida || this.concluida) return;
    this.finalizarImediatamente();
  }

  private iniciarSaida(): void {
    if (!this.navegador || this.destruida || this.encerrando || this.concluida) return;
    this.encerrando = true;
    this.cancelarTrabalho();
    this.zona.run(() => this.progresso.set(100));
    this.espera = this.navegador.setTimeout(() => {
      this.espera = 0;
      if (this.destruida) return;
      this.zona.run(() => {
        this.saindo.set(true);
        this.revelando.emit();
      });
      if (this.destruida) return;
      // 180ms de compressão e preenchimento, 780ms de saída diagonal.
      this.saida = this.navegador!.setTimeout(() => this.finalizar(), 1000);
    }, 100);
  }

  private readonly aoMudarMovimento = (): void => {
    if (this.movimento?.matches && !this.destruida && !this.concluida) {
      this.finalizarImediatamente();
    }
  };

  private finalizarImediatamente(): void {
    if (this.destruida || this.concluida) return;
    this.cancelarTrabalho();
    if (!this.saindo()) {
      this.encerrando = true;
      this.zona.run(() => {
        this.progresso.set(100);
        this.saindo.set(true);
        this.revelando.emit();
      });
    }
    this.finalizar();
  }

  private finalizar(): void {
    if (this.destruida || this.concluida) return;
    this.concluida = true;
    this.cancelarTrabalho();
    this.destravarRolagem();
    this.movimento?.removeEventListener('change', this.aoMudarMovimento);
    this.zona.run(() => this.finalizada.emit());
  }

  private travarRolagem(): void {
    const estilo = this.documento.body.style;
    this.overflowAnterior = {
      valor: estilo.getPropertyValue('overflow'),
      prioridade: estilo.getPropertyPriority('overflow'),
    };
    estilo.setProperty('overflow', 'hidden');
  }

  private destravarRolagem(): void {
    if (!this.overflowAnterior) return;
    const estilo = this.documento.body.style;
    estilo.setProperty('overflow', this.overflowAnterior.valor, this.overflowAnterior.prioridade);
    this.overflowAnterior = null;
  }

  private cancelarTrabalho(): void {
    if (this.navegador) {
      this.navegador.cancelAnimationFrame(this.quadro);
      this.navegador.clearTimeout(this.limite);
      this.navegador.clearTimeout(this.espera);
      this.navegador.clearTimeout(this.saida);
    }
    this.quadro = this.limite = this.espera = this.saida = 0;
    if (this.imagemPendente) {
      this.imagemPendente.onload = null;
      this.imagemPendente.onerror = null;
      this.imagemPendente = null;
    }
  }

  ngOnDestroy(): void {
    this.destruida = true;
    this.cancelarTrabalho();
    this.movimento?.removeEventListener('change', this.aoMudarMovimento);
    this.destravarRolagem();
  }
}
