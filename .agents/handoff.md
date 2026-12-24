# Handoff — Hero mobile +party

## Objetivo
Adaptar a composição da Hero em telas móveis: quadros horizontais, listras acima, azul sólido abaixo, tipografia reposicionada e rolagem visualmente suave. Preservar a composição desktop e o motion aprovado da entrada da segunda seção.

## Repositório e acesso
- Repositório: `/Users/gabmarques/Documents/Projetos/PlusParty`
- Ações autorizadas: leitura, edição e validação local.
- Branch observada: `#3-ajuste-hero-versao-mobile`.
- Sem operações de Git de entrega solicitadas.

## Decisões e referência
- Alterar somente regras dentro de `@media (max-width: 600px)`.
- Manter duração da seção e lógica de progresso/entrada existentes para não alterar a curva de motion aprovada.
- Composição mobile conferida a 390 × 844: painel listrado horizontal no topo, imagem como faixa horizontal central e base azul sólida abaixo; título e ações posicionados para caber na tela.

## Arquivos
- Alterado: `src/app/Pages/landing/landing-secoes.scss`.
- `AGENTS.md` permanece como arquivo não rastreado preexistente e não foi editado nesta missão.

## Evidências
- Prévia em execução atualizou via HMR e foi observada em 390 × 844; título completo e botões visíveis.
- `git diff --check` passou.
- `npm run build` e `GOMAXPROCS=2 npm run build` encerraram com deadlock interno do esbuild (`all goroutines are asleep - deadlock!`), sem erro de compilação Angular/CSS reportado.
- Delegação ao @Homem-Aranha bloqueada pela sessão por modelo padrão indisponível; implementação feita pelo agente principal.

## Pendências e próxima ação
- Reexecutar build quando o deadlock do esbuild puder ser resolvido.
- Revisar Hero em desktop e celular e validar temporalmente a entrada da segunda seção antes de considerar motion aprovado nesta rodada; apenas a composição visual mobile foi checada nesta sessão.

## Comentários de revisão aplicados
- Em `src/app/Pages/landing/landing-secoes.scss`, aumentei o gap mobile dos cards de experiência de `8px` para `16px`.
- A máscara mobile da Hero agora usa pontos de topo, meio e base para formar recortes diagonais análogos aos do desktop.
- O fundo inferior passou para `var(--bg-primary)` conforme comentário visual.
- Evidência na prévia a 570 × 939: gap calculado em `16px`; fundo calculado em `rgb(8, 10, 18)`; a composição mostra listras no topo, faixa da imagem no meio e fundo escuro abaixo.

## Revisão do menu mobile
- Em `src/app/Pages/landing/landing-shell.scss`, mantive a foto recortada e a lista numerada, alinhando os links logo após a foto.
- Aumentei as áreas de toque, defini divisórias discretas entre opções e ajustei o tamanho dos números para reforçar a hierarquia.
- Evidência visual em 548 × 939: os cinco links aparecem sem sobreposição, com a imagem acima e separação visível entre as linhas.

## Saída da abertura mobile e título
- Em `src/app/Pages/landing/landing-intro/landing-intro.scss`, a saída da abertura em mobile agora revela a Hero verticalmente de baixo para cima, mantendo os `780ms` e a curva `.23, 1, .32, 1`; no desktop permanece a saída lateral.
- A redução de movimento existente continua removendo a transição.
- Em `src/app/Pages/landing/landing-secoes.scss`, acrescentei `clamp(6px, 1.6vw, 10px)` entre as duas linhas do título na regra mobile.
- A página foi recarregada e observada em 548 × 939 durante o carregamento e após a entrada da Hero.
- A borda inferior da faixa mobile foi baixada em cerca de 5% do palco para dar mais espaço à composição.

## Entrada lateral da segunda seção
- Atrasado o início do progresso de entrada de `0.38` para `0.44`; o final continua em `0.90` (`0.44 + 0.46`). Curva smoothstep e suavização EMA de 260ms preservadas.
- O usuário desfez a alteração anterior que separava as duas seções; mantido o estado restaurado por ele.
