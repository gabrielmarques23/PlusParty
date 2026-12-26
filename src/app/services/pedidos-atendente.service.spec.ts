import { TestBed } from '@angular/core/testing';
import { ItemPendente, PedidoJaMudouError, PedidosAtendenteService } from './pedidos-atendente.service';
import { SupabaseService } from './supabase.service';

function linha(dados: Partial<ItemPendente> & Pick<ItemPendente, 'id' | 'pedido_id'>): ItemPendente {
  return {
    quantidade: 1,
    status: 'novo',
    item: { nome: 'Chope', setor: 'bar' },
    pedido: { criado_em: '2026-09-24T22:00:00Z', comanda: { mesa: '12', cliente: { nome: 'Carlos' } } },
    ...dados,
  };
}

describe('PedidosAtendenteService.agruparPorPedidoESetor', () => {
  let service: PedidosAtendenteService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: SupabaseService, useValue: {} }],
    });
    service = TestBed.inject(PedidosAtendenteService);
  });

  it('separa um mesmo pedido em um card por setor', () => {
    const grupos = service.agruparPorPedidoESetor([
      linha({ id: 'i1', pedido_id: 'p1', item: { nome: 'Chope', setor: 'bar' } }),
      linha({ id: 'i2', pedido_id: 'p1', item: { nome: 'Batata', setor: 'cozinha' } }),
    ]);

    expect(grupos.map((g) => g.setor)).toEqual(['bar', 'cozinha']);
    expect(grupos[0].itens_ids).toEqual(['i1']);
    expect(grupos[1].itens_ids).toEqual(['i2']);
  });

  it('junta os itens do mesmo pedido e setor num único card', () => {
    const grupos = service.agruparPorPedidoESetor([
      linha({ id: 'i1', pedido_id: 'p1', quantidade: 2, item: { nome: 'Chope', setor: 'bar' } }),
      linha({ id: 'i2', pedido_id: 'p1', item: { nome: 'Gin', setor: 'bar' } }),
    ]);

    expect(grupos).toHaveLength(1);
    expect(grupos[0].itens_ids).toEqual(['i1', 'i2']);
    expect(grupos[0].itens).toEqual([
      { nome: 'Chope', quantidade: 2 },
      { nome: 'Gin', quantidade: 1 },
    ]);
  });

  it('ordena do pedido mais antigo para o mais novo', () => {
    const grupos = service.agruparPorPedidoESetor([
      linha({ id: 'i1', pedido_id: 'novo', pedido: { criado_em: '2026-09-24T22:30:00Z', comanda: { mesa: '1', cliente: null } } }),
      linha({ id: 'i2', pedido_id: 'antigo', pedido: { criado_em: '2026-09-24T21:00:00Z', comanda: { mesa: '2', cliente: null } } }),
    ]);

    expect(grupos.map((g) => g.pedido_id)).toEqual(['antigo', 'novo']);
  });

  it('mantém o card como "novo" se algum item ainda não começou', () => {
    const grupos = service.agruparPorPedidoESetor([
      linha({ id: 'i1', pedido_id: 'p1', status: 'em_andamento' }),
      linha({ id: 'i2', pedido_id: 'p1', status: 'novo' }),
    ]);

    expect(grupos[0].status).toBe('novo');
    expect(grupos[0].itens_ids).toEqual(['i2']);
    expect(grupos[0].itens).toHaveLength(2);
  });

  it('usa "Cliente" quando o nome não vem do banco e mantém mesa nula para balcão', () => {
    const grupos = service.agruparPorPedidoESetor([
      linha({ id: 'i1', pedido_id: 'p1', pedido: { criado_em: '2026-09-24T22:00:00Z', comanda: { mesa: null, cliente: null } } }),
    ]);

    expect(grupos[0].cliente).toBe('Cliente');
    expect(grupos[0].mesa).toBeNull();
  });
});

describe('PedidosAtendenteService · consultas e atualização', () => {
  let service: PedidosAtendenteService;
  let consulta: {
    select: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    in: ReturnType<typeof vi.fn>;
    eq: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    consulta = {
      select: vi.fn(),
      update: vi.fn(),
      in: vi.fn(),
      eq: vi.fn(),
    };
    consulta.select.mockReturnValue(consulta);
    consulta.update.mockReturnValue(consulta);
    consulta.in.mockReturnValue(consulta);
    consulta.eq.mockReturnValue(consulta);
    TestBed.configureTestingModule({
      providers: [{ provide: SupabaseService, useValue: { client: { from: vi.fn(() => consulta) } } }],
    });
    service = TestBed.inject(PedidosAtendenteService);
  });

  it('filtra pedidos pelo estabelecimento da comanda', async () => {
    consulta.in.mockResolvedValue({ data: [], error: null });
    await expect(service.listarPendentes('bar-1')).resolves.toEqual([]);
    expect(consulta.eq).toHaveBeenCalledWith('pedido.comanda.estabelecimento_id', 'bar-1');
  });

  it('não consulta sem estabelecimento', async () => {
    await expect(service.listarPendentes('')).rejects.toThrow('Estabelecimento não informado.');
    expect(consulta.select).not.toHaveBeenCalled();
  });

  it('atualiza apenas no status esperado e confere os IDs retornados', async () => {
    consulta.select.mockResolvedValue({ data: [{ id: 'i1' }], error: null });
    await expect(service.atualizarStatus(['i1'], 'novo', 'em_andamento')).resolves.toBeUndefined();
    expect(consulta.update).toHaveBeenCalledWith({ status: 'em_andamento' });
    expect(consulta.eq).toHaveBeenCalledWith('status', 'novo');
    expect(consulta.in).toHaveBeenCalledWith('id', ['i1']);
    expect(consulta.select).toHaveBeenCalledWith('id');
  });

  it('informa conflito quando algum item não foi atualizado', async () => {
    consulta.select.mockResolvedValue({ data: [], error: null });
    await expect(service.atualizarStatus(['i1'], 'novo', 'em_andamento')).rejects.toBeInstanceOf(PedidoJaMudouError);
  });

  it('recusa IDs vazios ou repetidos antes de atualizar', async () => {
    await expect(service.atualizarStatus([], 'novo', 'em_andamento')).rejects.toBeInstanceOf(PedidoJaMudouError);
    await expect(service.atualizarStatus(['i1', 'i1'], 'novo', 'em_andamento')).rejects.toBeInstanceOf(PedidoJaMudouError);
    expect(consulta.update).not.toHaveBeenCalled();
  });

  it('propaga falhas do banco', async () => {
    const erro = new Error('Falha de rede');
    consulta.select.mockResolvedValue({ data: null, error: erro });
    await expect(service.atualizarStatus(['i1'], 'novo', 'em_andamento')).rejects.toBe(erro);
  });
});
