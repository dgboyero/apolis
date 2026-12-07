// Varios dedos a la vez por CDP: cada evento lleva todos los dedos que siguen apoyados,
// como en una pantalla de verdad (joystick con un dedo y botón con otro).
module.exports = function dedos(s) {
  const down = new Map();
  const list = () => [...down.entries()].map(([id, p]) => ({ x: p.x, y: p.y, id }));
  return {
    async down(id, x, y) {
      down.set(id, { x, y });
      await s.touch('touchStart', list());
    },
    async move(id, x, y) {
      if (!down.has(id)) return this.down(id, x, y);
      down.set(id, { x, y });
      await s.touch('touchMove', list());
    },
    async up(id) {
      if (!down.has(id)) return;
      down.delete(id);
      // CDP no sabe soltar un solo dedo (touchEnd va sin puntos y touchMove con menos puntos no suelta):
      // se levantan todos y se vuelven a apoyar al instante los que seguían, como un niño que recoloca el pulgar.
      await s.touch('touchEnd', []);
      if (down.size > 0) await s.touch('touchStart', list());
    },
    async upAll() {
      if (down.size === 0) return;
      down.clear();
      await s.touch('touchEnd', []);
    },
    isDown: (id) => down.has(id),
  };
};
