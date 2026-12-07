// Botones de acción del centro (Comprar, Vender, Sígueme, Dar de comer, Entrar, ¡Luchar!).
// Antes cada uno tenía su altura fija y se pisaban cuando coincidían dos a la vez.
// Ahora van en una columna centrada encima de la barra de bloques y se apilan solos.
const STYLE_ID = 'context-actions-style';

export function addContextButton(hud: HTMLElement, button: HTMLElement): void {
  let column = document.getElementById('context-actions');
  if (!column) {
    column = document.createElement('div');
    column.id = 'context-actions';
    hud.appendChild(column);
  }
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #context-actions{position:absolute;left:50%;bottom:92px;transform:translateX(-50%);display:flex;flex-direction:column-reverse;
        align-items:center;gap:8px;pointer-events:none;z-index:15}
      #context-actions > *{pointer-events:auto}
      @media (max-height:500px){#context-actions{bottom:84px;gap:6px}}
      /* Móvil en horizontal (S22, S25: 412 de alto): en filas, si no la torre de botones tapa la pista y el mapa del tesoro */
      @media (max-height:500px) and (orientation:landscape){#context-actions{flex-direction:row;flex-wrap:wrap-reverse;
        justify-content:center;align-items:flex-end;width:min(64vw,560px)}}
    `;
    document.head.appendChild(style);
  }
  Object.assign(button.style, { position: 'relative', left: 'auto', right: 'auto', bottom: 'auto', top: 'auto', transform: 'none' });
  column.appendChild(button);
}
