import { registerLocaleData } from '@angular/common';
import localePt from '@angular/common/locales/pt';
import { LOCALE_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { FuncionarioDetalhe } from '../../../models';
import { Desempenho, DesempenhoService } from '../../../services/desempenho.service';
import { EquipeService } from '../../../services/equipe.service';
import { EquipePerfil } from './equipe-perfil';

registerLocaleData(localePt);

const ANA: FuncionarioDetalhe = {
  id: 'u2',
  nome: 'Ana Lima',
  email: 'ana@party.app',
  telefone: '15988880000',
  foto_url: 'https://fotos/ana.jpg',
  naEquipeDesde: '2026-09-02T21:00:00Z',
  peloConvite: true,
};

const DESEMPENHO: Desempenho = {
  hoje: {
    pedidos: 42,
    itens: 81,
    comandasLiberadas: 14,
    pagamentosConfirmados: 12,
    barras: [
      { rotulo: '21h', valor: 9 },
      { rotulo: '22h', valor: 11 },
      { rotulo: '23h', valor: 8 },
    ],
  },
  semana: {
    pedidos: 264,
    itens: 512,
    comandasLiberadas: 96,
    pagamentosConfirmados: 88,
    barras: [
      { rotulo: 'Sex', valor: 46 },
      { rotulo: 'Sáb', valor: 51 },
      { rotulo: 'Hoje', valor: 42 },
    ],
    noitesTrabalhadas: 7,
    mediaPorNoite: 38,
  },
};

describe('EquipePerfil (gerente)', () => {
  let fixture: ComponentFixture<EquipePerfil>;
  let router: Router;
  let buscarFuncionario: ReturnType<typeof vi.fn>;
  let buscarDesempenho: ReturnType<typeof vi.fn>;
  let remover: ReturnType<typeof vi.fn>;
  let permissaoConvites: ReturnType<typeof vi.fn>;
  let definirPermissaoConvites: ReturnType<typeof vi.fn>;

  function tela(): HTMLElement {
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function texto(): string {
    return (tela().textContent ?? '').replace(/\s+/g, ' ');
  }

  function botao(rotulo: string): HTMLButtonElement {
    return Array.from(tela().querySelectorAll('button')).find((b) =>
      b.textContent?.trim().startsWith(rotulo),
    )!;
  }

  async function abrir(): Promise<void> {
    fixture = TestBed.createComponent(EquipePerfil);
    fixture.componentRef.setInput('id', 'u2');
    fixture.detectChanges();
    // A carga passa por várias promessas: espera a fila esvaziar.
    await new Promise((resolver) => setTimeout(resolver));
  }

  beforeEach(async () => {
    buscarFuncionario = vi.fn().mockResolvedValue(ANA);
    buscarDesempenho = vi.fn().mockResolvedValue(DESEMPENHO);
    remover = vi.fn().mockResolvedValue(undefined);
    permissaoConvites = vi.fn().mockResolvedValue(false);
    definirPermissaoConvites = vi.fn().mockResolvedValue(undefined);

    await TestBed.configureTestingModule({
      imports: [EquipePerfil],
      providers: [
        provideRouter([]),
        { provide: EquipeService, useValue: { buscarFuncionario, remover, permissaoConvites, definirPermissaoConvites } },
        { provide: DesempenhoService, useValue: { buscar: buscarDesempenho } },
        { provide: LOCALE_ID, useValue: 'pt-BR' },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  it('mostra a foto, o nome, desde quando está na equipe e os dados do cadastro', async () => {
    await abrir();

    expect(tela().querySelector('.destaque img')?.getAttribute('src')).toBe('https://fotos/ana.jpg');
    expect(texto()).toContain('Ana Lima');
    expect(texto()).toContain('Na equipe desde 02/09/2026');
    expect(texto()).toContain('ana@party.app');
    expect(texto()).toContain('15988880000');
    expect(texto()).toContain('02/09/2026, pelo seu convite');
  });

  it('abre na noite de hoje, com as barras por hora e o pico', async () => {
    await abrir();

    expect(texto()).toContain('pedidos entregues hoje');
    expect(tela().querySelector('.quadros dd')?.textContent).toBe('42');
    expect(tela().querySelectorAll('app-grafico-barras li')).toHaveLength(3);
    expect(texto()).toContain('O pico foi às 22h, com 11 pedidos entregues.');
    expect(texto()).toContain('Trabalhando hoje');
  });

  it('troca para as últimas 7 noites', async () => {
    await abrir();

    botao('7 noites').click();

    expect(tela().querySelector('.quadros dd')?.textContent).toBe('264');
    expect(texto()).toContain('A melhor noite foi sáb, com 51 pedidos.');
    expect(texto()).toContain('Pedidos entregues por noite');
  });

  it('sem os números de desempenho, o perfil continua aparecendo', async () => {
    buscarDesempenho.mockRejectedValue(new Error('coluna não existe'));
    await abrir();

    expect(texto()).toContain('Ana Lima');
    expect(texto()).toContain('Os números de desempenho ainda não estão disponíveis.');
  });

  it('remover pede confirmação e depois volta para a Equipe', async () => {
    await abrir();

    botao('Remover da equipe').click();
    expect(texto()).toContain('Remover Ana Lima da equipe?');
    expect(remover).not.toHaveBeenCalled();

    const confirmar = Array.from(tela().querySelectorAll<HTMLButtonElement>('.modal button')).find(
      (b) => b.textContent?.includes('Remover'),
    )!;
    confirmar.click();
    await fixture.whenStable();

    expect(remover).toHaveBeenCalledWith('u2');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/gerente/equipe', { replaceUrl: true });
  });

  it('atendente que não é mais da equipe mostra o aviso e o caminho de volta', async () => {
    buscarFuncionario.mockResolvedValue(null);
    await abrir();

    expect(texto()).toContain('Este atendente não faz mais parte da equipe.');
  });

  it('concede permissão somente após confirmação e mostra o novo estado', async () => {
    await abrir();
    expect(permissaoConvites).toHaveBeenCalledWith('u2');
    expect(texto()).toContain('Convites desativados');
    botao('Conceder permissão').click();
    expect(definirPermissaoConvites).not.toHaveBeenCalled();
    tela().querySelector<HTMLButtonElement>('.confirmar-permissao')!.click();
    await fixture.whenStable();
    expect(definirPermissaoConvites).toHaveBeenCalledWith('u2', true);
    expect(texto()).toContain('Convites permitidos');
    expect(tela().querySelector('[role="status"]')?.textContent).toContain('concedida');
  });

  it('revoga a permissão e explica o prazo dos convites existentes', async () => {
    permissaoConvites.mockResolvedValue(true);
    await abrir();
    botao('Revogar permissão').click();
    expect(texto()).toContain('Os convites já enviados continuarão válidos');
    tela().querySelector<HTMLButtonElement>('.confirmar-permissao')!.click();
    await fixture.whenStable();
    expect(definirPermissaoConvites).toHaveBeenCalledWith('u2', false);
    expect(texto()).toContain('Convites desativados');
  });

  it('mantém o perfil acessível se a consulta de permissão falhar e permite tentar de novo', async () => {
    permissaoConvites.mockRejectedValueOnce(new Error('migração pendente'));
    await abrir();
    expect(texto()).toContain('Ana Lima');
    expect(tela().querySelector('[role="alert"]')?.textContent).toContain('consultar a permissão');
    botao('Tentar novamente').click();
    await fixture.whenStable();
    expect(texto()).toContain('Convites desativados');
  });

  it('mantém o estado anterior quando a alteração de permissão falha', async () => {
    definirPermissaoConvites.mockRejectedValueOnce({ code: 'P0001', message: 'Sem permissão.' });
    await abrir();
    botao('Conceder permissão').click();
    tela().querySelector<HTMLButtonElement>('.confirmar-permissao')!.click();
    await fixture.whenStable();
    expect(texto()).toContain('Convites desativados');
    expect(tela().querySelector('[role="alert"]')?.textContent).toContain('Sem permissão.');
  });

  it('troca o perfil sem exibir a permissão de uma resposta antiga', async () => {
    let concluir!: (funcionario: FuncionarioDetalhe) => void;
    const antiga = new Promise<FuncionarioDetalhe>((resolve) => (concluir = resolve));
    buscarFuncionario.mockImplementation((id: string) =>
      id === 'u2' ? antiga : Promise.resolve({ ...ANA, id, nome: 'Bia Lima' }),
    );
    await abrir();
    fixture.componentRef.setInput('id', 'u3');
    fixture.detectChanges();
    await new Promise((resolver) => setTimeout(resolver));
    expect(texto()).toContain('Bia Lima');
    concluir(ANA);
    await new Promise((resolver) => setTimeout(resolver));
    expect(texto()).toContain('Bia Lima');
    expect(permissaoConvites).toHaveBeenCalledWith('u3');
    expect(permissaoConvites).not.toHaveBeenCalledWith('u2');
  });
});
