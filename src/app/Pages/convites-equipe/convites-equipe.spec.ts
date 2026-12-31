import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { EquipeService } from '../../services/equipe.service';
import { ConvitesEquipePage } from './convites-equipe';

const CONVITE = {
  id: 'convite-1',
  estabelecimento_nome: 'Bar Central',
  expira_em: '2030-12-30T12:00:00Z',
};

describe('ConvitesEquipePage', () => {
  let fixture: ComponentFixture<ConvitesEquipePage>;
  let equipe: {
    listarConvitesDiretos: ReturnType<typeof vi.fn>;
    responderConviteDireto: ReturnType<typeof vi.fn>;
  };
  let navegar: ReturnType<typeof vi.spyOn>;

  function tela(): HTMLElement {
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function botao(texto: string): HTMLButtonElement {
    return Array.from(tela().querySelectorAll('button')).find((b) => b.textContent?.trim() === texto)!;
  }

  async function abrir(): Promise<void> {
    fixture = TestBed.createComponent(ConvitesEquipePage);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    equipe = {
      listarConvitesDiretos: vi.fn().mockResolvedValue([CONVITE]),
      responderConviteDireto: vi.fn().mockResolvedValue(undefined),
    };
    await TestBed.configureTestingModule({
      imports: [ConvitesEquipePage],
      providers: [provideRouter([]), { provide: EquipeService, useValue: equipe }],
    }).compileComponents();
    navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  it('solicita telefone antes de aceitar e retorna ao início após o aceite', async () => {
    await abrir();
    expect(tela().textContent).toContain('Bar Central');
    botao('Aceitar').click();
    botao('Confirmar aceite').click();
    expect(equipe.responderConviteDireto).not.toHaveBeenCalled();
    expect(tela().textContent).toContain('Informe um telefone válido');

    const telefone = tela().querySelector<HTMLInputElement>('#telefone-convite')!;
    telefone.value = '(15) 99999-0000';
    telefone.dispatchEvent(new Event('input'));
    botao('Confirmar aceite').click();
    await fixture.whenStable();

    expect(equipe.responderConviteDireto).toHaveBeenCalledWith('convite-1', true, '(15) 99999-0000');
    expect(navegar).toHaveBeenCalledWith(['/cliente/home'], { queryParams: { conviteEquipe: 'aceito' } });
  });

  it('confirma a recusa antes de enviá-la', async () => {
    await abrir();
    botao('Recusar').click();
    expect(equipe.responderConviteDireto).not.toHaveBeenCalled();
    botao('Confirmar recusa').click();
    await fixture.whenStable();
    expect(equipe.responderConviteDireto).toHaveBeenCalledWith('convite-1', false, undefined);
  });

  it('mostra erro e permite tentar carregar novamente', async () => {
    equipe.listarConvitesDiretos.mockRejectedValueOnce(new Error('sem rede'));
    await abrir();
    expect(tela().querySelector('[role="alert"]')?.textContent).toContain('Não foi possível carregar');
    botao('Tentar novamente').click();
    await fixture.whenStable();
    expect(tela().textContent).toContain('Bar Central');
  });
});
