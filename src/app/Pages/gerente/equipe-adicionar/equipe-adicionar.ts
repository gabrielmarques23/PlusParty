import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { mensagemDoBanco } from '../../../erros-banco';
import { EquipeService } from '../../../services/equipe.service';
import { Icone } from '../componentes/icone';

@Component({
  selector: 'app-equipe-adicionar',
  imports: [RouterLink, Icone],
  templateUrl: './equipe-adicionar.html',
  styleUrl: './equipe-adicionar.scss',
})
export class EquipeAdicionar {
  private readonly equipe = inject(EquipeService);

  protected readonly enviando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly erroEmail = signal('');
  protected readonly erro = signal('');

  protected async enviar(evento: Event, campo: HTMLInputElement): Promise<void> {
    evento.preventDefault();
    if (this.enviando()) return;

    this.erro.set('');
    this.erroEmail.set('');
    const email = campo.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.erroEmail.set('Informe um e-mail válido.');
      campo.focus();
      return;
    }

    this.enviando.set(true);
    try {
      await this.equipe.criarConviteDireto(email);
      this.enviado.set(true);
      campo.value = '';
    } catch (erro) {
      this.erro.set(mensagemDoBanco(erro) ?? 'Não foi possível enviar o convite. Tente novamente.');
    } finally {
      this.enviando.set(false);
    }
  }

  protected adicionarOutro(): void {
    this.enviado.set(false);
    this.erro.set('');
    this.erroEmail.set('');
  }
}
