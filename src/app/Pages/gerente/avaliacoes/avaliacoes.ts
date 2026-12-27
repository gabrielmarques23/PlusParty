import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AvaliacaoGerente, AvaliacoesPeriodo } from '../../../models';
import {
  FiltroAvaliacoesGerente,
  GerenteBarService,
  TAMANHO_PAGINA_AVALIACOES,
} from '../../../services/gerente-bar.service';
import { haQuantoTempo } from '../../../tempo';
import { Icone } from '../componentes/icone';

const PERIODOS = [7, 15, 30] as const;

/**
 * Avaliações do bar para o gerente: média e distribuição no período, a lista
 * com filtro e, em cada uma, responder publicamente (aparece no perfil do bar)
 * ou denunciar. Não existe apagar avaliação.
 */
@Component({
  selector: 'app-avaliacoes-gerente',
  imports: [FormsModule, Icone],
  templateUrl: './avaliacoes.html',
  styleUrl: './avaliacoes.scss',
})
export class AvaliacoesGerente implements OnInit {
  private readonly gerente = inject(GerenteBarService);
  private consultaAtual = 0;

  protected readonly periodos = PERIODOS;
  protected readonly notas = [1, 2, 3, 4, 5];
  protected readonly dias = signal<number>(30);
  protected readonly filtro = signal<FiltroAvaliacoesGerente>('todas');
  protected readonly pagina = signal(0);
  protected readonly total = signal(0);
  protected readonly tamanhoPagina = TAMANHO_PAGINA_AVALIACOES;
  protected readonly carregando = signal(true);
  protected readonly erro = signal<string | null>(null);
  protected readonly numeros = signal<AvaliacoesPeriodo | null>(null);
  protected readonly lista = signal<AvaliacaoGerente[]>([]);

  /** Rascunho da resposta de cada avaliação, pelo id. */
  protected readonly rascunhos: Record<string, string> = {};
  protected readonly enviando = signal<string | null>(null);
  protected readonly erroDaAvaliacao = signal<{ id: string; texto: string } | null>(null);
  /** Avaliação com a confirmação de denúncia aberta. */
  protected readonly denunciando = signal<string | null>(null);
  protected motivo = '';

  protected readonly semResposta = computed(() => this.numeros()?.sem_resposta ?? 0);
  protected readonly paginas = computed(() => Math.max(1, Math.ceil(this.total() / this.tamanhoPagina)));

  /** Barras de 5 a 1 estrela, em % do total. */
  protected readonly distribuicao = computed(() => {
    const n = this.numeros();
    if (!n) return [];
    return (['5', '4', '3', '2', '1'] as const).map((estrela) => ({
      estrela,
      total: n.distribuicao[estrela],
      largura: n.total ? Math.round((n.distribuicao[estrela] / n.total) * 100) : 0,
    }));
  });

  protected readonly comparacao = computed(() => {
    const n = this.numeros();
    if (n?.media === null || n?.media === undefined || n.anterior.media === null) return null;
    const diferenca = Math.round((n.media - n.anterior.media) * 10) / 10;
    if (diferenca === 0) return `igual aos ${n.dias} dias antes`;
    const sinal = diferenca > 0 ? '▲' : '▼';
    return `${sinal} ${Math.abs(diferenca).toFixed(1).replace('.', ',')} vs ${n.dias} dias antes`;
  });

  async ngOnInit(): Promise<void> {
    await this.carregar();
  }

  protected async escolherPeriodo(dias: number): Promise<void> {
    this.dias.set(dias);
    this.pagina.set(0);
    await this.carregar();
  }

  protected async escolherFiltro(filtro: FiltroAvaliacoesGerente): Promise<void> {
    if (this.filtro() === filtro) return;
    this.filtro.set(filtro);
    this.pagina.set(0);
    await this.carregar();
  }

  protected async mudarPagina(pagina: number): Promise<void> {
    if (this.carregando() || pagina < 0 || pagina >= this.paginas()) return;
    this.pagina.set(pagina);
    await this.carregar();
  }

  protected async carregar(): Promise<void> {
    const consulta = ++this.consultaAtual;
    const dias = this.dias();
    this.carregando.set(true);
    this.erro.set(null);
    try {
      const [numeros, resultado] = await Promise.all([
        this.gerente.numerosDasAvaliacoes(dias),
        this.gerente.paginaAvaliacoes(dias, this.filtro(), this.pagina()),
      ]);
      if (consulta !== this.consultaAtual) return;
      const ultima = Math.max(0, Math.ceil(resultado.total / this.tamanhoPagina) - 1);
      if (this.pagina() > ultima) {
        this.pagina.set(ultima);
        await this.carregar();
        return;
      }
      this.numeros.set(numeros);
      this.lista.set(resultado.itens);
      this.total.set(resultado.total);
    } catch {
      if (consulta !== this.consultaAtual) return;
      this.erro.set('Não foi possível carregar as avaliações. Tente de novo.');
    } finally {
      if (consulta === this.consultaAtual) this.carregando.set(false);
    }
  }

  protected async responder(avaliacao: AvaliacaoGerente): Promise<void> {
    const texto = (this.rascunhos[avaliacao.id] ?? '').trim();
    if (!texto || this.enviando()) return;

    this.enviando.set(avaliacao.id);
    this.erroDaAvaliacao.set(null);
    try {
      await this.gerente.responder(avaliacao.id, texto);
      this.atualizar(avaliacao.id, { resposta: texto, respondida_em: new Date().toISOString() });
      this.numeros.update((n) => (n ? { ...n, sem_resposta: Math.max(0, n.sem_resposta - 1) } : n));
      delete this.rascunhos[avaliacao.id];
      await this.carregar();
    } catch {
      this.erroDaAvaliacao.set({ id: avaliacao.id, texto: 'Não foi possível publicar a resposta.' });
    } finally {
      this.enviando.set(null);
    }
  }

  protected abrirDenuncia(id: string): void {
    this.motivo = '';
    this.erroDaAvaliacao.set(null);
    this.denunciando.set(id);
  }

  protected async confirmarDenuncia(avaliacao: AvaliacaoGerente): Promise<void> {
    if (this.enviando()) return;
    this.enviando.set(avaliacao.id);
    try {
      await this.gerente.denunciar(avaliacao.id, this.motivo);
      this.atualizar(avaliacao.id, { denunciada_em: new Date().toISOString() });
      this.denunciando.set(null);
    } catch {
      this.erroDaAvaliacao.set({ id: avaliacao.id, texto: 'Não foi possível enviar a denúncia.' });
    } finally {
      this.enviando.set(null);
    }
  }

  protected quando(data: string): string {
    return haQuantoTempo(data);
  }

  protected media(valor: number | null | undefined): string {
    return valor === null || valor === undefined ? '—' : valor.toFixed(1).replace('.', ',');
  }

  private atualizar(id: string, mudanca: Partial<AvaliacaoGerente>): void {
    this.lista.update((lista) => lista.map((a) => (a.id === id ? { ...a, ...mudanca } : a)));
  }
}
