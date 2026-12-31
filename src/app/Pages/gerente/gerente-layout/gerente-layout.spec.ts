import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { EquipeService } from '../../../services/equipe.service';
import { SupabaseService } from '../../../services/supabase.service';
import { GerenteLayout } from './gerente-layout';

describe('Navegação do gerente', () => {
  let fixture: ComponentFixture<GerenteLayout>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GerenteLayout],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { perfilAtual: async () => null } },
        { provide: EquipeService, useValue: { pendentes: signal([]), carregarPendentes: async () => [] } },
        { provide: SupabaseService, useValue: { escutarMudancas: () => () => undefined } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(GerenteLayout);
    fixture.detectChanges();
  });

  function botaoMais(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('.botao-mais') as HTMLButtonElement;
  }

  it('mostra o título de adição antes de interpretar a rota como perfil', () => {
    const router = TestBed.inject(Router);
    (router.events as Subject<unknown>).next(new NavigationEnd(1, '/gerente/equipe/adicionar', '/gerente/equipe/adicionar'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('header h1')?.textContent.trim()).toBe('Adicionar membro');
    expect(fixture.nativeElement.querySelector('header a[aria-label="Voltar"]')?.getAttribute('href')).toBe('/gerente/equipe');
  });

  it('abre as áreas complementares e fecha ao tocar fora', () => {
    botaoMais().click();
    fixture.detectChanges();
    expect(botaoMais().getAttribute('aria-expanded')).toBe('true');
    expect(fixture.nativeElement.querySelector('#mais-gerente')).not.toBeNull();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    fixture.detectChanges();
    expect(botaoMais().getAttribute('aria-expanded')).toBe('false');
    expect(fixture.nativeElement.querySelector('#mais-gerente')).toBeNull();
  });

  it('fecha com Escape e devolve o foco ao botão Mais', () => {
    botaoMais().click();
    fixture.detectChanges();
    const painel = fixture.nativeElement.querySelector('#mais-gerente') as HTMLElement;
    painel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(botaoMais().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(botaoMais());
  });
});
