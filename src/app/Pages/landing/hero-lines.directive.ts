import { isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit, Directive, ElementRef, inject, input, NgZone, OnDestroy, PLATFORM_ID,
} from '@angular/core';

const SVG_NS = 'http://www.w3.org/2000/svg';
const RADIUS = 155;

/**
 * Substitui temporariamente o padrão do SVG por linhas deformáveis.
 * O padrão original permanece como fallback sem JavaScript e em telas de toque.
 */
@Directive({ selector: 'svg[appHeroLines]', standalone: true })
export class HeroLinesDirective implements AfterViewInit, OnDestroy {
  readonly appHeroLines = input.required<HTMLElement>();

  private readonly svg = inject<ElementRef<SVGSVGElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);
  private readonly platform = inject(PLATFORM_ID);
  private host?: HTMLElement;
  private base?: SVGPathElement;
  private group?: SVGGElement;
  private fine?: MediaQueryList;
  private reduced?: MediaQueryList;
  private frame = 0;
  private lastTime = 0;
  private x = 0;
  private y = 0;
  private targetX = 0;
  private targetY = 0;
  private strength = 0;
  private targetStrength = 0;
  private listening = false;
  private paths: SVGPathElement[] = [];

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platform)) return;
    this.host = this.appHeroLines();
    this.base = this.svg.querySelector<SVGPathElement>('[data-hero-lines-base]') ?? undefined;
    if (!this.base || typeof window.matchMedia !== 'function') return;

    this.zone.runOutsideAngular(() => {
      this.fine = window.matchMedia('(hover: hover) and (pointer: fine)');
      this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.fine.addEventListener('change', this.updateMode);
      this.reduced.addEventListener('change', this.updateMode);
      window.addEventListener('resize', this.resetOnResize, { passive: true });
      this.updateMode();
    });
  }

  private readonly updateMode = (): void => {
    const enabled = !!this.fine?.matches && !this.reduced?.matches;
    if (enabled === this.listening || !this.host) return;
    this.listening = enabled;
    if (enabled) {
      this.host.addEventListener('pointermove', this.move, { passive: true });
      this.host.addEventListener('pointerleave', this.leave, { passive: true });
      this.host.addEventListener('pointercancel', this.leave, { passive: true });
    } else {
      this.removePointerListeners();
      this.reset();
    }
  };

  private readonly move = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return;
    const rect = this.svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.targetX = event.clientX - rect.left;
    this.targetY = event.clientY - rect.top;
    if (!this.strength) {
      this.x = this.targetX;
      this.y = this.targetY;
    }
    this.targetStrength = 1;
    this.schedule();
  };

  private readonly leave = (): void => {
    this.targetStrength = 0;
    this.schedule();
  };

  private readonly resetOnResize = (): void => {
    if (this.group || this.frame) this.reset();
  };

  private schedule(): void {
    if (!this.frame) this.frame = window.requestAnimationFrame(this.tick);
  }

  private readonly tick = (time: number): void => {
    this.frame = 0;
    const dt = this.lastTime ? Math.min(50, time - this.lastTime) : 16;
    this.lastTime = time;
    const follow = 1 - Math.exp(-dt / 65);
    const fade = 1 - Math.exp(-dt / (this.targetStrength ? 85 : 105));
    this.x += (this.targetX - this.x) * follow;
    this.y += (this.targetY - this.y) * follow;
    this.strength += (this.targetStrength - this.strength) * fade;

    if (!this.targetStrength && this.strength < 0.015) {
      this.reset();
      return;
    }
    this.draw();
    if (Math.abs(this.targetStrength - this.strength) > 0.002 ||
        Math.abs(this.targetX - this.x) > 0.2 || Math.abs(this.targetY - this.y) > 0.2) {
      this.schedule();
    } else {
      this.lastTime = 0;
    }
  };

  private draw(): void {
    const { width, height } = this.svg.getBoundingClientRect();
    if (!width || !height) return;
    if (!this.group) {
      this.group = document.createElementNS(SVG_NS, 'g');
      this.group.setAttribute('fill', 'none');
      this.group.setAttribute('stroke', '#2F6BFF');
      this.group.setAttribute('stroke-width', '1');
      this.group.setAttribute('pointer-events', 'none');
      this.svg.appendChild(this.group);
      this.base?.setAttribute('visibility', 'hidden');
      for (let x = 0; x < 1000; x += 24) {
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('vector-effect', 'non-scaling-stroke');
        this.group.appendChild(path);
        this.paths.push(path);
      }
    }

    // Os vértices do padrão mantêm a geometria original fora da área de influência.
    // Dentro dela, amostras em pixels de tela produzem a curvatura local.
    const ys = new Set<number>([0, 1000]);
    for (let y = 0; y < 1000; y += 260) {
      for (const offset of [0, 78, 151, 260]) {
        if (y + offset < 1000) ys.add(y + offset);
      }
    }
    const start = Math.max(0, (this.y - RADIUS) * 1000 / height);
    const end = Math.min(1000, (this.y + RADIUS) * 1000 / height);
    const step = 12 * 1000 / height;
    for (let y = start; y < end; y += step) ys.add(y);
    if (start < end) ys.add(end);
    const rows = [...ys].sort((a, b) => a - b).map((y) => {
      const phase = y % 260;
      const offset = phase < 78 ? 3 + 12 * phase / 78
        : phase < 151 ? 15 - 10 * (phase - 78) / 73
          : 5 - 2 * (phase - 151) / 109;
      return { y, offset, screenY: y * height / 1000 };
    });

    this.paths.forEach((path, index) => {
      let d = '';
      for (const row of rows) {
        const x = index * 24 + row.offset;
        const screenX = x * width / 1000;
        const dx = this.x - screenX;
        const dy = this.y - row.screenY;
        const distance = Math.hypot(dx, dy);
        const t = Math.max(0, 1 - distance / RADIUS);
        const influence = t * t * (3 - 2 * t) * this.strength;
        const bentX = x + dx * influence * 0.34 * 1000 / width;
        const bentY = row.y + dy * influence * 0.08 * 1000 / height;
        d += `${d ? 'L' : 'M'}${bentX.toFixed(2)} ${bentY.toFixed(2)}`;
      }
      if (path.getAttribute('d') !== d) path.setAttribute('d', d);
    });
  }

  private removePointerListeners(): void {
    this.host?.removeEventListener('pointermove', this.move);
    this.host?.removeEventListener('pointerleave', this.leave);
    this.host?.removeEventListener('pointercancel', this.leave);
  }

  private reset(): void {
    if (this.frame) window.cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.lastTime = 0;
    this.strength = 0;
    this.targetStrength = 0;
    this.group?.remove();
    this.group = undefined;
    this.paths = [];
    this.base?.removeAttribute('visibility');
  }

  ngOnDestroy(): void {
    if (!isPlatformBrowser(this.platform)) return;
    this.removePointerListeners();
    this.fine?.removeEventListener('change', this.updateMode);
    this.reduced?.removeEventListener('change', this.updateMode);
    window.removeEventListener('resize', this.resetOnResize);
    this.reset();
  }
}
