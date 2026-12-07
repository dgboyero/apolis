import { normalizeCode, playerName, type Net } from './Net';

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
          <input id="lobby-code" type="text" maxlength="4" inputmode="text"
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
      if (code.length !== 4) {
        this.message.textContent = 'Faltan letras. El código tiene 4';
        this.codeInput.focus();
        return;
      }
      void this.connect(this.joinForm, 'Buscando a tu amigo…', () => this.net.join(code, this.saveName()));
    });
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
      this.message.textContent = code ? '¡Listo! Pulsa Entrar cuando quieras' : '¡Conectado! Pulsa Entrar';
      panel.hidden = true;
      this.roomCode.textContent = code ?? '';
      this.root.querySelector<HTMLElement>('[data-code-label]')!.hidden = !code;
      this.readyPanel.hidden = false;
      this.readyPanel.querySelector('button')!.focus();
    } catch (error) {
      this.message.textContent = error instanceof Error ? error.message : 'Vaya, no ha funcionado. Prueba otra vez';
    } finally {
      this.progress.hidden = true;
      controls.forEach((control) => { control.disabled = false; });
      this.busy = false;
    }
  }

  private play(): void {
    this.root.hidden = true;
    this.onPlay();
  }
}
