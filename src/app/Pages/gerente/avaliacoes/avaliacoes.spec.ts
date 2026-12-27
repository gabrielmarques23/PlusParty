import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AvaliacaoGerente } from '../../../models';
import { GerenteBarService } from '../../../services/gerente-bar.service';
import { alertasDeNotaBaixa } from '../../../services/movimento.service';
import { AvaliacoesGerente } from './avaliacoes';

function avaliacao(parcial: Partial<AvaliacaoGerente>): AvaliacaoGerente {
  return {
    id: 'a1',
    autor: 'Rafael',
    nota: 2,
    comentario: 'Demorou para liberar.',
    criada_em: new Date().toISOString(),
    resposta: null,
    respondida_em: null,
    denunciada_em: null,
    ...parcial,
  };
}

describe('Avaliações (gerente)', () => {
  let fixture: ComponentFixture<AvaliacoesGerente>;
  let servico: Record<string, ReturnType<typeof vi.fn>>;

  function tela(): HTMLElement {
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function botao(rotulo: string): HTMLButtonElement {
    return Array.from(tela().querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.trim().startsWith(rotulo),
    )!;
  }

  beforeEach(async () => {
    const lista = [
      avaliacao({}),
      avaliacao({ id: 'a2', autor: 'Mariana', nota: 5, comentario: 'Ótimo!', resposta: 'Valeu!' }),
    ];
    servico = {
      numerosDasAvaliacoes: vi.fn().mockResolvedValue({
        dias: 30,
        total: 2,
        media: 3.5,
        sem_resposta: 1,
        distribuicao: { 1: 0, 2: 1, 3: 0, 4: 0, 5: 1 },
        anterior: { total: 3, media: 3 },
      }),
      paginaAvaliacoes: vi.fn(async (_dias: number, filtro: string, pagina: number) => {
        const filtrada = lista.filter((a) =>
          filtro === 'sem_resposta' ? !a.resposta : filtro === 'baixas' ? a.nota <= 2 : true,
        );
        return { itens: filtrada.slice(pagina * 30, (pagina + 1) * 30), total: filtrada.length };
      }),
      responder: vi.fn(async (id: string, texto: string) => {
        const encontrada = lista.find((a) => a.id === id);
        if (encontrada) encontrada.resposta = texto;
      }),
      denunciar: vi.fn().mockResolvedValue(undefined),
    };
    await TestBed.configureTestingModule({
      imports: [AvaliacoesGerente],
      providers: [{ provide: GerenteBarService, useValue: servico }],
    }).compileComponents();

    fixture = TestBed.createComponent(AvaliacoesGerente);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('mostra a média, a comparação e a distribuição', () => {
    const texto = tela().textContent ?? '';
    expect(tela().querySelector('.media')?.textContent).toBe('3,5');
    expect(texto).toContain('▲ 0,5 vs 30 dias antes');
    expect(tela().querySelectorAll('.distribuicao li')).toHaveLength(5);
  });

  it('o filtro "Sem resposta" consulta o banco e mostra só as que faltam responder', async () => {
    botao('Sem resposta').click();
    await fixture.whenStable();
    expect(servico['paginaAvaliacoes']).toHaveBeenLastCalledWith(30, 'sem_resposta', 0);
    const autores = Array.from(tela().querySelectorAll('.avaliacao strong')).map((s) => s.textContent);
    expect(autores).toEqual(['Rafael']);
  });

  it('responder publica e a resposta aparece no lugar do campo', async () => {
    const campo = tela().querySelector<HTMLTextAreaElement>('.campo-resposta textarea')!;
    campo.value = 'Obrigado pelo retorno!';
    campo.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    botao('Publicar resposta').click();
    await fixture.whenStable();

    expect(servico['responder']).toHaveBeenCalledWith('a1', 'Obrigado pelo retorno!');
    expect(tela().textContent).toContain('Sua resposta: Obrigado pelo retorno!');
  });

  it('denunciar pede o motivo antes de enviar', async () => {
    botao('Denunciar').click();
    expect(servico['denunciar']).not.toHaveBeenCalled();

    botao('Enviar denúncia').click();
    await fixture.whenStable();

    expect(servico['denunciar']).toHaveBeenCalledWith('a1', '');
    expect(tela().textContent).toContain('Denunciada');
  });

  it('mantém o período mais recente quando a consulta anterior termina depois', async () => {
    let resolver!: (resultado: { itens: AvaliacaoGerente[]; total: number }) => void;
    servico['paginaAvaliacoes'].mockReturnValueOnce(new Promise((resolve) => (resolver = resolve)));
    botao('7 dias').click();
    botao('15 dias').click();
    await fixture.whenStable();
    resolver({ itens: [avaliacao({ autor: 'Consulta antiga' })], total: 1 });
    await fixture.whenStable();
    expect(tela().textContent).not.toContain('Consulta antiga');
    expect(tela().textContent).toContain('Rafael');
  });

  it('pagina resultados e volta à primeira página ao trocar o filtro', async () => {
    servico['paginaAvaliacoes'].mockResolvedValue({ itens: [avaliacao({})], total: 61 });
    botao('7 dias').click();
    await fixture.whenStable();
    expect(tela().textContent).toContain('Página 1 de 3');
    botao('Próxima').click();
    await fixture.whenStable();
    expect(servico['paginaAvaliacoes']).toHaveBeenLastCalledWith(7, 'todas', 1);
    expect(tela().textContent).toContain('Página 2 de 3');
    botao('Notas 1 e 2').click();
    await fixture.whenStable();
    expect(servico['paginaAvaliacoes']).toHaveBeenLastCalledWith(7, 'baixas', 0);
  });
});

describe('alertasDeNotaBaixa (Movimento)', () => {
  it('vira um alerta com o primeiro nome e o começo do comentário', () => {
    const [alerta] = alertasDeNotaBaixa([
      { id: 'a1', nota: 1, comentario: 'Cerveja quente.', autor: { nome: 'Rafael Menezes' } },
    ]);
    expect(alerta).toEqual({
      id: 'nota-a1',
      tipo: 'nota_baixa',
      titulo: 'Avaliação de 1 estrela',
      detalhe: 'Rafael: "Cerveja quente."',
      comanda: null,
    });
  });
});
