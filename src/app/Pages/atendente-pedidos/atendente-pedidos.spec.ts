import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { PedidoSetor } from '../../models';
import { AuthService } from '../../services/auth.service';
import { SupabaseService } from '../../services/supabase.service';
import { ComandasAtendenteService } from '../../services/comandas-atendente.service';
import { PedidoJaMudouError, PedidosAtendenteService } from '../../services/pedidos-atendente.service';
import { AtendentePedidos } from './atendente-pedidos';

function pedido(dados: Partial<PedidoSetor> & Pick<PedidoSetor, 'id'>): PedidoSetor {
  return {
    pedido_id: dados.id,
    setor: 'bar',
    status: 'novo',
    mesa: '12',
    cliente: 'Carlos',
    criado_em: '2026-09-24T22:00:00Z',
    itens_ids: [`${dados.id}-item`],
    itens: [{ nome: 'Chope', quantidade: 1 }],
    ...dados,
  };
}

describe('AtendentePedidos', () => {
  let fixture: ComponentFixture<AtendentePedidos>;
  let service: {
    listarPendentes: ReturnType<typeof vi.fn>;
    atualizarStatus: ReturnType<typeof vi.fn>;
  };

  async function estabilizar(): Promise<void> {
    // A consulta de perfil precede a consulta de pedidos.
    for (let i = 0; i < 4; i++) await Promise.resolve();
    await fixture.whenStable();
  }

  function textoDaTela(): string {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  /** No celular o botão cobre o cartão inteiro: tocar no cartão é tocar nele. */
  function clicarNoCard(texto: string): void {
    const cards = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.card-pedido'),
    );
    cards.find((card) => card.textContent?.includes(texto))!.querySelector<HTMLButtonElement>('.card-acao')!.click();
    fixture.detectChanges();
  }

  function seloDoCard(texto: string): string | null {
    fixture.detectChanges();
    const cards = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.card-pedido'));
    return cards.find((card) => card.textContent?.includes(texto))?.querySelector('.badge')?.textContent?.trim() ?? null;
  }

  /** Termina o tempo de desfazer: a mudança vai para o banco. */
  async function passarTempoDeDesfazer(): Promise<void> {
    await fixture.componentInstance['gravarPendente']();
    await estabilizar();
  }

  function avisoDesfazer(): HTMLElement | null {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('.aviso-desfazer');
  }

  let supabase: { escutarMudancas: ReturnType<typeof vi.fn> };
  let avisarMudanca: () => void;
  let comandasService: { pendencias: WritableSignal<number>; atualizarPendencias: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    localStorage.clear();
    supabase = {
      // A navegação também escuta (a tabela de comandas, para o contador);
      // aqui interessa o aviso que a própria tela de pedidos pediu.
      escutarMudancas: vi.fn((tabelas: { tabela: string }[], aoMudar: () => void) => {
        if (tabelas.some(({ tabela }) => tabela === 'pedido_itens')) avisarMudanca = aoMudar;
        return () => {};
      }),
    };
    comandasService = {
      pendencias: signal(0),
      atualizarPendencias: vi.fn().mockResolvedValue(undefined),
    };
    service = {
      listarPendentes: vi.fn().mockResolvedValue([
        pedido({ id: 'p1', setor: 'bar', status: 'novo', mesa: '12' }),
        pedido({ id: 'p2', setor: 'bar', status: 'em_andamento', mesa: null, cliente: 'Mariana' }),
        pedido({ id: 'p3', setor: 'cozinha', mesa: '4', cliente: 'Roberto' }),
      ]),
      atualizarStatus: vi.fn().mockResolvedValue(undefined),
    };

    await TestBed.configureTestingModule({
      imports: [AtendentePedidos],
      providers: [
        provideRouter([]),
        { provide: PedidosAtendenteService, useValue: service },
        { provide: ComandasAtendenteService, useValue: comandasService },
        {
          provide: AuthService,
          useValue: {
            sair: vi.fn(),
            perfilAtual: vi.fn().mockResolvedValue({ estabelecimento: { id: 'bar1', nome: 'Bar' } }),
          },
        },
        { provide: SupabaseService, useValue: supabase },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AtendentePedidos);
    fixture.detectChanges();
    await estabilizar();
    fixture.detectChanges();
  });

  it('mostra só os pedidos do bar na aba inicial, com balcão quando não há mesa', () => {
    const texto = textoDaTela();
    expect(texto).toContain('Mesa 12');
    expect(texto).toContain('Balcão');
    expect(texto).not.toContain('Roberto');
  });

  it('troca para os pedidos da cozinha', () => {
    (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.tab-btn')[1].click();
    const texto = textoDaTela();
    expect(texto).toContain('Roberto');
    expect(texto).not.toContain('Carlos');
  });

  it('conta grupos pendentes por setor e distingue referências com prefixos iguais', () => {
    const primeiro = pedido({ id: 'a-bar', pedido_id: '12345678-aaaa-4000-8000-000000000001' });
    const outroSetor = pedido({ id: 'a-cozinha', pedido_id: primeiro.pedido_id, setor: 'cozinha' });
    const segundo = pedido({ id: 'b-bar', pedido_id: '12345678-bbbb-4000-8000-000000000002' });
    fixture.componentInstance['pedidos'].set([primeiro, outroSetor, segundo]);
    expect(fixture.componentInstance['quantidadePorSetor']()).toEqual({ bar: 2, cozinha: 1 });
    const referencia = (p: PedidoSetor) => fixture.componentInstance['identificadorPedido'](p);
    expect(referencia(primeiro)).toBe('#12345678AA');
    expect(referencia(outroSetor)).toBe(referencia(primeiro));
    expect(referencia(segundo)).toBe('#12345678BB');
  });

  it('usa oito caracteres quando não há colisão', () => {
    const item = pedido({ id: 'a', pedido_id: 'abcdef12-3456-4000-8000-000000000001' });
    fixture.componentInstance['pedidos'].set([item]);
    expect(fixture.componentInstance['identificadorPedido'](item)).toBe('#ABCDEF12');
  });

  it('distingue as ações acessíveis de pedidos da mesma pessoa e mesa', () => {
    fixture.componentInstance['pedidos'].set([
      pedido({ id: 'a', pedido_id: 'abcdef12-3456-4000-8000-000000000001' }),
      pedido({ id: 'b', pedido_id: '12345678-3456-4000-8000-000000000002' }),
    ]);
    fixture.detectChanges();
    const acoes = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.card-acao'));
    expect(acoes.map((acao) => acao.getAttribute('aria-label'))).toEqual([
      'Começar a preparar: Mesa 12, Carlos, pedido #ABCDEF12',
      'Começar a preparar: Mesa 12, Carlos, pedido #12345678',
    ]);
  });

  it('o toque avança na hora, sem janela de confirmação, e só grava depois do tempo de desfazer', async () => {
    clicarNoCard('Mesa 12');

    expect(seloDoCard('Mesa 12')).toBe('Em andamento');
    expect(avisoDesfazer()?.textContent).toContain('Mesa 12: em preparo');
    expect(service.atualizarStatus).not.toHaveBeenCalled();

    await passarTempoDeDesfazer();

    expect(service.atualizarStatus).toHaveBeenCalledWith(['p1-item'], 'novo', 'em_andamento');
    expect(avisoDesfazer()).toBeNull();
  });

  it('pedido em andamento sai da lista ao marcar como pronto', async () => {
    clicarNoCard('Mariana');
    expect(textoDaTela()).not.toContain('Mariana');

    await passarTempoDeDesfazer();

    expect(service.atualizarStatus).toHaveBeenCalledWith(['p2-item'], 'em_andamento', 'pronto');
  });

  it('"Desfazer" devolve o pedido e não muda nada no banco', async () => {
    clicarNoCard('Mariana');
    avisoDesfazer()!.querySelector('button')!.click();

    expect(textoDaTela()).toContain('Mariana');
    expect(seloDoCard('Mariana')).toBe('Em andamento');

    await passarTempoDeDesfazer();
    expect(service.atualizarStatus).not.toHaveBeenCalled();
  });

  it('um segundo toque grava o primeiro na hora', async () => {
    clicarNoCard('Mesa 12');
    clicarNoCard('Mariana');
    await estabilizar();

    expect(service.atualizarStatus).toHaveBeenCalledWith(['p1-item'], 'novo', 'em_andamento');
    expect(service.atualizarStatus).not.toHaveBeenCalledWith(['p2-item'], 'em_andamento', 'pronto');
  });

  it('mantém o pedido e mostra erro quando a atualização falha', async () => {
    service.atualizarStatus.mockRejectedValueOnce(new Error('RLS'));
    clicarNoCard('Mariana');

    await passarTempoDeDesfazer();

    const texto = textoDaTela();
    expect(texto).toContain('Mariana');
    expect(texto).toContain('Não foi possível atualizar o pedido');
  });

  it('recarrega a lista e avisa quando outro atendente já alterou o pedido', async () => {
    service.atualizarStatus.mockRejectedValueOnce(new PedidoJaMudouError());
    service.listarPendentes.mockResolvedValueOnce([]);
    clicarNoCard('Mariana');
    await passarTempoDeDesfazer();

    expect(textoDaTela()).toContain('já foi atualizado por outra pessoa');
    expect(textoDaTela()).not.toContain('Mariana');
    expect(service.listarPendentes).toHaveBeenCalledWith('bar1');
  });

  it('ignora uma resposta antiga que chega depois da recarga mais recente', async () => {
    let concluirAntiga!: (pedidos: PedidoSetor[]) => void;
    service.listarPendentes.mockReturnValueOnce(
      new Promise<PedidoSetor[]>((resolve) => { concluirAntiga = resolve; }),
    );
    const antiga = fixture.componentInstance['atualizarLista'](true);
    await Promise.resolve();
    service.listarPendentes.mockResolvedValueOnce([pedido({ id: 'recente', cliente: 'Recente' })]);
    await fixture.componentInstance['atualizarLista'](true);
    concluirAntiga([pedido({ id: 'antigo', cliente: 'Antigo' })]);
    await antiga;

    expect(textoDaTela()).toContain('Recente');
    expect(textoDaTela()).not.toContain('Antigo');
  });

  it('a lista que chega do banco no tempo de desfazer não desfaz o toque', async () => {
    clicarNoCard('Mariana');

    avisarMudanca();
    await estabilizar();

    expect(textoDaTela()).not.toContain('Mariana');
  });

  it('desfazer não ressuscita um pedido removido por outro atendente', async () => {
    clicarNoCard('Mariana');
    service.listarPendentes.mockResolvedValueOnce([]);
    avisarMudanca();
    await estabilizar();
    fixture.componentInstance['desfazer']();
    expect(textoDaTela()).not.toContain('Mariana');
    expect(service.atualizarStatus).not.toHaveBeenCalled();
  });

  it('aguarda a gravação pendente antes de sair', async () => {
    let concluir!: () => void;
    service.atualizarStatus.mockReturnValueOnce(new Promise<void>((resolve) => { concluir = resolve; }));
    clicarNoCard('Mariana');
    const saida = fixture.componentInstance['prepararSaida']();
    expect(service.atualizarStatus).toHaveBeenCalledWith(['p2-item'], 'em_andamento', 'pronto');
    concluir();
    await expect(saida).resolves.toBeUndefined();
  });

  it('impede a saída quando uma gravação falha', async () => {
    service.atualizarStatus.mockRejectedValueOnce(new Error('rede'));
    clicarNoCard('Mariana');
    await expect(fixture.componentInstance['prepararSaida']()).rejects.toThrow();
    expect(textoDaTela()).toContain('Confira a lista antes de sair');
  });

  it('reativa ações se a autenticação falhar ao sair', async () => {
    vi.spyOn(TestBed.inject(AuthService), 'sair').mockRejectedValueOnce(new Error('rede'));
    await fixture.componentInstance['sair']();
    expect(textoDaTela()).toContain('Não foi possível concluir a saída');
    clicarNoCard('Mesa 12');
    expect(avisoDesfazer()).not.toBeNull();
    fixture.componentInstance['desfazer']();
  });

  it('reativa ações se a navegação não concluir', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValueOnce(false);
    await fixture.componentInstance['sair']();
    expect(textoDaTela()).toContain('Não foi possível concluir a saída');
    clicarNoCard('Mesa 12');
    expect(avisoDesfazer()).not.toBeNull();
    fixture.componentInstance['desfazer']();
  });

  it('pedido novo que chega toca o aviso; a primeira carga e o som desligado, não', async () => {
    const avisar = vi.spyOn(fixture.componentInstance as unknown as { avisarPedidoNovo(): void }, 'avisarPedidoNovo');
    expect(avisar).not.toHaveBeenCalled();

    service.listarPendentes.mockResolvedValueOnce([
      pedido({ id: 'p1' }),
      pedido({ id: 'p9', cliente: 'Josias' }),
    ]);
    avisarMudanca();
    await estabilizar();
    expect(avisar).toHaveBeenCalledTimes(1);

    fixture.componentInstance['alternarSom']();
    service.listarPendentes.mockResolvedValueOnce([pedido({ id: 'p10', cliente: 'Ana' })]);
    avisarMudanca();
    await estabilizar();
    expect(avisar).toHaveBeenCalledTimes(1);
  });

  it('não repete o som de um pedido já visto depois de recargas', async () => {
    const avisar = vi.spyOn(fixture.componentInstance as unknown as { avisarPedidoNovo(): void }, 'avisarPedidoNovo');
    service.listarPendentes.mockResolvedValueOnce([]);
    avisarMudanca();
    await estabilizar();
    service.listarPendentes.mockResolvedValueOnce([pedido({ id: 'p1' })]);
    avisarMudanca();
    await estabilizar();
    expect(avisar).not.toHaveBeenCalled();
  });

  it('sincroniza a preferência de som alterada em outra aba', () => {
    localStorage.setItem('atendente.som', 'desligado');
    window.dispatchEvent(new StorageEvent('storage', { key: 'atendente.som' }));
    expect(fixture.componentInstance['som']()).toBe(false);
    localStorage.setItem('atendente.som', 'ligado');
    window.dispatchEvent(new StorageEvent('storage', { key: 'atendente.som' }));
    expect(fixture.componentInstance['som']()).toBe(true);
  });

  it('libera o áudio também ao usar o teclado', () => {
    const liberar = vi.spyOn(fixture.componentInstance as unknown as { liberarSom(): void }, 'liberarSom');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(liberar).toHaveBeenCalled();
  });

  it('mostra erro quando não consegue carregar os pedidos', async () => {
    service.listarPendentes.mockRejectedValueOnce(new Error('rede'));
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('app-botao-atualizar button')!.click();
    await estabilizar();

    expect(textoDaTela()).toContain('Não foi possível carregar os pedidos');
  });

  it('mostra o contador de comandas pendentes na navegação, só quando há pendências', () => {
    const contador = () => {
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelector('app-nav-atendente .contador');
    };

    expect(comandasService.atualizarPendencias).toHaveBeenCalledWith('bar1');
    expect(contador()).toBeNull();

    comandasService.pendencias.set(3);
    expect(contador()!.textContent).toContain('3');
  });

  it('mostra pedido novo sozinho quando o banco avisa uma mudança', async () => {
    service.listarPendentes.mockResolvedValueOnce([
      pedido({ id: 'p9', setor: 'bar', cliente: 'Josias' }),
    ]);

    avisarMudanca();
    await estabilizar();

    expect(supabase.escutarMudancas).toHaveBeenCalledWith([{ tabela: 'pedido_itens' }], expect.any(Function), expect.any(Function));
    expect(textoDaTela()).toContain('Josias');
  });

  describe('no desktop', () => {
    let desktop: ReturnType<typeof vi.fn>;

    beforeEach(async () => {
      desktop = vi.fn(() => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }));
      vi.stubGlobal('matchMedia', desktop);
      // Recria a tela já com a largura de desktop.
      fixture.destroy();
      fixture = TestBed.createComponent(AtendentePedidos);
      fixture.detectChanges();
      await estabilizar();
      fixture.detectChanges();
    });

    afterEach(() => vi.unstubAllGlobals());

    it('separa os pedidos em Novos e Em preparo', () => {
      const colunas = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.coluna')).map((coluna) => ({
        titulo: coluna.querySelector('.coluna-titulo')?.textContent?.replace(/\s+/g, ' ').trim(),
        cartoes: Array.from(coluna.querySelectorAll('.mesa')).map((m) => m.textContent),
      }));

      expect(colunas).toEqual([
        { titulo: 'Novos 1', cartoes: ['Mesa 12'] },
        { titulo: 'Em preparo 1', cartoes: ['Balcão'] },
      ]);
    });

    it('o botão do cartão avança e oferece desfazer, como no celular', () => {
      clicarNoCard('Mesa 12');

      expect(avisoDesfazer()?.textContent).toContain('Desfazer');
    });

    it('marca em laranja o pedido esperando há 15 minutos ou mais', () => {
      const espera = (fixture.nativeElement as HTMLElement).querySelector('.espera');

      // Os pedidos do teste são de 2026-09-24: esperam há muito tempo.
      expect(espera?.classList).toContain('atrasado');
      expect(espera?.textContent).toMatch(/^há \d+ (min|h|dias?)/);
    });
  });
});
