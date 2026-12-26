import { describe, expect, it } from 'vitest';
import { setorNotificacao, tituloNotificacao } from './icone-notificacao';

describe('ícones de notificação', () => {
  it('identifica o setor pela chave do aviso pronto', () => {
    expect(setorNotificacao('pronto:123:cozinha')).toBe('cozinha');
    expect(setorNotificacao('pronto:123:bar')).toBe('bar');
    expect(setorNotificacao('outro:123:bar')).toBeNull();
    expect(setorNotificacao()).toBeNull();
  });

  it('remove pictogramas do título exibido', () => {
    expect(tituloNotificacao('Sua comida está pronta! 🍟')).toBe('Sua comida está pronta!');
  });
});
