import { normalizeCode, playerName, validCodeLength, type Net } from './Net';

const NAME_KEY = 'apolis.playerName';

export class Lobby {
  private readonly nameInput: HTMLInputElement;
  private readonly codeInput: HTMLInputElement;
  private readonly choices: HTMLElement;
  private readonly joinForm: HTMLFormElement;
  private readonly readyPanel: HTMLElement;
  private readonly roomCode: HTMLElement;
  private readonly message: HTMLElement;
  private readonly progress: HTMLProgressElement;
  private busy = false;
  // Sala abierta o a la que te has unido (para que los amigos vean «Unirme a su partida»).
  onRoom: ((code: string) => void) | null = null;
  // Nombres de los que ya están en la partida (tú primero). Se ven bajo el código hasta pulsar Entrar.
  players: (() => string[]) | null = null;
  private playersTimer = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly net: Net,
    private readonly onPlay: () => void,
  ) {
    root.innerHTML = `
      <div class="lobby" aria-labelledby="lobby-title">
        <h1 id="lobby-title">Apolis</h1>
        <section data-choices>
          <label for="lobby-name">Tu nombre</label>
          <input id="lobby-name" type="text" maxlength="24" autocomplete="off"
            placeholder="Escribe tu nombre" spellcheck="false">
          <div class="lobby-actions">
            <button type="button" data-solo>Jugar solo</button>
            <button type="button" data-host>Invitar a un amigo</button>
            <button type="button" data-join>Ir con un amigo</button>
          </div>
        </section>
        <form data-join-form hidden>
          <label for="lobby-code">Escribe el código de tu amigo</label>
          <input id="lobby-code" type="text" maxlength="6" inputmode="text"
            autocapitalize="characters" autocomplete="off" spellcheck="false" enterkeyhint="go">
          <button type="submit">¡Vamos!</button>
          <button type="button" data-back>Volver</button>
        </form>
        <p data-message role="status" aria-live="polite"></p>
        <progress data-progress max="100" value="0" hidden
          style="width:100%;height:22px;accent-color:#205b40"></progress>
        <section data-ready hidden>
          <p data-code-label hidden>Dile este código a tu amigo</p>
          <strong data-room-code></strong>
          <p data-players></p>
          <button type="button" data-enter>Entrar</button>
        </section>
      </div>`;

    this.nameInput = root.querySelector<HTMLInputElement>('#lobby-name')!;
    this.codeInput = root.querySelector<HTMLInputElement>('#lobby-code')!;
    this.choices = root.querySelector<HTMLElement>('[data-choices]')!;
    this.joinForm = root.querySelector<HTMLFormElement>('[data-join-form]')!;
    this.readyPanel = root.querySelector<HTMLElement>('[data-ready]')!;
    this.roomCode = root.querySelector<HTMLElement>('[data-room-code]')!;
    this.message = root.querySelector<HTMLElement>('[data-message]')!;
    this.progress = root.querySelector<HTMLProgressElement>('[data-progress]')!;
    // Barra «Recibiendo mundo 45 %» mientras llega el mundo del anfitrión.
    net.onProgress = (text, percent) => {
      this.message.textContent = text;
      this.progress.hidden = percent === null;
      if (percent !== null) this.progress.value = percent;
    };

    // Sala sin cuenta: el anfitrión ve quién entra y puede sacarlo con un botón.
    net.onGuestJoin = (id, name) => showJoinNotice(name, () => net.kick(id));

    try {
      const saved = localStorage.getItem(NAME_KEY);
      if (saved) this.nameInput.value = playerName(saved);
    } catch {
      // La partida puede empezar aunque el navegador bloquee el guardado.
    }

    root.querySelector('[data-solo]')!.addEventListener('click', () => {
      this.saveName();
      this.play();
    });
    root.querySelector('[data-host]')!.addEventListener('click', () => {
      void this.connect(this.choices, 'Preparando tu mundo…', () => this.net.host(this.saveName()));
    });
    root.querySelector('[data-join]')!.addEventListener('click', () => {
      this.saveName();
      this.message.textContent = '';
      this.choices.hidden = true;
      this.joinForm.hidden = false;
      this.codeInput.focus();
    });
    root.querySelector('[data-back]')!.addEventListener('click', () => {
      this.message.textContent = '';
      this.joinForm.hidden = true;
      this.choices.hidden = false;
      root.querySelector<HTMLButtonElement>('[data-join]')!.focus();
    });
    root.querySelector('[data-enter]')!.addEventListener('click', () => this.play());
    this.codeInput.addEventListener('input', () => {
      this.codeInput.value = normalizeCode(this.codeInput.value);
    });
    this.joinForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const code = this.codeInput.value;
      if (!validCodeLength(code)) {
        this.message.textContent = 'Faltan letras. El código tiene 6';
        this.codeInput.focus();
        return;
      }
      this.joinWithCode(code);
    });
  }

  // Unirse a una partida con su código (formulario o botón «Unirme a su partida» de un amigo).
  joinWithCode(code: string): void {
    this.saveName();
    this.choices.hidden = true;
    this.joinForm.hidden = false;
    this.codeInput.value = normalizeCode(code);
    void this.connect(this.joinForm, 'Buscando a tu amigo…', async () => {
      await this.net.join(code, this.saveName());
      this.onRoom?.(code);
    });
  }

  // Entra en la partida sin pulsar nada (mundo de la familia).
  enter(): void {
    this.play();
  }

  // Texto en la línea de avisos del inicio.
  say(text: string): void {
    this.message.textContent = text;
  }

  private saveName(): string {
    const name = playerName(this.nameInput.value);
    this.nameInput.value = name;
    this.net.setName(name);
    try {
      localStorage.setItem(NAME_KEY, name);
    } catch {
      // El apodo sigue disponible durante la partida.
    }
    return name;
  }

  private async connect(
    panel: HTMLElement,
    status: string,
    run: () => Promise<string | void>,
  ): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const controls = panel.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button');
    controls.forEach((control) => { control.disabled = true; });
    this.message.textContent = status;

    try {
      const code = await run();
      if (code) this.onRoom?.(code);
      this.message.textContent = code ? '¡Listo! Pulsa Entrar cuando quieras' : '¡Conectado! Pulsa Entrar';
      panel.hidden = true;
      this.roomCode.textContent = code ?? '';
      this.root.querySelector<HTMLElement>('[data-code-label]')!.hidden = !code;
      this.readyPanel.hidden = false;
      this.readyPanel.querySelector('button')!.focus();
      this.showPlayers();
    } catch (error) {
      this.message.textContent = error instanceof Error ? error.message : 'Vaya, no ha funcionado. Prueba otra vez';
    } finally {
      this.progress.hidden = true;
      controls.forEach((control) => { control.disabled = false; });
      this.busy = false;
    }
  }

  private showPlayers(): void {
    const el = this.root.querySelector<HTMLElement>('[data-players]')!;
    const draw = () => {
      const names = this.players?.() ?? [];
      el.textContent = names.length ? `Jugadores (${names.length} de 4): ${names.join(', ')}` : '';
    };
    window.clearInterval(this.playersTimer);
    draw();
    this.playersTimer = window.setInterval(draw, 1000);
  }

  private play(): void {
    window.clearInterval(this.playersTimer);
    this.root.hidden = true;
    this.onPlay();
  }
}

// Aviso «Ha entrado X» con el botón Sacar, arriba en el centro, durante 20 segundos. El apodo va como texto.
function showJoinNotice(name: string, onKick: () => void): void {
  const box = document.createElement('div');
  box.dataset.joinNotice = '';
  box.setAttribute('role', 'status');
  box.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:80;display:flex;gap:10px;' +
    'align-items:center;max-width:92vw;padding:10px 14px;border-radius:16px;background:#fffdf6;color:#172234;' +
    'font:600 16px system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.3)';
  const text = document.createElement('span');
  text.textContent = `👋 ${name} ha entrado en tu partida`;
  const kick = document.createElement('button');
  kick.type = 'button';
  kick.dataset.kick = '';
  kick.textContent = 'Sacar';
  kick.style.cssText = 'min-height:40px;padding:0 14px;border:0;border-radius:12px;background:#b23b32;color:#fff;font:inherit';
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.textContent = 'Vale';
  ok.style.cssText = 'min-height:40px;padding:0 14px;border:0;border-radius:12px;background:#2e9d57;color:#fff;font:inherit';
  const close = () => { window.clearTimeout(timer); box.remove(); };
  const timer = window.setTimeout(close, 20000);
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'touchstart']) box.addEventListener(type, (e) => e.stopPropagation());
  kick.addEventListener('click', (e) => {
    e.stopPropagation();
    onKick();
    close();
  });
  ok.addEventListener('click', (e) => { e.stopPropagation(); close(); });
  box.append(text, kick, ok);
  document.body.append(box);
}
