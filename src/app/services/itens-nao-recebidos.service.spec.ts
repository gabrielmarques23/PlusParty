import { TestBed } from '@angular/core/testing';
import { ItensNaoRecebidosService } from './itens-nao-recebidos.service';
import { SupabaseService } from './supabase.service';

describe('ItensNaoRecebidosService · avisos da equipe', () => {
  let service: ItensNaoRecebidosService;
  let consulta: { select: ReturnType<typeof vi.fn>; eq: ReturnType<typeof vi.fn>; is: ReturnType<typeof vi.fn>; order: ReturnType<typeof vi.fn> };
  let from: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    consulta = { select: vi.fn(), eq: vi.fn(), is: vi.fn(), order: vi.fn().mockResolvedValue({ data: [], error: null }) };
    consulta.select.mockReturnValue(consulta);
    consulta.eq.mockReturnValue(consulta);
    consulta.is.mockReturnValue(consulta);
    from = vi.fn(() => consulta);
    TestBed.configureTestingModule({
      providers: [{ provide: SupabaseService, useValue: { client: { from } } }],
    });
    service = TestBed.inject(ItensNaoRecebidosService);
  });

  it('limita a consulta ao estabelecimento da equipe', async () => {
    await expect(service.pendentesDaEquipe('bar1')).resolves.toEqual([]);
    expect(from).toHaveBeenCalledWith('itens_nao_recebidos');
    expect(consulta.eq).toHaveBeenCalledWith('estabelecimento_id', 'bar1');
    expect(consulta.is).toHaveBeenCalledWith('ciente_em', null);
  });

  it('não consulta sem estabelecimento', async () => {
    await expect(service.pendentesDaEquipe('')).rejects.toThrow('Estabelecimento não informado.');
    expect(from).not.toHaveBeenCalled();
  });
});
