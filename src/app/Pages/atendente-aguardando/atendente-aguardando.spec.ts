import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MinhaSolicitacaoEquipe, StatusSolicitacaoEquipe } from '../../models';
import { AuthService } from '../../services/auth.service';
import { EquipeService } from '../../services/equipe.service';
import { SupabaseService } from '../../services/supabase.service';
import { AtendenteAguardandoPage } from './atendente-aguardando';

function pedido(status: StatusSolicitacaoEquipe): MinhaSolicitacaoEquipe {
  return { id: 's1', status, estabelecimento: { nome: 'Neon Club' } };
}

describe('AtendenteAguardandoPage', () => {
  let fixture: ComponentFixture<AtendenteAguardandoPage>;
  let router: Router;
  let buscarMinhaSolicitacao: ReturnType<typeof vi.fn>;
  let desistir: ReturnType<typeof vi.fn>;
  let esquecerPerfil: ReturnType<typeof vi.fn>;
  let escutarMudancas: ReturnType<typeof vi.fn>;
  let avisarMudanca: () => void;
  let avisarConexao: (estado: 'conectado' | 'conectando' | 'desconectado') => void;
  let parar: ReturnType<typeof vi.fn>;

  function tela(): HTMLElement {
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function botao(texto: string): HTMLButtonElement {
    return Array.from(tela().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(texto),
    )!;
  }

  async function abrir(solicitacao: MinhaSolicitacaoEquipe | null): Promise<void> {
    buscarMinhaSolicitacao = vi.fn().mockResolvedValue(solicitacao);
    desistir = vi.fn().mockResolvedValue(undefined);
    esquecerPerfil = vi.fn();
    parar = vi.fn();
    escutarMudancas = vi.fn((_tabelas: unknown, aoMudar: () => void, conexao: typeof avisarConexao) => {
      avisarMudanca = aoMudar;
      avisarConexao = conexao;
      return parar;
    });

    await TestBed.configureTestingModule({
      imports: [AtendenteAguardandoPage],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { usuarioAtual: () => Promise.resolve({ id: 'u1' }), esquecerPerfil, sair: vi.fn().mockResolvedValue(undefined) },
        },
        { provide: EquipeService, useValue: { buscarMinhaSolicitacao, desistir } },
        { provide: SupabaseService, useValue: { escutarMudancas } },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    fixture = TestBed.createComponent(AtendenteAguardandoPage);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('enquanto o gerente não responde, mostra a espera e o nome do bar', async () => {
    await abrir(pedido('pendente'));

    expect(tela().textContent).toContain('Aguardando liberação');
    expect(tela().textContent).toContain('Neon Club');
  });

  it('escuta só as mudanças do pedido de quem está logado', async () => {
    await abrir(pedido('pendente'));

    expect(escutarMudancas.mock.calls[0][0]).toEqual([
      { tabela: 'solicitacoes_equipe', filtro: 'usuario_id=eq.u1' },
    ]);
  });

  it('muda sozinha quando o gerente aprova', async () => {
    await abrir(pedido('pendente'));
    buscarMinhaSolicitacao.mockResolvedValue(pedido('aprovada'));

    avisarMudanca();
    await fixture.whenStable();

    expect(tela().textContent).toContain('Acesso liberado!');
  });

  it('aprovado: descarta o perfil guardado antes de entrar na área do atendente', async () => {
    await abrir(pedido('aprovada'));

    botao('Entrar na área do atendente').click();
    await fixture.whenStable();

    expect(esquecerPerfil).toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/atendente/pedidos', { replaceUrl: true });
  });

  it('cancelar o pedido apaga a solicitação e volta para a home', async () => {
    await abrir(pedido('pendente'));

    botao('Cancelar pedido').click();
    await fixture.whenStable();

    expect(desistir).toHaveBeenCalledWith('s1');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/cliente/home', { replaceUrl: true });
  });

  it('recusado: orienta a pedir um novo convite e deixa seguir como cliente', async () => {
    await abrir(pedido('recusada'));
    expect(tela().textContent).toContain('Pedido não aprovado');
    expect(tela().textContent).toContain('novo link de convite');

    botao('Continuar como cliente').click();
    await fixture.whenStable();

    expect(desistir).toHaveBeenCalledWith('s1');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/cliente/home', { replaceUrl: true });
  });

  it('se cancelar falhar, avisa e continua na tela', async () => {
    await abrir(pedido('pendente'));
    desistir.mockRejectedValueOnce(new Error('sem rede'));

    botao('Cancelar pedido').click();
    await fixture.whenStable();

    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(tela().textContent).toContain('Não foi possível cancelar agora');
  });

  it('mostra aprovação se ela ocorreu antes de cancelar', async () => {
    await abrir(pedido('pendente'));
    desistir.mockRejectedValueOnce(new Error('status mudou'));
    buscarMinhaSolicitacao.mockResolvedValueOnce(pedido('aprovada'));
    botao('Cancelar pedido').click();
    await fixture.whenStable();
    expect(tela().textContent).toContain('Acesso liberado!');
  });

  it('retoma o acompanhamento quando a navegação falha', async () => {
    await abrir(pedido('pendente'));
    vi.mocked(router.navigateByUrl).mockResolvedValueOnce(false);
    botao('Usar o app como cliente').click();
    await fixture.whenStable();
    expect(tela().textContent).toContain('Não foi possível concluir a saída');
    buscarMinhaSolicitacao.mockResolvedValueOnce(pedido('aprovada'));
    avisarMudanca();
    await fixture.whenStable();
    expect(tela().textContent).toContain('Acesso liberado!');
  });

  it('permite tentar entrar novamente após rejeição da navegação', async () => {
    await abrir(pedido('aprovada'));
    vi.mocked(router.navigateByUrl).mockRejectedValueOnce(new Error('navegação'));
    botao('Entrar na área do atendente').click();
    await fixture.whenStable();
    expect(tela().textContent).toContain('Não foi possível concluir a saída');
    botao('Entrar na área do atendente').click();
    await fixture.whenStable();
    expect(router.navigateByUrl).toHaveBeenCalledTimes(2);
  });

  it('recupera o estado após falha de autenticação ao sair', async () => {
    await abrir(pedido('pendente'));
    vi.mocked(TestBed.inject(AuthService).sair).mockRejectedValueOnce(new Error('rede'));
    botao('Sair da conta').click();
    await fixture.whenStable();
    expect(tela().textContent).toContain('Não foi possível concluir a saída');
    buscarMinhaSolicitacao.mockResolvedValueOnce(pedido('aprovada'));
    avisarMudanca();
    await fixture.whenStable();
    expect(tela().textContent).toContain('Acesso liberado!');
  });

  it('não repete o cancelamento se já excluiu e a navegação falhou', async () => {
    await abrir(pedido('pendente'));
    vi.mocked(router.navigateByUrl).mockResolvedValueOnce(false);
    botao('Cancelar pedido').click();
    await fixture.whenStable();
    expect(desistir).toHaveBeenCalledTimes(1);
    expect(tela().textContent).toContain('Não foi possível concluir a saída');
    expect(tela().textContent).not.toContain('Cancelar pedido');
  });

  it('recarrega ao reconectar e remove a inscrição ao destruir', async () => {
    await abrir(pedido('pendente'));
    buscarMinhaSolicitacao.mockResolvedValueOnce(pedido('aprovada'));
    avisarConexao('desconectado');
    avisarConexao('conectado');
    await fixture.whenStable();
    expect(tela().textContent).toContain('Acesso liberado!');
    fixture.destroy();
    expect(parar).toHaveBeenCalled();
  });

  it('ignora leitura antiga que termina depois da reconexão', async () => {
    await abrir(pedido('pendente'));
    let concluir!: (p: MinhaSolicitacaoEquipe) => void;
    buscarMinhaSolicitacao.mockReturnValueOnce(new Promise((resolve) => { concluir = resolve; }));
    avisarMudanca();
    buscarMinhaSolicitacao.mockResolvedValueOnce(pedido('aprovada'));
    avisarConexao('conectado');
    await fixture.whenStable();
    concluir(pedido('pendente'));
    await Promise.resolve();
    expect(tela().textContent).toContain('Acesso liberado!');
  });

  it('sem pedido nenhum, segue para a home: entrar na equipe só por convite', async () => {
    await abrir(null);

    expect(router.navigateByUrl).toHaveBeenCalledWith('/cliente/home', { replaceUrl: true });
  });
});
