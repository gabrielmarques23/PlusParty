import { Component, input } from '@angular/core';

/** Marca +party. A largura inclui o símbolo e o nome. */
@Component({
  selector: 'app-logo',
  template: `
    <span class="marca" [class.integrada]="integrarSimbolo()"
      [attr.role]="integrarSimbolo() ? 'img' : null"
      [attr.aria-label]="integrarSimbolo() ? '+party' : null"
      [style.width.px]="largura()" [style.font-size.px]="largura() * 0.27">
      <img src="/img/logo/plusparty-simbolo.png" alt="" width="256" height="256" />
      <span>{{ integrarSimbolo() ? 'arty' : '+party' }}</span>
    </span>
  `,
  styles: `
    :host {
      display: inline-flex;
      text-decoration: none;
    }

    .marca {
      display: inline-flex;
      align-items: center;
      gap: 3%;
      font-family: 'Inter', system-ui, sans-serif;
      font-weight: 800;
      letter-spacing: -0.075em;
      line-height: 1;
      white-space: nowrap;
    }

    .marca.integrada {
      gap: 0;
      justify-content: center;
    }

    .marca > span {
      color: #fff;
      font-weight: 400;
      font-style: normal;
      letter-spacing: normal;
      text-decoration: none;
    }

    img {
      display: block;
      width: 36%;
      height: auto;
      flex: none;
    }
  `,
})
export class Logo {
  readonly largura = input(160);
  readonly integrarSimbolo = input(true);
}
