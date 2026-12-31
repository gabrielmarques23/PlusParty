import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EquipeService } from '../../../services/equipe.service';
import { EquipeAdicionar } from './equipe-adicionar';

describe('EquipeAdicionar', () => {
  let fixture: ComponentFixture<EquipeAdicionar>;
  let criarConviteDireto: ReturnType<typeof vi.fn>;

  function tela(): HTMLElement {
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function enviar(email: string): void {
    const campo = tela().querySelector<HTMLInputElement>('#email-membro')!;
    campo.value = email;
    campo.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  beforeEach(async () => {
    criarConviteDireto = vi.fn().mockResolvedValue(undefined);
    await TestBed.configureTestingModule({
      imports: [EquipeAdicionar],
      providers: [
        provideRouter([]),
        { provide: EquipeService, useValue: { criarConviteDireto } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(EquipeAdicionar);
    fixture.detectChanges();
  });

  it('oferece o fluxo de link existente', () => {
    expect(tela().querySelector('a.botao-contorno')?.getAttribute('href')).toBe(
      '/gerente/equipe/convite',
    );
  });

  it('valida o e-mail antes de enviar', () => {
    enviar('invalido');
    expect(criarConviteDireto).not.toHaveBeenCalled();
    expect(tela().querySelector('#erro-email')?.textContent).toContain('e-mail válido');
  });

  it('envia o convite e explica os próximos passos', async () => {
    enviar('  pessoa@exemplo.com  ');
    await fixture.whenStable();
    expect(criarConviteDireto).toHaveBeenCalledWith('pessoa@exemplo.com');
    expect(tela().querySelector('[role="status"]')?.textContent).toContain('aceitar');
    const outro = tela().querySelector<HTMLButtonElement>('button')!;
    outro.click();
    expect(tela().querySelector('#email-membro')).toBeTruthy();
  });

  it('mantém o e-mail e mostra a resposta do banco em caso de erro', async () => {
    criarConviteDireto.mockRejectedValueOnce({ code: 'P0001', message: 'Convite já enviado.' });
    enviar('pessoa@exemplo.com');
    await fixture.whenStable();
    expect(tela().querySelector('[role="alert"]')?.textContent).toContain('Convite já enviado.');
    expect(tela().querySelector<HTMLInputElement>('#email-membro')?.value).toBe('pessoa@exemplo.com');
  });
});
