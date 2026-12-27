import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth.service';
import { GerenteBarService, TAMANHO_PAGINA_AVALIACOES } from './gerente-bar.service';
import { SupabaseService } from './supabase.service';

describe('GerenteBarService — mutações do estabelecimento', () => {
  let service: GerenteBarService;
  let eq: ReturnType<typeof vi.fn>;
  let select: ReturnType<typeof vi.fn>;
  let client: { from: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    select = vi.fn().mockResolvedValue({ data: [], error: null });
    eq = vi.fn();
    const consulta = { eq, select };
    eq.mockReturnValue(consulta);
    const tabela = { delete: () => consulta, update: () => consulta };
    client = { from: vi.fn().mockReturnValue(tabela) };
    TestBed.configureTestingModule({
      providers: [
        { provide: SupabaseService, useValue: { client } },
        { provide: AuthService, useValue: { perfilAtual: async () => ({ estabelecimento: { id: 'bar-a' } }) } },
      ],
    });
    service = TestBed.inject(GerenteBarService);
  });

  it('não confirma exclusão sem linhas afetadas e delimita o bar', async () => {
    await expect(service.apagarItem('item')).rejects.toThrow('Item não encontrado');
    expect(eq).toHaveBeenCalledWith('id', 'item');
    expect(eq).toHaveBeenCalledWith('estabelecimento_id', 'bar-a');
  });

  it('preserva o retorno de item com histórico que não pode ser apagado', async () => {
    select.mockResolvedValue({ data: null, error: { code: '23503' } });
    await expect(service.apagarItem('item')).resolves.toBe(false);
  });

  it('não confirma cancelamento de evento sem linhas afetadas', async () => {
    await expect(service.cancelarEvento('evento')).rejects.toThrow('Evento não encontrado');
    expect(eq).toHaveBeenCalledWith('estabelecimento_id', 'bar-a');
  });

  it('confirma mutação quando o banco retorna o registro', async () => {
    select.mockResolvedValue({ data: [{ id: 'evento' }], error: null });
    await expect(service.cancelarEvento('evento')).resolves.toBeUndefined();
  });
});

describe('GerenteBarService — páginas de avaliações', () => {
  it('filtra e conta no banco, com ordenação estável e intervalo por página', async () => {
    const consulta = {
      select: vi.fn(), eq: vi.fn(), gte: vi.fn(), is: vi.fn(), lte: vi.fn(),
      order: vi.fn(), range: vi.fn(),
    };
    for (const metodo of Object.values(consulta)) metodo.mockReturnValue(consulta);
    consulta.range.mockResolvedValue({
      data: [{ id: 'a1', nota: 2, autor: { nome: 'Ana Lima' } }], count: 42, error: null,
    });
    TestBed.configureTestingModule({ providers: [
      { provide: SupabaseService, useValue: { client: { from: () => consulta } } },
      { provide: AuthService, useValue: { perfilAtual: async () => ({ estabelecimento: { id: 'bar-a' } }) } },
    ] });
    const service = TestBed.inject(GerenteBarService);
    const pagina = await service.paginaAvaliacoes(30, 'sem_resposta', 1);
    expect(consulta.select).toHaveBeenCalledWith(expect.any(String), { count: 'exact' });
    expect(consulta.eq).toHaveBeenCalledWith('estabelecimento_id', 'bar-a');
    expect(consulta.is).toHaveBeenCalledWith('resposta', null);
    expect(consulta.range).toHaveBeenCalledWith(TAMANHO_PAGINA_AVALIACOES, 2 * TAMANHO_PAGINA_AVALIACOES - 1);
    expect(pagina).toMatchObject({ itens: [{ id: 'a1', autor: 'Ana' }], total: 42 });
    await service.paginaAvaliacoes(7, 'baixas', 0);
    expect(consulta.lte).toHaveBeenCalledWith('nota', 2);
  });
});
