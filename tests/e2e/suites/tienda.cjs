// Tienda, mochila (fabricar) y caja de venta jugadas con el dedo: deslizar la lista, comprar con monedas ganadas y fabricar.
const { sleep } = require('../lib.cjs');

module.exports = async function tiendaMochila(s, url) {
  await s.newGame(url);
  const { page } = s;

  // ---------- Tienda ----------
  s.step = 'tienda';
  // Monedas ganadas jugando: se dan como premio de la caja de venta más abajo, aquí partimos de 40.
  await s.addInv('coins', 40);
  for (const shop of ['shop_tools', 'shop_food']) {
    const p = await s.ev((k) => { const v = window.__apolis.ctx.places.get(k); return v && { x: v.x, y: v.y, z: v.z }; }, shop);
    if (!s.ok(!!p, `existe ${shop}`)) continue;
    await s.tp(p.x, p.y + 0.2, p.z);
    await sleep(800);
    const buyBtn = 'button:text-matches("^Comprar \\\\(")';
    if (!(await s.tap(buyBtn, `botón Comprar de ${shop}`))) { await s.snap(`${shop}_sin_boton`); continue; }
    await sleep(500);
    s.ok(await s.ev(() => !!document.querySelector('dialog.apolis-economy[open]')), `se abre ${shop}`);
    await s.snap(`${shop}_abierta`);

    // Deslizar la lista hacia arriba con el dedo.
    const body = 'dialog.apolis-economy[open] .apolis-economy-body';
    const box = await page.locator(body).boundingBox();
    const can = await s.ev((sel) => { const b = document.querySelector(sel); return b.scrollHeight - b.clientHeight; }, body);
    const before = await s.ev((sel) => document.querySelector(sel).scrollTop, body);
    await s.swipe(box.x + box.width * 0.3, box.y + box.height - 20, box.x + box.width * 0.3, box.y + 30, 12);
    await sleep(600);
    const after = await s.ev((sel) => document.querySelector(sel).scrollTop, body);
    if (can > 10) s.ok(after > before + 20, `la lista de ${shop} se desliza con el dedo`, `scroll ${before} a ${after} de ${can}`);
    await s.snap(`${shop}_deslizada`);

    // Comprar el último artículo que se pueda pagar (obliga a bajar en la lista).
    const target = await s.ev((sel) => {
      const btns = [...document.querySelectorAll(`${sel} button`)].filter((b) => /^Comprar /.test(b.getAttribute('aria-label') || '') && !b.disabled);
      const b = btns[btns.length - 1];
      if (!b) return null;
      b.dataset.qa = 'buy';
      return b.getAttribute('aria-label');
    }, body);
    if (!s.ok(!!target, `hay algo que comprar en ${shop}`)) continue;
    const price = Number(/por (\d+)/.exec(target)[1]);
    // Si el botón está fuera de la vista se desliza hasta verlo, con el dedo.
    for (let i = 0; i < 6; i++) {
      const c = await s.center('[data-qa="buy"]');
      if (c && c.y > box.y + 10 && c.y < box.y + box.height - 10) break;
      await s.swipe(box.x + box.width * 0.3, box.y + box.height - 20, box.x + box.width * 0.3, box.y + 60, 10);
      await sleep(400);
    }
    const coins0 = await s.inv('coins');
    await s.tap('[data-qa="buy"]', `Comprar (${target})`);
    await sleep(500);
    const coins1 = await s.inv('coins');
    s.ok(coins1 === coins0 - price, `compra con el dedo en ${shop}`, `${target}: ${coins0} a ${coins1}`);
    await s.snap(`${shop}_comprado`);
    await s.tap('dialog.apolis-economy[open] [aria-label="Cerrar"]', 'cerrar tienda');
    await sleep(400);
  }
  await s.worldOk('la tienda');

  // ---------- Mochila: fabricar ----------
  s.step = 'mochila';
  await s.addInv(6, 3); // 3 troncos de madera (Block.Wood)
  await s.tap('#btn-backpack', 'mochila');
  await sleep(400);
  s.ok(await s.ev(() => !!document.querySelector('dialog.apolis-economy[open]')), 'se abre la mochila');
  await s.snap('mochila');
  await s.tap('dialog.apolis-economy[open] button[data-focus-key="recipes"]', 'pestaña Fabricar');
  await sleep(400);
  await s.snap('fabricar');
  const label = await s.ev(() => {
    const b = [...document.querySelectorAll('dialog[open] button')].find((x) => !x.disabled && /^Fabricar /.test(x.getAttribute('aria-label') || ''));
    if (b) b.dataset.qa = 'make';
    return b?.getAttribute('aria-label') ?? null;
  });
  if (s.ok(!!label, 'hay algo que fabricar con la madera')) {
    await s.tap('[data-qa="make"]', label);
    await sleep(500);
    const done = await s.ev(() => document.querySelector('dialog[open] .apolis-economy-body')?.textContent.includes('¡Hecho!'));
    s.ok(done, `fabricar con el dedo (${label})`);
    await s.snap('fabricado');
  }
  // Bajar la lista de recetas con el dedo.
  const rb = await page.locator('dialog[open] .apolis-economy-body').boundingBox();
  const r0 = await s.ev(() => document.querySelector('dialog[open] .apolis-economy-body').scrollTop);
  await s.swipe(rb.x + rb.width * 0.3, rb.y + rb.height - 20, rb.x + rb.width * 0.3, rb.y + 30, 12);
  await sleep(600);
  const r1 = await s.ev(() => document.querySelector('dialog[open] .apolis-economy-body').scrollTop);
  s.ok(r1 > r0 + 20, 'la lista de recetas se desliza con el dedo', `${r0} a ${r1}`);
  await s.snap('recetas_deslizadas');
  // Pico de madera de principio a fin: tablones, mesa (en la mochila vale), palos y pico.
  await s.addInv(6, 3);
  for (const what of ['Tablones', 'Tablones', 'Tablones', 'Mesa de trabajo', 'Palos', 'Pico de madera']) {
    const sel = `dialog[open] button[aria-label="Fabricar ${what}"]`;
    // Bajar con el dedo hasta ver el botón.
    for (let i = 0; i < 6; i++) {
      const c = await s.center(sel);
      // Debajo del aviso «¡Hecho!» (pegado arriba) no se toca: se deja el botón en la parte de abajo.
      if (c && c.y > rb.y + 70 && c.y < rb.y + rb.height - 10) break;
      const up = c && c.y < rb.y + 70;
      await s.swipe(rb.x + rb.width * 0.3, up ? rb.y + 60 : rb.y + rb.height - 20, rb.x + rb.width * 0.3, up ? rb.y + rb.height - 20 : rb.y + 60, 10);
      await sleep(300);
    }
    const label = await page.locator(sel).first().textContent().catch(() => '?');
    if (!s.ok(label === 'Fabricar', `se puede fabricar ${what}`, label)) break;
    await s.tap(sel, `Fabricar ${what}`);
    await sleep(400);
  }
  s.ok((await s.inv('wood_pickaxe')) >= 1, 'pico de madera fabricado con el dedo');
  await s.snap('pico');
  await s.tap('dialog.apolis-economy[open] [aria-label="Cerrar"]', 'cerrar mochila');
  await s.worldOk('la mochila');

  // ---------- Caja de venta ----------
  s.step = 'caja';
  const bin = await s.ev(() => { const v = window.__apolis.ctx.places.get('shipping_bin'); return v && { x: v.x, y: v.y, z: v.z }; });
  if (s.ok(!!bin, 'existe la caja de venta')) {
    await s.addInv('egg', 4);
    await s.addInv('milk', 2);
    for (const ore of [16, 17, 18, 19, 20, 21, 22]) await s.addInv(ore, 1);
    // Junto a la caja, encima del suelo real (con la granja de v0.8 hay cercas y comederos alrededor).
    await s.ev((b) => {
      const A = window.__apolis;
      for (const [dx, dz] of [[1.5, 0.5], [-0.5, 0.5], [0.5, 1.5], [0.5, -0.5]]) {
        const x = Math.floor(b.x + dx), z = Math.floor(b.z + dz);
        const y = A.world.surfaceHeight(x, z);
        if (Math.abs(y - b.y) <= 2) { A.player.pos.set(x + 0.5, y + 0.01, z + 0.5); A.player.vel.set(0, 0, 0); return; }
      }
      A.player.pos.set(b.x + 1.5, b.y + 0.2, b.z + 0.5);
    }, bin);
    await sleep(800);
    if (await s.tap('button:text-is("📦 Vender")', 'botón Vender de la caja')) {
      await sleep(400);
      await s.snap('caja_abierta');
      const list = await s.ev(() => {
        const el = [...document.querySelectorAll('#hud div')].find((d) => getComputedStyle(d).overflowY === 'auto' && d.offsetParent && d.scrollHeight > 0 && d.closest('div[style*="flex"]'));
        if (!el) return null;
        el.dataset.qa = 'binlist';
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height, can: el.scrollHeight - el.clientHeight };
      });
      if (s.ok(!!list, 'lista de la caja')) {
        const coins0 = await s.ev(() => window.__apolis.game().shippingBin.serialize().pendingCoins);
        // Deslizar empezando encima de un botón no debe vender nada.
        await s.swipe(list.x + list.w - 40, list.y + list.h - 30, list.x + list.w - 40, list.y + 20, 12);
        await sleep(500);
        const sc = await s.ev(() => document.querySelector('[data-qa="binlist"]').scrollTop);
        if (list.can > 10) s.ok(sc > 10, 'la lista de la caja se desliza con el dedo', `${sc} de ${list.can}`);
        const coins1 = await s.ev(() => window.__apolis.game().shippingBin.serialize().pendingCoins);
        s.ok(coins1 === coins0, 'deslizar no vende sin querer', `${coins0} a ${coins1}`);
        // El primer +1 que se vea entero dentro de la lista.
        await s.ev(() => {
          const list = document.querySelector('[data-qa="binlist"]').getBoundingClientRect();
          const b = [...document.querySelectorAll('[data-qa="binlist"] button')].find((x) => {
            const r = x.getBoundingClientRect();
            return x.textContent === '+1' && r.top >= list.top && r.bottom <= list.bottom;
          });
          if (b) b.dataset.qa = 'sell1';
        });
        await s.tap('[data-qa="sell1"]', 'vender +1');
        await sleep(400);
        const coins2 = await s.ev(() => window.__apolis.game().shippingBin.serialize().pendingCoins);
        s.ok(coins2 > coins1, 'vender con el dedo', `${coins1} a ${coins2}`);
        await s.snap('caja_vendido');
        // Al día siguiente llegan las monedas.
        const before = await s.inv('coins');
        await s.ev(() => window.__apolis.game().shippingBin.onNewDay());
        s.ok((await s.inv('coins')) === before + coins2, 'las monedas de la caja llegan al día siguiente');
      }
      await s.tap('button:text-is("Cerrar")', 'cerrar caja');
      await sleep(300);
      s.ok(!(await s.ev(() => window.__apolis.game().shippingBin.isOpen)), 'la caja se cierra');
    }
    await s.worldOk('la caja de venta');
  }
};
