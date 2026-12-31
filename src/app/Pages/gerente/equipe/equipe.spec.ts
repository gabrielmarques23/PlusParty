import { registerLocaleData } from '@angular/common';
import localePt from '@angular/common/locales/pt';
import { LOCALE_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Funcionario, SolicitacaoPendente } from '../../../models';
import { AuthService } from '../../../services/auth.service';
import { DesempenhoService } from '../../../services/desempenho.service';
import { EquipeService } from '../../../services/equipe.service';
import { Equipe } from './equipe';

registerLocaleData(localePt);

const PEDIDO: SolicitacaoPendente = {
  id: 's1',
  nome: 'Gil Souza',
  email: 'gil@party.app',
  telefone: '15999990000',
  foto_url: null,
  criada_em: new Date(Date.now() - 5 * 60_000).toISOString(),
  peloConvite: true,
};

const ANA: Funcionario = {
  id: 'u2',
  nome: 'Ana Lima',
  email: 'ana@party.app',
  telefone: '15988880000',
  foto_url: 'https://fotos/ana.jpg',
};
const RAFA: Funcionario = { id: 'u3', nome: 'Rafael Menezes', email: 'rafa@party.app', telefone: null, foto_url: null };

describe('Equipe (gerente)', () => {
  let fixture: ComponentFixture<Equipe>;
  let service: {
    pendentes: ReturnType<typeof signal<SolicitacaoPendente[]>>;
    carregarPendentes: ReturnType<typeof vi.fn>;
    listarFuncionarios: ReturnType<typeof vi.fn>;
    responder: ReturnType<typeof vi.fn>;
  };
  let pedidosDeHoje: ReturnType<typeof vi.fn>;

  function tela(): HTMLElement {
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function botao(texto: string): HTMLButtonElement {
    return Array.from(tela().querySelectorAll('button')).find((b) =>
      b.textContent?.trim().startsWith(texto),
    )!;
  }

  async function abrir(): Promise<void> {
    fixture = TestBed.createComponent(Equipe);
    fixture.detectChanges();
    // A carga passa por várias promessas: espera a fila esvaziar.
    await new Promise((resolver) => setTimeout(resolver));
  }

  beforeEach(async () => {
    service = {
      pendentes: signal([PEDIDO]),
      carregarPendentes: vi.fn().mockResolvedValue(undefined),
      listarFuncionarios: vi.fn().mockResolvedValue([ANA, RAFA]),
      responder: vi.fn().mockResolvedValue(undefined),
    };
    pedidosDeHoje = vi.fn().mockResolvedValue(new Map([['u2', 42]]));

    await TestBed.configureTestingModule({
      imports: [Equipe],
      providers: [
        provideRouter([]),
        { provide: EquipeService, useValue: service },
        { provide: DesempenhoService, useValue: { pedidosDeHojePorAtendente: pedidosDeHoje } },
        {
          provide: AuthService,
          useValue: { buscarNomeEstabelecimentoAtual: () => Promise.resolve("Bar D'Zé") },
        },
        { provide: LOCALE_ID, useValue: 'pt-BR' },
      ],
    }).compileComponents();
  });

  it('abre as opções de inclusão de membro', async () => {
    await abrir();
    const convidar = tela().querySelector<HTMLAnchorElement>('.botao-convidar')!;

    expect(convidar.textContent).toContain('Adicionar membro');
    expect(convidar.getAttribute('href')).toBe('/gerente/equipe/adicionar');
  });

  it('prioriza solicitações pendentes antes do convite e mantém o vazio depois dele', async () => {
    await abrir();
    const raiz = tela();
    const convite = raiz.querySelector('.convidar')!;
    const solicitacoes = raiz.querySelector('.solicitacoes')!;

    expect(
      solicitacoes.compareDocumentPosition(convite) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    service.pendentes.set([]);
    fixture.detectChanges();
    const vazio = raiz.querySelector('.solicitacoes')!;
    expect(vazio.textContent).toContain('Nenhum pedido esperando resposta.');
    expect(convite.compareDocumentPosition(vazio) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('resume os totais da equipe e atualiza as solicitações recebidas', async () => {
    await abrir();
    const resumo = tela().querySelector('.resumo-equipe')!;

    expect(resumo.textContent).toContain('2');
    expect(resumo.textContent).toContain('1');

    service.pendentes.set([]);
    fixture.detectChanges();
    expect(tela().querySelector('.resumo-equipe')?.textContent).toContain('0');
  });

  it('navega do resumo para os títulos e limpa a busca ao mostrar atendentes', async () => {
    await abrir();
    const raiz = tela();
    const atendentes = raiz.querySelector<HTMLElement>('#titulo-atendentes')!;
    const pedidos = raiz.querySelector<HTMLElement>('#titulo-pedidos')!;
    atendentes.scrollIntoView = vi.fn();
    pedidos.scrollIntoView = vi.fn();
    const busca = raiz.querySelector<HTMLInputElement>('input[type="search"]')!;
    busca.value = 'Ana';
    busca.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const atalhos = raiz.querySelectorAll<HTMLButtonElement>('.resumo-equipe button');
    atalhos[0].click();
    expect(document.activeElement).toBe(atendentes);
    expect(atendentes.scrollIntoView).toHaveBeenCalled();
    expect(tela().querySelectorAll('.atendente')).toHaveLength(2);

    atalhos[1].click();
    expect(document.activeElement).toBe(pedidos);
    expect(pedidos.scrollIntoView).toHaveBeenCalled();
  });

  it('navega para pedidos vazios sem animação quando movimento reduzido está ativo', async () => {
    service.pendentes.set([]);
    await abrir();
    const pedidos = tela().querySelector<HTMLElement>('#titulo-pedidos')!;
    pedidos.scrollIntoView = vi.fn();
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    try {
      tela().querySelectorAll<HTMLButtonElement>('.resumo-equipe button')[1].click();
      expect(document.activeElement).toBe(pedidos);
      expect(pedidos.scrollIntoView).toHaveBeenCalledWith({ behavior: 'instant', block: 'start' });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('mostra quem usou o convite, há quanto tempo e o contato', async () => {
    await abrir();
    const pedido = tela().querySelector('.pedido')!.textContent ?? '';

    expect(pedido).toContain('Gil Souza');
    expect(pedido).toContain('gil@party.app');
    expect(pedido).toContain('15999990000');
    expect(pedido).toContain('Usou seu convite há 5 min');
  });

  it('aprovar responde o pedido e recarrega as listas', async () => {
    await abrir();

    botao('Aprovar').click();
    await fixture.whenStable();

    expect(service.responder).toHaveBeenCalledWith('s1', true);
    expect(service.listarFuncionarios).toHaveBeenCalledTimes(2);
  });

  it('recusar responde o pedido como não aprovado', async () => {
    await abrir();

    botao('Recusar').click();
    await fixture.whenStable();

    expect(service.responder).toHaveBeenCalledWith('s1', false);
  });

  it('lista os atendentes com os pedidos entregues hoje, cada um levando ao próprio perfil', async () => {
    await abrir();
    const atendentes = Array.from(tela().querySelectorAll<HTMLAnchorElement>('.atendente'));

    const linhas = atendentes.map((a) =>
      Array.from(a.querySelectorAll('.pessoa-texto > *')).map((e) => e.textContent?.trim()),
    );

    expect(linhas).toEqual([
      ['Ana Lima', '42 pedidos entregues hoje'],
      ['Rafael Menezes', 'Nenhum pedido entregue hoje'],
    ]);
    expect(atendentes[1].querySelector('app-avatar')?.textContent?.trim()).toBe('RM');
    expect(atendentes[0].getAttribute('href')).toBe('/gerente/equipe/u2');
    expect(atendentes[0].querySelector('img')?.getAttribute('src')).toBe('https://fotos/ana.jpg');
  });

  it('filtra a equipe por nome ou e-mail, ignorando caixa e acentos', async () => {
    service.listarFuncionarios.mockResolvedValue([{ ...ANA, nome: 'Ána Lima' }, RAFA]);
    await abrir();
    const busca = tela().querySelector<HTMLInputElement>('input[type="search"]')!;

    busca.value = '  ANA  ';
    busca.dispatchEvent(new Event('input'));
    expect(tela().querySelectorAll('.atendente')).toHaveLength(1);
    expect(tela().querySelector('.atendente')?.textContent).toContain('Ána Lima');

    busca.value = 'RAFA@PARTY.APP';
    busca.dispatchEvent(new Event('input'));
    expect(tela().querySelector('.atendente')?.textContent).toContain('Rafael Menezes');

    busca.value = 'inexistente';
    busca.dispatchEvent(new Event('input'));
    expect(tela().querySelectorAll('.atendente')).toHaveLength(0);
    expect(tela().querySelector('[role="status"]')?.textContent).toContain('Nenhum atendente encontrado');
    expect(tela().querySelector('#titulo-atendentes .contador')?.textContent?.trim()).toBe('2');

    tela().querySelector<HTMLButtonElement>('.limpar-busca')!.click();
    expect(tela().querySelectorAll('.atendente')).toHaveLength(2);
    expect(busca.value).toBe('');
    expect(document.activeElement).toBe(busca);
  });

  it('sem os números de desempenho, a lista continua aparecendo com o e-mail', async () => {
    pedidosDeHoje.mockRejectedValue(new Error('coluna não existe'));
    await abrir();

    expect(tela().textContent).toContain('ana@party.app');
    expect(tela().querySelector('.mensagem-erro')).toBeNull();
  });

  it('pedido novo que chega pelo tempo real aparece sem recarregar a tela', async () => {
    await abrir();

    service.pendentes.set([PEDIDO, { ...PEDIDO, id: 's2', nome: 'Bia Reis' }]);

    expect(tela().textContent).toContain('Bia Reis');
  });

  it('mostra a frase do banco quando ele recusa a ação', async () => {
    await abrir();
    service.responder.mockRejectedValueOnce({
      code: 'P0001',
      message: 'Solicitação não encontrada ou já respondida.',
    });

    botao('Aprovar').click();
    await fixture.whenStable();

    expect(tela().textContent).toContain('Solicitação não encontrada ou já respondida.');
  });

  it('se a primeira carga falhar, mostra só o aviso, sem listas vazias enganosas', async () => {
    service.listarFuncionarios.mockRejectedValueOnce(new Error('sem rede'));
    await abrir();

    expect(tela().textContent).toContain('Não foi possível carregar a equipe');
    expect(tela().querySelector('#titulo-atendentes')).toBeNull();
  });
});
