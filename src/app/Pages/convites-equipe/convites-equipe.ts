import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Carregando } from '../../components/carregando/carregando';
import { mensagemDoBanco } from '../../erros-banco';
import { ConviteDiretoEquipe, EquipeService } from '../../services/equipe.service';

@Component({
  selector: 'app-convites-equipe',
  imports: [Carregando, DatePipe, ReactiveFormsModule, RouterLink],
  templateUrl: './convites-equipe.html',
  styleUrl: './convites-equipe.scss',
})
export class ConvitesEquipePage implements OnInit {
  private equipe = inject(EquipeService);
  private router = inject(Router);

  protected readonly convites = signal<ConviteDiretoEquipe[]>([]);
  protected readonly carregando = signal(true);
  protected readonly enviando = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly aviso = signal<string | null>(null);
  protected readonly escolha = signal<{ id: string; aceitar: boolean } | null>(null);
  protected readonly telefone = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/^(?=(?:\D*\d){8,15}\D*$)[\d\s()+-]{8,20}$/)],
  });

  async ngOnInit(): Promise<void> {
    await this.carregar();
  }

  protected async carregar(): Promise<void> {
    this.carregando.set(true);
    this.erro.set(null);
    try {
      this.convites.set(await this.equipe.listarConvitesDiretos());
    } catch {
      this.erro.set('Não foi possível carregar seus convites. Tente novamente.');
    } finally {
      this.carregando.set(false);
    }
  }

  protected escolher(id: string, aceitar: boolean): void {
    if (this.enviando()) return;
    this.erro.set(null);
    this.telefone.reset();
    this.escolha.set({ id, aceitar });
  }

  protected cancelar(): void {
    if (!this.enviando()) this.escolha.set(null);
  }

  protected async responder(): Promise<void> {
    const escolha = this.escolha();
    if (!escolha || this.enviando()) return;
    if (escolha.aceitar && this.telefone.invalid) {
      this.telefone.markAsTouched();
      return;
    }

    this.erro.set(null);
    this.enviando.set(true);
    try {
      await this.equipe.responderConviteDireto(
        escolha.id,
        escolha.aceitar,
        escolha.aceitar ? this.telefone.value.trim() : undefined,
      );
      this.convites.update((convites) => convites.filter((convite) => convite.id !== escolha.id));
      this.escolha.set(null);
      this.aviso.set(escolha.aceitar ? 'Convite aceito. Seu pedido aguarda aprovação.' : 'Convite recusado.');
      // A confirmação também aparece na home após a navegação.
      await this.router.navigate(['/cliente/home'], {
        queryParams: { conviteEquipe: escolha.aceitar ? 'aceito' : 'recusado' },
      });
    } catch (erro) {
      this.erro.set(mensagemDoBanco(erro) ?? 'Não foi possível responder ao convite. Tente novamente.');
    } finally {
      this.enviando.set(false);
    }
  }
}
