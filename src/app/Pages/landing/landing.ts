import {
  AfterViewInit, Component, ElementRef, HostListener, Inject, NgZone, OnDestroy, PLATFORM_ID, ViewChild, signal,
} from '@angular/core';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { HeroLinesDirective } from './hero-lines.directive';
import { LINHAS_HERO } from './hero-lines.geometry';
import { LandingIntro } from './landing-intro/landing-intro';

// A abertura pertence ao documento atual e reinicia em um novo carregamento.
const documentosVisitados = new WeakSet<Document>();

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [RouterLink, HeroLinesDirective, LandingIntro],
  templateUrl: './landing.html',
  styleUrls: ['./landing.scss', './landing-shell.scss'],
})
export class LandingPage implements AfterViewInit, OnDestroy {
  protected readonly linhasHero = LINHAS_HERO;
  protected readonly lugares = [
    { nome: 'Neon Club', imagem: '/img/estabelecimentos/neon-club-480.webp', capa: '/img/estabelecimentos/neon-club-960.webp', tipo: 'Noite e música' },
    { nome: 'Skyline Rooftop', imagem: '/img/estabelecimentos/skyline-rooftop-480.webp', capa: '/img/estabelecimentos/skyline-rooftop-960.webp', tipo: 'Rooftop' },
    { nome: 'Vinil Bar', imagem: '/img/estabelecimentos/vinil-bar-480.webp', capa: '/img/estabelecimentos/vinil-bar-960.webp', tipo: 'Bar e música' },
  ];
  protected readonly cena = signal(0);
  protected readonly controlesOcultos = signal(false);
  protected readonly menuAberto = signal(false);
  protected readonly introAtiva = signal(false);
  protected readonly introRevelando = signal(false);
  @ViewChild('botaoMenu') private botaoMenu!: ElementRef<HTMLButtonElement>;
  @ViewChild('menuLinks') private menuLinks!: ElementRef<HTMLElement>;
  @ViewChild('heroScroll', { static: true }) private heroScroll!: ElementRef<HTMLElement>;
  @ViewChild('heroPalco', { static: true }) private heroPalco!: ElementRef<HTMLElement>;
  private quadro = 0;
  private aberturaAtual = 0;
  private instanteAbertura = 0;
  private entradaExperienciaAtual = 0;
  private instanteEntrada = 0;
  private quadroDestino = 0;
  private navegador: Window | null = null;
  private movimentoReduzido: MediaQueryList | null = null;
  private experiencia: HTMLElement | null = null;
  private overflowAnterior: string | null = null;

  private get fimCenas(): number {
    return this.navegador && this.navegador.innerWidth <= 600 ? .7 : .4;
  }

  constructor(
    private readonly zona: NgZone,
    @Inject(PLATFORM_ID) private readonly plataforma: object,
    @Inject(DOCUMENT) private readonly documento: Document,
  ) {
    if (!isPlatformBrowser(this.plataforma) || !this.documento.defaultView) return;
    const destino = this.documento.defaultView.location.hash;
    const primeiraEntrada = !documentosVisitados.has(this.documento);
    documentosVisitados.add(this.documento);
    this.introAtiva.set(primeiraEntrada && destino !== '#experiencia' && destino !== '#lugares');
  }

  protected finalizarIntro(): void {
    this.introAtiva.set(false);
    this.introRevelando.set(false);
  }

  protected alternarMenu(): void {
    if (!this.navegador) return;
    if (this.menuAberto()) {
      this.fecharMenu(true);
      return;
    }
    this.overflowAnterior = this.documento.body.style.overflow;
    this.documento.body.style.overflow = 'hidden';
    this.menuAberto.set(true);
    this.navegador.requestAnimationFrame(() => {
      if (this.menuAberto()) this.menuLinks.nativeElement.querySelector('a')?.focus();
    });
  }

  protected fecharMenu(restaurarFoco: boolean): void {
    if (!this.menuAberto()) return;
    this.menuAberto.set(false);
    if (this.overflowAnterior !== null) {
      this.documento.body.style.overflow = this.overflowAnterior;
      this.overflowAnterior = null;
    }
    if (restaurarFoco) this.botaoMenu.nativeElement.focus();
  }

  protected irSecao(id: string): void {
    this.fecharMenu(true);
    this.navegador?.requestAnimationFrame(() => {
      this.documento.getElementById(id)?.focus({ preventScroll: true });
    });
  }

  @HostListener('document:keydown', ['$event'])
  protected teclado(evento: KeyboardEvent): void {
    if (!this.menuAberto()) return;
    if (evento.key === 'Escape') {
      evento.preventDefault();
      this.fecharMenu(true);
    } else if (evento.key === 'Tab') {
      const links = Array.from(this.menuLinks.nativeElement.querySelectorAll<HTMLAnchorElement>('a'));
      const controles: HTMLElement[] = [this.botaoMenu.nativeElement, ...links];
      const indice = controles.indexOf(this.documento.activeElement as HTMLElement);
      if (evento.shiftKey && indice <= 0) {
        evento.preventDefault();
        controles[controles.length - 1].focus();
      } else if (!evento.shiftKey && (indice === controles.length - 1 || indice < 0)) {
        evento.preventDefault();
        controles[0].focus();
      }
    }
  }

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.plataforma)) return;
    this.navegador = window;
    this.experiencia = this.documento.getElementById('experiencia');
    const destino = this.documento.defaultView?.location.hash;
    if (destino === '#experiencia' || destino === '#lugares') {
      this.quadroDestino = window.requestAnimationFrame(() => {
        this.quadroDestino = 0;
        this.documento.querySelector(destino)?.scrollIntoView({ behavior: 'instant' });
      });
    }
    this.zona.runOutsideAngular(() => {
      this.movimentoReduzido = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.movimentoReduzido.addEventListener('change', this.agendar);
      window.addEventListener('scroll', this.agendar, { passive: true });
      window.addEventListener('resize', this.agendar, { passive: true });
      this.atualizar();
    });
  }

  private readonly agendar = (): void => {
    if (!this.navegador || this.quadro) return;
    this.quadro = this.navegador.requestAnimationFrame(() => {
      this.quadro = 0;
      this.atualizar();
    });
  };

  private atualizar(): void {
    if (!this.navegador) return;
    const secao = this.heroScroll.nativeElement;
    const palco = this.heroPalco.nativeElement;
    if (this.movimentoReduzido?.matches) {
      this.aberturaAtual = 0;
      this.instanteAbertura = 0;
      palco.style.setProperty('--abertura', '0');
      if (this.controlesOcultos()) this.zona.run(() => this.controlesOcultos.set(false));
      this.atualizarExperiencia();
      return;
    }
    const estilo = this.navegador.getComputedStyle(palco);
    if (estilo.position !== 'sticky') {
      this.atualizarExperiencia();
      return;
    }
    const topoFixo = Number.parseFloat(estilo.top) || 0;
    const percurso = Math.max(1, secao.offsetHeight - palco.offsetHeight);
    const progresso = Math.min(1, Math.max(0, (topoFixo - secao.getBoundingClientRect().top) / percurso));
    palco.style.setProperty('--progresso', String(progresso));
    // A foto começa a abrir durante a rolagem e acompanha o alvo com suavização.
    const fimAbertura = this.navegador.innerWidth > 600 ? .49 : .68;
    const aberturaLinear = Math.min(1, Math.max(0, (progresso - .2) / (fimAbertura - .2)));
    const alvo = aberturaLinear ** 3 * (aberturaLinear * (aberturaLinear * 6 - 15) + 10);
    const agora = this.navegador.performance.now();
    const intervalo = this.instanteAbertura ? Math.min(50, agora - this.instanteAbertura) : 16;
    const mistura = 1 - Math.exp(-intervalo / 210);
    this.aberturaAtual += (alvo - this.aberturaAtual) * mistura;
    if (Math.abs(alvo - this.aberturaAtual) < .001) {
      this.aberturaAtual = alvo;
      this.instanteAbertura = 0;
    } else {
      this.instanteAbertura = agora;
      this.agendar();
    }
    palco.style.setProperty('--abertura', String(this.aberturaAtual));
    if (this.controlesOcultos() !== (this.aberturaAtual >= .45)) {
      this.zona.run(() => this.controlesOcultos.set(this.aberturaAtual >= .45));
    }
    const atual = Math.min(this.lugares.length - 1, Math.floor(progresso / this.fimCenas * this.lugares.length));
    if (atual !== this.cena()) this.zona.run(() => this.cena.set(atual));
    this.atualizarExperiencia();
  }

  private atualizarExperiencia(): void {
    const secao = this.experiencia;
    const janela = this.navegador;
    const palco = secao?.querySelector<HTMLElement>('.experiencia-palco');
    if (!secao || !janela || !palco) return;
    const estilo = janela.getComputedStyle(palco);
    if (this.movimentoReduzido?.matches || estilo.position !== 'sticky') {
      this.entradaExperienciaAtual = 0;
      this.instanteEntrada = 0;
      secao.style.removeProperty('--experiencia-entrada');
      secao.style.removeProperty('--experiencia-percurso');
      secao.style.removeProperty('--experiencia-antecipacao');
      return;
    }
    const topo = Number.parseFloat(estilo.top) || 0;
    const distancia = secao.getBoundingClientRect().top - topo;
    secao.style.setProperty('--experiencia-antecipacao', `${Math.min(janela.innerHeight * .18, Math.max(0, distancia))}px`);
    const entradaBruta = Math.min(1, Math.max(0, 1 - distancia / (janela.innerHeight * .18)));
    // Retarda a borda enquanto a foto abre, preservando o destino ao fixar a seção.
    const entrada = entradaBruta ** (1 + 3 * (1 - this.aberturaAtual));
    const alvo = entrada ** 3 * (entrada * (entrada * 6 - 15) + 10);
    const agora = janela.performance.now();
    const intervalo = this.instanteEntrada ? Math.min(50, agora - this.instanteEntrada) : 16;
    this.entradaExperienciaAtual += (alvo - this.entradaExperienciaAtual) * (1 - Math.exp(-intervalo / 260));
    if (Math.abs(alvo - this.entradaExperienciaAtual) < .001 || distancia < -janela.innerHeight * .15) {
      this.entradaExperienciaAtual = alvo;
      this.instanteEntrada = 0;
    } else {
      this.instanteEntrada = agora;
      this.agendar();
    }
    const percurso = Math.min(1, Math.max(0, -distancia / Math.max(1, secao.offsetHeight - palco.offsetHeight)));
    secao.style.setProperty('--experiencia-entrada', String(this.entradaExperienciaAtual));
    secao.style.setProperty('--experiencia-percurso', String(percurso));
  }

  protected irParaCena(indice: number): void {
    if (!this.navegador) return;
    const palco = this.heroPalco.nativeElement;
    const estilo = this.navegador.getComputedStyle(palco);
    if (this.navegador.matchMedia('(prefers-reduced-motion: reduce)').matches || estilo.position !== 'sticky') {
      this.cena.set(indice);
      return;
    }
    const secao = this.heroScroll.nativeElement;
    const percurso = secao.offsetHeight - palco.offsetHeight;
    const topoFixo = Number.parseFloat(estilo.top) || 0;
    const inicio = this.navegador.scrollY + secao.getBoundingClientRect().top - topoFixo;
    this.navegador.scrollTo({ top: inicio + percurso * (this.fimCenas * indice / this.lugares.length + (indice ? .01 : 0)), behavior: 'smooth' });
  }

  ngOnDestroy(): void {
    this.fecharMenu(false);
    this.navegador?.removeEventListener('scroll', this.agendar);
    this.navegador?.removeEventListener('resize', this.agendar);
    this.movimentoReduzido?.removeEventListener('change', this.agendar);
    if (this.quadro) this.navegador?.cancelAnimationFrame(this.quadro);
    if (this.quadroDestino) this.navegador?.cancelAnimationFrame(this.quadroDestino);
  }
}
