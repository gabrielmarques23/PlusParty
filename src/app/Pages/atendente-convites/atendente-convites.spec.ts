import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { ComandasAtendenteService } from '../../services/comandas-atendente.service';
import { EquipeService } from '../../services/equipe.service';
import { SupabaseService } from '../../services/supabase.service';
import { AtendenteConvites } from './atendente-convites';

describe('AtendenteConvites', () => {
  let fixture: ComponentFixture<AtendenteConvites>;
  let equipe: {
    minhaPermissaoConvites: ReturnType<typeof vi.fn>;
    criarConvite: ReturnType<typeof vi.fn>;
    criarConviteDireto: ReturnType<typeof vi.fn>;
  };

  function tela(): HTMLElement {
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  async function abrir(): Promise<void> {
    fixture = TestBed.createComponent(AtendenteConvites);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    equipe = {
      minhaPermissaoConvites: vi.fn().mockResolvedValue(true),
      criarConvite: vi.fn().mockResolvedValue({
        id: 'c1', codigo: 'ABCD-1234-5678',
        criado_em: new Date().toISOString(),
        expira_em: new Date(Date.now() + 60_000).toISOString(),
      }),
      criarConviteDireto: vi.fn().mockResolvedValue(undefined),
    };
    await TestBed.configureTestingModule({
      imports: [AtendenteConvites],
      providers: [
        provideRouter([]),
        { provide: EquipeService, useValue: equipe },
        { provide: AuthService, useValue: { perfilAtual: () => Promise.resolve(null) } },
        { provide: ComandasAtendenteService, useValue: { pendencias: signal(0), atualizarPendencias: vi.fn() } },
        { provide: SupabaseService, useValue: { escutarMudancas: () => () => {} } },
      ],
    }).compileComponents();
  });

  it('não oferece ações sem permissão', async () => {
    equipe.minhaPermissaoConvites.mockResolvedValue(false);
    await abrir();
    expect(tela().textContent).toContain('Você não tem permissão');
    expect(tela().querySelector('.cartao')).toBeNull();
  });

  it('permite tentar novamente se a consulta de permissão falhar', async () => {
    equipe.minhaPermissaoConvites.mockRejectedValue(new Error('rede'));
    await abrir();
    expect(tela().querySelector('[role="alert"]')?.textContent).toContain('verificar sua permissão');
    expect(tela().textContent).toContain('Tentar novamente');
  });

  it('gera link e oferece cópia e compartilhamento', async () => {
    await abrir();
    tela().querySelector<HTMLButtonElement>('.primario')!.click();
    await fixture.whenStable();
    expect(equipe.criarConvite).toHaveBeenCalledOnce();
    expect(tela().querySelector<HTMLInputElement>('#link-convite')?.value)
      .toBe(location.origin + '/convite/ABCD-1234-5678');
    expect(tela().querySelector('a[href^="https://wa.me/"]')).not.toBeNull();
  });

  it('valida e envia convite por e-mail', async () => {
    await abrir();
    const form = tela().querySelector('form')!;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(tela().querySelector('#erro-email')).not.toBeNull();
    expect(equipe.criarConviteDireto).not.toHaveBeenCalled();

    const email = tela().querySelector<HTMLInputElement>('#email-convite')!;
    email.value = 'pessoa@exemplo.com';
    email.dispatchEvent(new Event('input'));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    expect(equipe.criarConviteDireto).toHaveBeenCalledWith('pessoa@exemplo.com');
    expect(tela().querySelector('.sucesso')?.textContent).toContain('gerente aprovar');
  });
});
