// Código secreto de papá para reiniciar, recuperar o subir el mundo de la familia.
// En el código solo está la huella SHA-256 con sal, nunca el número.
const SALT = 'apolis-familia-sal-7f3a|';
const HASH = 'cfed1c4688419e7856a54d2204ee378eaa6246cbd7f7638a9cb815061780f92e';

export async function checkCode(code: string): Promise<boolean> {
  if (!/^\d{4,8}$/.test(code) || !crypto?.subtle) return false;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SALT + code));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return hex === HASH;
}

const css = `
.fam-pad{box-sizing:border-box;width:min(96vw,640px);max-height:96vh;padding:12px 16px;border:0;border-radius:20px;
  background:#fffdf6;color:#172234;font:600 17px system-ui,sans-serif;overflow:auto}
.fam-pad::backdrop{background:rgba(10,20,35,.65)}
.fam-pad button{font:inherit;touch-action:manipulation;cursor:pointer}
.fam-pad-body{display:flex;gap:16px;align-items:center;justify-content:center;flex-wrap:wrap}
.fam-pad-left{flex:1 1 220px;min-width:200px;text-align:center}
.fam-pad-left h2{margin:0 0 6px;font-size:1.2rem}
.fam-pad-left p{margin:4px 0}
.fam-dots{font-size:34px;letter-spacing:10px;margin:8px 0;min-height:42px}
.fam-pad-msg{min-height:1.3em;color:#a4342b}
.fam-pad-msg.ok{color:#20733f}
.fam-keys{display:grid;grid-template-columns:repeat(3,64px);grid-auto-rows:56px;gap:6px}
.fam-keys button{border:0;border-radius:14px;background:#dfe6f3;font-size:28px;font-weight:800;color:#172234}
.fam-keys button:active{background:#b9c7e6}
.fam-keys .ok{background:#2e9d57;color:#fff}
.fam-keys .del{background:#f3d9d9}
.fam-pad .cancel{margin-top:8px;min-height:52px;padding:0 18px;border:0;border-radius:14px;background:#556070;color:#fff}
.fam-shake{animation:famshake .35s}
@keyframes famshake{25%{transform:translateX(-8px)}75%{transform:translateX(8px)}}
`;

let styled = false;

// Pide el código con el teclado numérico grande. true si es correcto, false si se cancela o se falla 3 veces.
export function askCode(title: string, detail: string): Promise<boolean> {
  if (!styled) {
    const s = document.createElement('style');
    s.textContent = css;
    document.head.append(s);
    styled = true;
  }
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'fam-pad';
    dialog.dataset.famPad = '';
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'touchstart', 'keyup', 'wheel']) {
      dialog.addEventListener(type, (e) => e.stopPropagation());
    }
    let typed = '';
    let fails = 0;
    let busy = false;
    const left = document.createElement('div');
    left.className = 'fam-pad-left';
    const h = document.createElement('h2');
    h.textContent = `🔒 ${title}`;
    const p = document.createElement('p');
    p.textContent = detail;
    const dots = document.createElement('div');
    dots.className = 'fam-dots';
    const msg = document.createElement('p');
    msg.className = 'fam-pad-msg';
    msg.setAttribute('role', 'status');
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'cancel';
    cancel.textContent = 'Cancelar';
    left.append(h, p, dots, msg, cancel);
    const keys = document.createElement('div');
    keys.className = 'fam-keys';
    const draw = () => { dots.textContent = typed ? '●'.repeat(typed.length) : '····'; };
    const finish = (ok: boolean) => {
      dialog.close();
      dialog.remove();
      resolve(ok);
    };
    const press = async (k: string) => {
      if (busy) return;
      if (k === '⌫') typed = typed.slice(0, -1);
      else if (k === '✔') {
        if (!typed) return;
        busy = true;
        const ok = await checkCode(typed);
        busy = false;
        if (ok) {
          msg.className = 'fam-pad-msg ok';
          msg.textContent = '¡Correcto!';
          window.setTimeout(() => finish(true), 300);
          return;
        }
        fails++;
        typed = '';
        msg.textContent = fails >= 3 ? 'Ese no es el código. Pídeselo a papá' : 'Ese no es el código. Prueba otra vez';
        dots.classList.remove('fam-shake');
        void dots.offsetWidth;
        dots.classList.add('fam-shake');
        if (fails >= 3) window.setTimeout(() => finish(false), 1400);
      } else if (typed.length < 8) typed += k;
      draw();
    };
    for (const k of ['7', '8', '9', '4', '5', '6', '1', '2', '3', '⌫', '0', '✔']) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = k;
      b.dataset.key = k;
      if (k === '✔') { b.className = 'ok'; b.setAttribute('aria-label', 'Comprobar'); }
      if (k === '⌫') { b.className = 'del'; b.setAttribute('aria-label', 'Borrar'); }
      b.addEventListener('click', (e) => { e.stopPropagation(); void press(k); });
      keys.append(b);
    }
    cancel.addEventListener('click', (e) => { e.stopPropagation(); finish(false); });
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); finish(false); });
    dialog.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (/^[0-9]$/.test(e.key)) void press(e.key);
      else if (e.key === 'Backspace') void press('⌫');
      else if (e.key === 'Enter') { e.preventDefault(); void press('✔'); }
    });
    const body = document.createElement('div');
    body.className = 'fam-pad-body';
    body.append(left, keys);
    dialog.append(body);
    document.body.append(dialog);
    draw();
    if (document.pointerLockElement) document.exitPointerLock();
    dialog.showModal();
  });
}
