import { TestBed } from '@angular/core/testing';
import { SupabaseService } from './supabase.service';

describe('SupabaseService · conexão Realtime', () => {
  let service: SupabaseService;
  let canais: {
    on: ReturnType<typeof vi.fn>;
    subscribe: ReturnType<typeof vi.fn>;
    estado?: (status: string) => void;
  }[];

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(SupabaseService);
    canais = [];
    vi.spyOn(service.client, 'channel').mockImplementation(() => {
      const canal: (typeof canais)[number] = {
        on: vi.fn(),
        subscribe: vi.fn((estado: (status: string) => void) => { canal.estado = estado; }),
      };
      canais.push(canal);
      return canal as unknown as ReturnType<typeof service.client.channel>;
    });
    vi.spyOn(service.client, 'removeChannel').mockResolvedValue('ok');
  });

  afterEach(() => vi.restoreAllMocks());

  it('só confirma reconexão após nova inscrição e ignora callbacks antigos', () => {
    const estados: string[] = [];
    const parar = service.escutarMudancas([{ tabela: 'comandas' }], vi.fn(), (e) => estados.push(e));
    canais[0].estado?.('SUBSCRIBED');
    window.dispatchEvent(new Event('offline'));
    window.dispatchEvent(new Event('online'));
    expect(estados).toEqual(['conectando', 'conectado', 'desconectado', 'conectando']);
    expect(canais).toHaveLength(2);
    canais[0].estado?.('SUBSCRIBED');
    expect(estados.at(-1)).toBe('conectando');
    canais[1].estado?.('SUBSCRIBED');
    expect(estados.at(-1)).toBe('conectado');
    parar();
    canais[1].estado?.('CHANNEL_ERROR');
    window.dispatchEvent(new Event('online'));
    expect(estados.at(-1)).toBe('conectado');
    expect(canais).toHaveLength(2);
    expect(service.client.removeChannel).toHaveBeenCalledTimes(2);
  });

  it('informa falhas do canal e reconexão posterior', () => {
    const estados: string[] = [];
    const parar = service.escutarMudancas([{ tabela: 'pedido_itens' }], vi.fn(), (e) => estados.push(e));
    canais[0].estado?.('SUBSCRIBED');
    canais[0].estado?.('CHANNEL_ERROR');
    canais[0].estado?.('SUBSCRIBED');
    expect(estados).toEqual(['conectando', 'conectado', 'desconectado', 'conectado']);
    parar();
  });
});
