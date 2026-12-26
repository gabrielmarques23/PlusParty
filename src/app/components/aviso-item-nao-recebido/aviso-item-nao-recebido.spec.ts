import { TestBed } from '@angular/core/testing';
import { ItemNaoRecebido } from '../../models';
import { AuthService } from '../../services/auth.service';
import { ItensNaoRecebidosService } from '../../services/itens-nao-recebidos.service';
import { SupabaseService } from '../../services/supabase.service';
import { AvisoItemNaoRecebido } from './aviso-item-nao-recebido';

describe('AvisoItemNaoRecebido', () => {
  async function assentar(): Promise<void> {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  }

  const perfilLocal = { provide: AuthService, useValue: {
    perfilAtual: vi.fn().mockResolvedValue({ estabelecimento: { id: 'bar1' } }),
  } };

  it('consulta somente o estabelecimento do perfil e não consulta sem vínculo', async () => {
    const perfilAtual = vi.fn()
      .mockResolvedValueOnce({ estabelecimento: { id: 'bar1' } })
      .mockResolvedValueOnce(null);
    const pendentesDaEquipe = vi.fn().mockResolvedValue([]);
    await TestBed.configureTestingModule({
      imports: [AvisoItemNaoRecebido],
      providers: [
        { provide: AuthService, useValue: { perfilAtual } },
        { provide: ItensNaoRecebidosService, useValue: { pendentesDaEquipe } },
        { provide: SupabaseService, useValue: { escutarMudancas: () => () => {} } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(AvisoItemNaoRecebido);
    fixture.detectChanges();
    await assentar();
    expect(pendentesDaEquipe).toHaveBeenCalledExactlyOnceWith('bar1');
    await fixture.componentInstance['carregar']();
    fixture.detectChanges();
    expect(pendentesDaEquipe).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.textContent).toContain('Não foi possível consultar');
  });
  it('recupera novos avisos quando uma confirmação coincide com uma consulta', async () => {
    const item = { id: 'i1', nome: 'Item', quantidade: 1, preco_unitario: 10 } as ItemNaoRecebido;
    const novo = { ...item, id: 'i2' };
    let concluirLeitura!: (itens: ItemNaoRecebido[]) => void;
    let confirmar!: () => void;
    const pendentesDaEquipe = vi.fn()
      .mockResolvedValueOnce([item])
      .mockReturnValueOnce(new Promise((resolve) => { concluirLeitura = resolve; }))
      .mockResolvedValueOnce([novo]);
    const marcarCiente = vi.fn().mockReturnValue(new Promise<void>((resolve) => { confirmar = resolve; }));
    await TestBed.configureTestingModule({
      imports: [AvisoItemNaoRecebido],
      providers: [
        perfilLocal,
        { provide: ItensNaoRecebidosService, useValue: { pendentesDaEquipe, marcarCiente } },
        { provide: SupabaseService, useValue: { escutarMudancas: () => () => {} } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(AvisoItemNaoRecebido);
    fixture.detectChanges();
    await assentar();
    const confirmacao = fixture.componentInstance['ciente'](item);
    const leitura = fixture.componentInstance['carregar']();
    confirmar();
    await confirmacao;
    concluirLeitura([item]);
    await leitura;
    expect(fixture.componentInstance['itens']()).toEqual([novo]);
  });

  it('recupera avisos após reconectar e ignora respostas anteriores', async () => {
    let conexao!: (estado: 'conectado' | 'conectando' | 'desconectado') => void;
    let concluir!: (itens: ItemNaoRecebido[]) => void;
    const novo = { id: 'novo', nome: 'Item novo', quantidade: 1, preco_unitario: 10 } as ItemNaoRecebido;
    const pendentesDaEquipe = vi.fn()
      .mockReturnValueOnce(new Promise((resolve) => { concluir = resolve; }))
      .mockResolvedValueOnce([novo]);
    const parar = vi.fn();
    await TestBed.configureTestingModule({
      imports: [AvisoItemNaoRecebido],
      providers: [
        perfilLocal,
        { provide: ItensNaoRecebidosService, useValue: { pendentesDaEquipe } },
        { provide: SupabaseService, useValue: {
          escutarMudancas: (_t: unknown, _m: unknown, callback: typeof conexao) => { conexao = callback; return parar; },
        } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(AvisoItemNaoRecebido);
    fixture.detectChanges();
    await assentar();
    conexao('desconectado');
    conexao('conectado');
    await assentar();
    concluir([]);
    await Promise.resolve();
    expect(fixture.componentInstance['itens']()).toEqual([novo]);
    fixture.destroy();
    expect(parar).toHaveBeenCalled();
  });

  it('avisa quando a consulta falha e permite tentar novamente', async () => {
    const pendentesDaEquipe = vi.fn().mockRejectedValueOnce(new Error('rede')).mockResolvedValue([]);
    await TestBed.configureTestingModule({
      imports: [AvisoItemNaoRecebido],
      providers: [
        perfilLocal,
        { provide: ItensNaoRecebidosService, useValue: { pendentesDaEquipe } },
        { provide: SupabaseService, useValue: { escutarMudancas: () => () => {} } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(AvisoItemNaoRecebido);
    fixture.detectChanges();
    await assentar();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Não foi possível consultar');
    fixture.nativeElement.querySelector('button').click();
    await assentar();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
  });

  it('mantém o aviso e informa a falha ao confirmar', async () => {
    const item = { id: 'i1', nome: 'Item', quantidade: 1, preco_unitario: 10 } as ItemNaoRecebido;
    const marcarCiente = vi.fn().mockRejectedValue(new Error('rede'));
    await TestBed.configureTestingModule({
      imports: [AvisoItemNaoRecebido],
      providers: [
        perfilLocal,
        { provide: ItensNaoRecebidosService, useValue: {
          pendentesDaEquipe: vi.fn().mockResolvedValue([item]), marcarCiente,
        } },
        { provide: SupabaseService, useValue: { escutarMudancas: () => () => {} } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(AvisoItemNaoRecebido);
    fixture.detectChanges();
    await assentar();
    await fixture.componentInstance['ciente'](item);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Não foi possível confirmar');
    expect(fixture.nativeElement.querySelector('button')?.textContent).toContain('Ciente');
  });
});
