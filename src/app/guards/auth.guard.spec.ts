import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, provideRouter } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { SupabaseService } from '../services/supabase.service';
import { authGuard } from './auth.guard';

describe('Autorização de rota privada', () => {
  let getUser: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    getUser = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SupabaseService, useValue: { client: { auth: { getUser } } } },
      ],
    });
  });

  function verificar() {
    return TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, { url: '/cliente/conta' } as RouterStateSnapshot),
    );
  }

  it('permite sessão confirmada pelo servidor', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    expect(await verificar()).toBe(true);
  });

  it('redireciona sessão inválida ao login', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new Error('invalid') });
    const resultado = await verificar();
    expect(TestBed.inject(Router).serializeUrl(resultado as never)).toContain('/login');
  });

  it('nega acesso quando a validação falha', async () => {
    getUser.mockRejectedValue(new Error('offline'));
    expect(await TestBed.inject(AuthService).sessaoValida()).toBe(false);
    expect(await verificar()).not.toBe(true);
  });
});
