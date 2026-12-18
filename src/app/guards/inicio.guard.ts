import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { EquipeService } from '../services/equipe.service';

/** Endereço raiz: quem está logado vai para sua tela inicial; visitantes veem a apresentação. */
export const inicioGuard: CanActivateFn = async () => {
  const equipeService = inject(EquipeService);
  const router = inject(Router);

  const telaInicial = await equipeService.telaInicial().catch(() => null);
  return telaInicial ? router.parseUrl(telaInicial) : true;
};
