import { Component, input } from '@angular/core';
import { TipoNotificacao } from '../../models';

/** Ícones de notificação, com traço e tamanho consistentes. */
@Component({
  selector: 'app-icone-notificacao',
  template: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      @switch (tipo()) {
        @case ('comanda_liberada') {
          <path d="M3 8V5h18v3a4 4 0 0 0 0 8v3H3v-3a4 4 0 0 0 0-8Z" />
          <path d="M15 5v3m0 3v2m0 3v3" />
        }
        @case ('comanda_recusada') {
          <circle cx="12" cy="12" r="9" /><path d="m9 9 6 6m0-6-6 6" />
        }
        @case ('pedido_pronto') {
          @switch (setor()) {
            @case ('cozinha') {
              <path d="M4 3v6a3 3 0 0 0 6 0V3M7 3v18m10 0V3c-3 3-4 7-4 11h4" />
            }
            @case ('bar') {
              <path d="M5 8h14l-2 13H7L5 8Zm8 0 2-5h4M7 13h10" />
            }
            @default {
              <path d="M3 18h18M5 16a7 7 0 0 1 14 0M12 7V5m-2 0h4" />
            }
          }
        }
        @case ('pagamento_confirmado') {
          <rect x="3" y="5" width="18" height="14" rx="3" /><path d="M3 10h18m-14 5h4" />
        }
        @case ('postagem') {
          <path d="M3 12V4h8l10 10-7 7Z" /><circle cx="7.5" cy="8" r="1" />
        }
        @case ('mesa_liberada') {
          <path d="M7 12V5h10v7M5 12h14v4H5zm2 4v4m10-4v4" />
        }
        @case ('evento_lembrete') {
          <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 10h18m-13 5h3" />
        }
        @case ('evento_cancelado') {
          <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 10h18m-11 4 4 4m0-4-4 4" />
        }
      }
    </svg>
  `,
  styles: [`:host { display: inline-flex; width: 22px; height: 22px; } svg { width: 100%; height: 100%; }`],
})
export class IconeNotificacao {
  readonly tipo = input.required<TipoNotificacao>();
  readonly setor = input<'bar' | 'cozinha' | null>(null);
}

/** A chave do aviso pronto inclui o setor que o banco usou ao agrupá-lo. */
export function setorNotificacao(chave?: string | null): 'bar' | 'cozinha' | null {
  const partes = chave?.split(':');
  if (partes?.length !== 3 || partes[0] !== 'pronto') return null;
  return partes[2] === 'bar' || partes[2] === 'cozinha' ? partes[2] : null;
}

/** Remove pictogramas dos títulos exibidos, preservando os dados originais. */
export function tituloNotificacao(titulo: string): string {
  return titulo.replace(/[\p{Extended_Pictographic}\uFE0F\u200D\u{1F3FB}-\u{1F3FF}]/gu, '').replace(/\s+/g, ' ').trim();
}
