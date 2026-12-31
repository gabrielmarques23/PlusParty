import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NavAtendente } from '../../components/nav-atendente/nav-atendente';
import { mensagemDoBanco } from '../../erros-banco';
import { ConviteEquipe } from '../../models';
import { EquipeService, ROTA_CONVITE } from '../../services/equipe.service';

@Component({
  selector: 'app-atendente-convites',
  imports: [NavAtendente, ReactiveFormsModule, RouterLink],
  templateUrl: './atendente-convites.html',
  styleUrl: './atendente-convites.scss',
})
export class AtendenteConvites implements OnInit {
  private readonly equipe = inject(EquipeService);

  protected readonly estado = signal<'carregando' | 'permitido' | 'negado' | 'erro'>('carregando');
  protected readonly enviando = signal(false);
  protected readonly convite = signal<ConviteEquipe | null>(null);
  protected readonly aviso = signal<string | null>(null);
  protected readonly erro = signal<string | null>(null);
  protected readonly email = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.email],
  });
  protected readonly link = computed(() => {
    const convite = this.convite();
    return convite ? location.origin + ROTA_CONVITE + convite.codigo : '';
  });
  protected readonly whatsapp = computed(() =>
    'https://wa.me/?text=' +
    encodeURIComponent(`Você foi convidado para a equipe no +party. Use este link: ${this.link()}`),
  );

  async ngOnInit(): Promise<void> {
    await this.verificarPermissao();
  }

  protected async verificarPermissao(): Promise<void> {
    this.estado.set('carregando');
    try {
      this.estado.set((await this.equipe.minhaPermissaoConvites()) ? 'permitido' : 'negado');
    } catch {
      this.estado.set('erro');
    }
  }

  protected async gerarLink(): Promise<void> {
    if (this.estado() !== 'permitido' || this.enviando()) return;
    this.iniciar();
    try {
      this.convite.set(await this.equipe.criarConvite());
      this.aviso.set('Link de convite gerado.');
    } catch (erro) {
      this.erro.set(mensagemDoBanco(erro) ?? 'Não foi possível gerar o link. Tente novamente.');
    } finally {
      this.enviando.set(false);
    }
  }

  protected async enviarEmail(): Promise<void> {
    if (this.estado() !== 'permitido' || this.enviando()) return;
    if (this.email.invalid) {
      this.email.markAsTouched();
      return;
    }
    this.iniciar();
    try {
      await this.equipe.criarConviteDireto(this.email.value.trim());
      this.email.reset();
      this.aviso.set('Convite enviado. A pessoa precisa aceitar e o gerente aprovar a entrada.');
    } catch (erro) {
      this.erro.set(mensagemDoBanco(erro) ?? 'Não foi possível enviar o convite. Tente novamente.');
    } finally {
      this.enviando.set(false);
    }
  }

  protected async copiar(campo: HTMLInputElement): Promise<void> {
    if (!this.linkValido()) return;
    this.erro.set(null);
    this.aviso.set(null);
    try {
      await navigator.clipboard.writeText(this.link());
      this.aviso.set('Link copiado.');
    } catch {
      campo.focus();
      campo.select();
      this.erro.set('Não foi possível copiar automaticamente. O link foi selecionado para cópia manual.');
    }
  }

  protected validarCompartilhamento(evento: MouseEvent): void {
    if (!this.linkValido()) evento.preventDefault();
  }

  private iniciar(): void {
    this.enviando.set(true);
    this.aviso.set(null);
    this.erro.set(null);
  }

  private linkValido(): boolean {
    const convite = this.convite();
    if (this.estado() === 'permitido' && convite && Date.parse(convite.expira_em) > Date.now()) return true;
    this.convite.set(null);
    this.erro.set('O link expirou. Gere um novo convite.');
    return false;
  }
}
