// Estilos de las fiestas (el panel reutiliza los de diversión: fun-panel, fun-card, fun-go).
const STYLE_ID = 'fest-styles';

export function injectFestStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .fest-panel .fest-title{flex:1;font:800 20px system-ui,sans-serif;padding:0 8px;color:#ffd23f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .fest-layer{position:fixed;inset:0;z-index:60;background:rgba(14,18,34,.96);color:#fff;font-family:system-ui,sans-serif;
      touch-action:none;user-select:none;-webkit-user-select:none;overflow:hidden}
    .fest-layer[hidden]{display:none}
    .fest-sheet{position:absolute;inset:0;overflow:auto;padding:10px max(14px,env(safe-area-inset-left)) 14px max(14px,env(safe-area-inset-right));
      display:flex;flex-direction:column;gap:8px;touch-action:pan-y;-webkit-overflow-scrolling:touch}
    .fest-sheet h2{margin:0;font-size:22px}
    .fest-sheet p{margin:0;font-size:16px;line-height:1.35}
    .fest-sheet .fest-big{font-size:20px;font-weight:800}
    .fest-sheet .fun-card small{font-size:14px}
    .fest-head{display:flex;align-items:center;gap:8px}
    .fest-head h2{flex:1}
    .fest-x{width:52px;height:52px;flex:0 0 52px;border-radius:14px;border:0;background:#c0392b;color:#fff;font:800 22px system-ui}
    .fun-go.big{min-height:58px;font-size:20px;align-self:center;padding:0 26px}
    .fest-prize{align-items:center;justify-content:center;text-align:center}
    .fest-medal{font-size:84px;line-height:1;animation:festPop .6s ease-out}
    @keyframes festPop{0%{transform:scale(.2) rotate(-30deg)}70%{transform:scale(1.2)}100%{transform:scale(1)}}
    .fest-cal{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}
    .fest-cal-day{flex:1 1 140px;background:rgba(0,0,0,.25);border-radius:12px;padding:6px 8px;display:flex;flex-direction:column;gap:2px;border:3px solid transparent}
    .fest-cal-day.now{border-color:#ffd23f}
    .fest-cal-day small{font-size:13px;opacity:.85}
    .fun-ctx.fest-ctx{background:#e85d04}
    .fun-ctx.fest-ctx.join{background:#7b2cbf}
    .fest-hud{position:absolute;top:calc(clamp(64px,19vh,84px) + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;
      pointer-events:none;z-index:18}
    .fest-hud[hidden]{display:none}
    .fest-hud-text{background:rgba(0,0,0,.6);color:#fff;font:800 16px system-ui,sans-serif;border-radius:12px;padding:8px 12px;white-space:nowrap}
    .fest-arrow{width:48px;height:48px;border-radius:50%;background:rgba(255,210,63,.9);color:#3a2a00;font:900 30px/48px system-ui;text-align:center}
    .fest-arrow[hidden]{display:none}
    .fest-stop{pointer-events:auto;min-height:48px;min-width:56px;border-radius:12px;border:2px solid #fff;background:#c0392b;color:#fff;font:800 16px system-ui;padding:0 12px}
  `;
  document.head.appendChild(style);
}
