import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { EquipeService } from '../../services/equipe.service';
import { HomeService } from '../../services/home.service';
import { HomePage } from './home';

describe('HomePage — convites de equipe', () => {
  let fixture: ComponentFixture<HomePage>;
  let listarConvites: ReturnType<typeof vi.fn>;
  let usuario: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    listarConvites = vi.fn().mockResolvedValue([]);
    usuario = vi.fn().mockResolvedValue({ id: 'cliente-1' });
    await TestBed.configureTestingModule({
      imports: [HomePage],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { usuarioAtual: usuario, buscarNomeAtual: vi.fn().mockResolvedValue('Ana') },
        },
        {
          provide: HomeService,
          useValue: {
            buscarComandaAtiva: vi.fn().mockResolvedValue(null),
            listarEstabelecimentos: vi.fn().mockResolvedValue([]),
            contarComandasAbertasPorBar: vi.fn().mockResolvedValue(new Map()),
          },
        },
        { provide: EquipeService, useValue: { listarConvitesDiretos: listarConvites } },
      ],
    }).compileComponents();
  });

  async function abrir(): Promise<HTMLElement> {
    fixture = TestBed.createComponent(HomePage);
    fixture.detectChanges();
    await new Promise((resolver) => setTimeout(resolver));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('mostra acesso quando a conta recebe convites', async () => {
    listarConvites.mockResolvedValue([{ id: 'c1' }]);
    const tela = await abrir();
    expect(tela.querySelector('.card-convites')?.getAttribute('href')).toBe('/cliente/convites-equipe');
  });

  it('continua mostrando a home quando a consulta de convites falha', async () => {
    listarConvites.mockRejectedValue(new Error('sem rede'));
    const tela = await abrir();
    expect(tela.querySelector('.card-convites')).toBeNull();
    expect(tela.textContent).toContain('Ana');
  });

  it('não consulta convites para visitantes', async () => {
    usuario.mockResolvedValue(null);
    const tela = await abrir();
    expect(listarConvites).not.toHaveBeenCalled();
    expect(tela.querySelector('.card-convites')).toBeNull();
  });
});
