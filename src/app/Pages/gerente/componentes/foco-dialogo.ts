import { DOCUMENT } from '@angular/common';
import { Directive, ElementRef, OnDestroy, inject } from '@angular/core';

const dialogos: HTMLElement[] = [];
const FOCAVEIS = 'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex], [contenteditable="true"]';

/** Mantém o foco no diálogo superior e o devolve ao acionador ao fechar. */
@Directive({
  selector: '[focoDialogo]',
  host: { tabindex: '-1' },
})
export class FocoDialogo implements OnDestroy {
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly documento = inject(DOCUMENT);
  private readonly anterior = this.documento.activeElement as HTMLElement | null;

  constructor() {
    dialogos.push(this.elemento);
    this.documento.addEventListener('keydown', this.aoTeclar, true);
    this.documento.addEventListener('focusin', this.aoFocar, true);
    queueMicrotask(() => {
      if (this.noTopo() && this.elemento.isConnected) this.focarInicial();
    });
  }

  ngOnDestroy(): void {
    const eraTopo = this.noTopo();
    const indice = dialogos.indexOf(this.elemento);
    if (indice >= 0) dialogos.splice(indice, 1);
    this.documento.removeEventListener('keydown', this.aoTeclar, true);
    this.documento.removeEventListener('focusin', this.aoFocar, true);
    if (eraTopo) {
      queueMicrotask(() => {
        const topo = dialogos.at(-1);
        if (this.anterior?.isConnected && (!topo || topo.contains(this.anterior))) {
          this.anterior.focus({ preventScroll: true });
        } else if (topo?.isConnected && !topo.contains(this.documento.activeElement)) {
          topo.focus({ preventScroll: true });
        }
      });
    }
  }

  private noTopo(): boolean {
    return dialogos.at(-1) === this.elemento;
  }

  private focaveis(): HTMLElement[] {
    return Array.from(this.elemento.querySelectorAll<HTMLElement>(FOCAVEIS)).filter((el) => {
      if (el.tabIndex < 0 || el.matches(':disabled') || el.closest('[hidden], [inert]')) return false;
      for (let atual: HTMLElement | null = el; atual && atual !== this.elemento; atual = atual.parentElement) {
        const estilo = this.documento.defaultView?.getComputedStyle(atual);
        if (estilo?.display === 'none' || estilo?.visibility === 'hidden') return false;
      }
      return true;
    });
  }

  private focarInicial(): void {
    const itens = this.focaveis();
    const inicial = itens.find((el) => el.hasAttribute('data-foco-inicial')) ?? itens[0] ?? this.elemento;
    inicial.focus({ preventScroll: true });
  }

  private readonly aoFocar = (evento: FocusEvent): void => {
    if (this.noTopo() && evento.target instanceof Node && !this.elemento.contains(evento.target)) {
      this.focarInicial();
    }
  };

  private readonly aoTeclar = (evento: KeyboardEvent): void => {
    if (!this.noTopo() || evento.key !== 'Tab') return;
    const itens = this.focaveis();
    const atual = this.documento.activeElement;
    if (!itens.length || !this.elemento.contains(atual)) {
      evento.preventDefault();
      this.focarInicial();
    } else if (evento.shiftKey && (atual === itens[0] || atual === this.elemento)) {
      evento.preventDefault();
      itens[itens.length - 1].focus();
    } else if (!evento.shiftKey && atual === itens[itens.length - 1]) {
      evento.preventDefault();
      itens[0].focus();
    }
  };
}
