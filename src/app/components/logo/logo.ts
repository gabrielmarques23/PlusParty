import { Component, input } from '@angular/core';

/** Marca +party. A largura inclui o símbolo e o nome. */
@Component({
  selector: 'app-logo',
  template: `
    <span class="marca" [style.width.px]="largura()" [style.font-size.px]="largura() * 0.27">
      <img src="/img/logo/plusparty-simbolo.png" alt="" width="256" height="256" />
      <span>+party</span>
    </span>
  `,
  styles: `
    :host {
      display: inline-flex;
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
}
