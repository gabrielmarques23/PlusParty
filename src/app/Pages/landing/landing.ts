import {
  AfterViewInit, Component, ElementRef, HostListener, Inject, NgZone, OnDestroy, PLATFORM_ID, ViewChild, signal,
} from '@angular/core';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { HeroLinesDirective } from './hero-lines.directive';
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
  protected readonly lugares = [
    { nome: 'Neon Club', imagem: '/img/estabelecimentos/neon-club-480.webp', capa: '/img/estabelecimentos/neon-club-960.webp', tipo: 'Noite e música' },
    { nome: 'Skyline Rooftop', imagem: '/img/estabelecimentos/skyline-rooftop-480.webp', capa: '/img/estabelecimentos/skyline-rooftop-960.webp', tipo: 'Rooftop' },
    { nome: 'Vinil Bar', imagem: '/img/estabelecimentos/vinil-bar-480.webp', capa: '/img/estabelecimentos/vinil-bar-960.webp', tipo: 'Bar e música' },
  ];
  protected readonly cena = signal(0);
  protected readonly introAtiva = signal(false);
  protected readonly introRevelando = signal(false);
  protected readonly menuAberto = signal(false);
  @ViewChild('botaoMenu') private botaoMenu!: ElementRef<HTMLButtonElement>;
  @ViewChild('menuLinks') private menuLinks!: ElementRef<HTMLElement>;
  @ViewChild('heroScroll', { static: true }) private heroScroll!: ElementRef<HTMLElement>;
  @ViewChild('heroPalco', { static: true }) private heroPalco!: ElementRef<HTMLElement>;
  private quadro = 0;
  private navegador: Window | null = null;
  private overflowAnterior: string | null = null;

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
    this.zona.runOutsideAngular(() => {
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
    if (!this.navegador || this.navegador.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const secao = this.heroScroll.nativeElement;
    const palco = this.heroPalco.nativeElement;
    const estilo = this.navegador.getComputedStyle(palco);
    if (estilo.position !== 'sticky') return;
    const topoFixo = Number.parseFloat(estilo.top) || 0;
    const percurso = Math.max(1, secao.offsetHeight - palco.offsetHeight);
    const progresso = Math.min(1, Math.max(0, (topoFixo - secao.getBoundingClientRect().top) / percurso));
    palco.style.setProperty('--progresso', String(progresso));
    const atual = Math.min(this.lugares.length - 1, Math.floor(progresso * this.lugares.length));
    if (atual !== this.cena()) this.zona.run(() => this.cena.set(atual));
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
    this.navegador.scrollTo({ top: inicio + percurso * (indice / this.lugares.length + (indice ? .01 : 0)), behavior: 'smooth' });
  }

  ngOnDestroy(): void {
    this.fecharMenu(false);
    this.navegador?.removeEventListener('scroll', this.agendar);
    this.navegador?.removeEventListener('resize', this.agendar);
    if (this.quadro) this.navegador?.cancelAnimationFrame(this.quadro);
  }
}
