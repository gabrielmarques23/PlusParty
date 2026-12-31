import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FocoDialogo } from './foco-dialogo';

@Component({
  imports: [FocoDialogo],
  template: `
    <button class="abrir" (click)="aberto.set(true)">Abrir</button>
    @if (aberto()) {
      <section focoDialogo>
        <button class="primeiro" (click)="interno.set(true)">Confirmar</button>
        <button class="ultimo" (click)="aberto.set(false)">Fechar</button>
        @if (interno()) {
          <section focoDialogo>
            <button class="interno" (click)="interno.set(false)">Voltar</button>
          </section>
        }
      </section>
    }
  `,
})
class ExemploDialogo {
  aberto = signal(false);
  interno = signal(false);
}

describe('FocoDialogo', () => {
  it('contém o Tab no diálogo superior e devolve o foco ao fechar', async () => {
    const fixture = TestBed.createComponent(ExemploDialogo);
    fixture.detectChanges();
    const buscar = (classe: string) => fixture.nativeElement.querySelector(classe) as HTMLButtonElement;
    const abrir = buscar('.abrir');
    abrir.focus();
    abrir.click();
    fixture.detectChanges();
    await Promise.resolve();
    const primeiro = buscar('.primeiro');
    const ultimo = buscar('.ultimo');
    expect(document.activeElement).toBe(primeiro);
    ultimo.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(primeiro);
    primeiro.click();
    fixture.detectChanges();
    await Promise.resolve();
    const interno = buscar('.interno');
    expect(document.activeElement).toBe(interno);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(interno);
    interno.click();
    fixture.detectChanges();
    await Promise.resolve();
    expect(document.activeElement).toBe(primeiro);
    ultimo.click();
    fixture.detectChanges();
    await Promise.resolve();
    expect(document.activeElement).toBe(abrir);
    fixture.destroy();
  });
});
