import {
  AfterViewInit, Component, ElementRef, Inject, NgZone, OnDestroy, PLATFORM_ID, ViewChild, signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './landing.html',
  styleUrl: './landing.scss',
})
export class LandingPage implements AfterViewInit, OnDestroy {
  protected readonly lugares = [
    { nome: 'Neon Club', imagem: '/img/estabelecimentos/neon-club-480.webp', capa: '/img/estabelecimentos/neon-club-960.webp', tipo: 'Noite e música' },
    { nome: 'Skyline Rooftop', imagem: '/img/estabelecimentos/skyline-rooftop-480.webp', capa: '/img/estabelecimentos/skyline-rooftop-960.webp', tipo: 'Rooftop' },
    { nome: 'Vinil Bar', imagem: '/img/estabelecimentos/vinil-bar-480.webp', capa: '/img/estabelecimentos/vinil-bar-960.webp', tipo: 'Bar e música' },
  ];
  protected readonly cena = signal(0);
  @ViewChild('heroScroll', { static: true }) private heroScroll!: ElementRef<HTMLElement>;
  @ViewChild('heroPalco', { static: true }) private heroPalco!: ElementRef<HTMLElement>;
  private quadro = 0;
  private navegador: Window | null = null;

  constructor(private readonly zona: NgZone, @Inject(PLATFORM_ID) private readonly plataforma: object) {}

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
    const percurso = Math.max(1, secao.offsetHeight - palco.offsetHeight);
    const progresso = Math.min(1, Math.max(0, -secao.getBoundingClientRect().top / percurso));
    palco.style.setProperty('--progresso', String(progresso));
    const atual = Math.min(this.lugares.length - 1, Math.floor(progresso * this.lugares.length));
    if (atual !== this.cena()) this.zona.run(() => this.cena.set(atual));
  }

  protected irParaCena(indice: number): void {
    if (!this.navegador) return;
    if (this.navegador.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.cena.set(indice);
      return;
    }
    const secao = this.heroScroll.nativeElement;
    const percurso = secao.offsetHeight - this.heroPalco.nativeElement.offsetHeight;
    const inicio = this.navegador.scrollY + secao.getBoundingClientRect().top;
    this.navegador.scrollTo({ top: inicio + percurso * (indice / this.lugares.length + (indice ? .01 : 0)), behavior: 'smooth' });
  }

  ngOnDestroy(): void {
    this.navegador?.removeEventListener('scroll', this.agendar);
    this.navegador?.removeEventListener('resize', this.agendar);
    if (this.quadro) this.navegador?.cancelAnimationFrame(this.quadro);
  }
}
