export interface PontoLinha { x: number; y: number }
export interface LinhaHero { pontos: PontoLinha[]; d: string }

const arredondar = (n: number): number => Math.round(n * 100) / 100;

export function caminhoLinha(pontos: PontoLinha[]): string {
  return pontos.map(({ x, y }, i) => `${i ? 'L' : 'M'}${arredondar(x)} ${arredondar(y)}`).join(' ');
}

/** Distribuição mais densa junto a 59% e aberta nas duas bordas. */
function criarLinhas(): LinhaHero[] {
  const acumulado = [0];
  for (let x = 1; x <= 1000; x++) {
    const densidade = 1 + 2.3 * Math.exp(-(((x - 590) / 105) ** 2));
    acumulado.push(acumulado[x - 1] + densidade);
  }
  const total = acumulado[1000];
  return Array.from({ length: 42 }, (_, indice) => {
    const alvo = total * indice / 41;
    const limite = acumulado.findIndex((valor) => valor >= alvo);
    const x = limite <= 0 ? 0 : limite - 1 +
      (alvo - acumulado[limite - 1]) / (acumulado[limite] - acumulado[limite - 1]);
    const fase = indice * .41;
    const alturas = [0, 215 + 75 * Math.sin(fase), 505 + 85 * Math.sin(fase + 1.8),
      785 + 65 * Math.sin(fase + 3.1), 1000];
    const pontos = alturas.map((y) => ({
      x: arredondar(x + 21 * Math.sin(y * .008 + x * .009) + 12 * Math.sin(y * .005 - x * .012)),
      y: arredondar(y),
    }));
    return { pontos, d: caminhoLinha(pontos) };
  });
}

export const LINHAS_HERO = criarLinhas();
