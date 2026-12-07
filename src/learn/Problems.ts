// Retos de matemáticas de primaria (currículo de España, de 2º a 6º).
// Cada problema trae su respuesta (siempre un número entero), una pista y una explicación corta.
// El nivel va de 1 a 12: 3º empieza en 3, 4º en 5 y 5º en 7. Sube y baja según cómo vaya.

export type Topic = 'suma' | 'resta' | 'tablas' | 'division' | 'problema' | 'dinero' | 'fraccion' | 'geometria';

export const TOPICS: Array<{ id: Topic; name: string; emoji: string; from: number }> = [
  { id: 'suma', name: 'Sumas', emoji: '➕', from: 1 },
  { id: 'resta', name: 'Restas', emoji: '➖', from: 1 },
  { id: 'tablas', name: 'Tablas', emoji: '✖️', from: 1 },
  { id: 'division', name: 'Divisiones', emoji: '➗', from: 3 },
  { id: 'problema', name: 'Problemas', emoji: '🥕', from: 1 },
  { id: 'dinero', name: 'Dinero', emoji: '🪙', from: 1 },
  { id: 'fraccion', name: 'Fracciones', emoji: '🍕', from: 4 },
  { id: 'geometria', name: 'Huertos', emoji: '🟩', from: 3 },
];

export interface Problem {
  topic: Topic;
  text: string;
  answer: number;
  hint: string;
  explain: string;
  visual?: string; // HTML sencillo (cuadrícula, barra de fracción, monedas)
  unit?: string; // lo que se escribe detrás de la respuesta
}

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 12;

// Curso escolar a nivel de partida.
export const GRADES: Array<{ grade: number; label: string; ages: string; level: number }> = [
  { grade: 2, label: '2º', ages: '7 u 8 años', level: 2 },
  { grade: 3, label: '3º', ages: '8 o 9 años', level: 3 },
  { grade: 4, label: '4º', ages: '9 o 10 años', level: 5 },
  { grade: 5, label: '5º', ages: '10 u 11 años', level: 7 },
  { grade: 6, label: '6º', ages: '11 o 12 años', level: 9 },
];

const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
const fmt = (n: number) => (Math.abs(n) >= 10000 ? n.toLocaleString('es-ES') : String(n));
const num = (digits: number) => rnd(10 ** (digits - 1), 10 ** digits - 1);

export function topicsFor(level: number): Topic[] {
  return TOPICS.filter((t) => level >= t.from).map((t) => t.id);
}

export function makeProblem(level: number, topic?: Topic): Problem {
  const l = Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, Math.round(level)));
  const t = topic && topicsFor(l).includes(topic) ? topic : topic ?? pickTopic(l);
  switch (t) {
    case 'suma': return addition(l);
    case 'resta': return subtraction(l);
    case 'tablas': return multiplication(l);
    case 'division': return division(Math.max(3, l));
    case 'problema': return wordProblem(l);
    case 'dinero': return money(l);
    case 'fraccion': return fraction(Math.max(4, l));
    default: return geometry(Math.max(3, l));
  }
}

// Mezcla con más peso para lo básico en niveles bajos y para problemas en los altos.
function pickTopic(level: number): Topic {
  const weights: Partial<Record<Topic, number>> = {
    suma: level < 6 ? 3 : 1.5, resta: level < 6 ? 3 : 1.5, tablas: 3, division: 2,
    problema: 3, dinero: 2, fraccion: 1.5, geometria: 1.5,
  };
  const list = topicsFor(level);
  const total = list.reduce((s, t) => s + (weights[t] ?? 1), 0);
  let r = Math.random() * total;
  for (const t of list) if ((r -= weights[t] ?? 1) < 0) return t;
  return list[0];
}

// Sumas y restas: las cifras crecen con el nivel y casi siempre hay que llevar.
function sizes(level: number): [number, number] {
  if (level <= 1) return [2, 1];
  if (level <= 2) return [2, 2];
  if (level <= 3) return [3, 2];
  if (level <= 5) return [3, 3];
  if (level <= 7) return [4, 3];
  if (level <= 9) return [4, 4];
  return [5, 4];
}

function hasCarry(a: number, b: number): boolean {
  while (a > 0 || b > 0) {
    if ((a % 10) + (b % 10) >= 10) return true;
    a = Math.floor(a / 10);
    b = Math.floor(b / 10);
  }
  return false;
}

function hasBorrow(a: number, b: number): boolean {
  while (b > 0) {
    if (a % 10 < b % 10) return true;
    a = Math.floor(a / 10);
    b = Math.floor(b / 10);
  }
  return false;
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const PLACES = ['unidades', 'decenas', 'centenas', 'unidades de millar', 'decenas de millar'];

function explainAdd(a: number, b: number): string {
  const steps: string[] = [];
  let carry = 0, i = 0, x = a, y = b;
  while ((x > 0 || y > 0 || carry) && i < 3) {
    const s = (x % 10) + (y % 10) + carry;
    const extra = carry ? ` más 1 que te llevabas` : '';
    steps.push(`${PLACES[i]}: ${x % 10} + ${y % 10}${extra} = ${s}${s >= 10 ? `, pones ${s % 10} y te llevas 1` : ''}`);
    carry = s >= 10 ? 1 : 0;
    x = Math.floor(x / 10);
    y = Math.floor(y / 10);
    i++;
  }
  return `Se suma por columnas empezando por la derecha. ${steps.map(cap).join('. ')}${x > 0 || y > 0 ? '. Y así con las demás' : ''}. Total: ${fmt(a + b)}.`;
}

function explainSub(a: number, b: number): string {
  const steps: string[] = [];
  let carry = 0, i = 0, x = a, y = b;
  while (y > 0 || carry) {
    if (i >= 3) break;
    const top = x % 10, bottom = (y % 10) + carry;
    if (top < bottom) {
      steps.push(`${PLACES[i]}: ${top} no llega a ${bottom}, así que ${top + 10} − ${bottom} = ${top + 10 - bottom} y te llevas 1`);
      carry = 1;
    } else {
      steps.push(`${PLACES[i]}: ${top} − ${bottom} = ${top - bottom}`);
      carry = 0;
    }
    x = Math.floor(x / 10);
    y = Math.floor(y / 10);
    i++;
  }
  return `Se resta por columnas desde la derecha. ${steps.map(cap).join('. ')}. Resultado: ${fmt(a - b)}. Compruébalo: ${fmt(a - b)} + ${fmt(b)} = ${fmt(a)}.`;
}

function addition(level: number): Problem {
  const [da, db] = sizes(level);
  let a = 0, b = 0;
  for (let k = 0; k < 40; k++) {
    a = num(da);
    b = num(db);
    const carry = hasCarry(a, b);
    if (level <= 1 ? !carry : carry) break;
  }
  return {
    topic: 'suma', text: `${fmt(a)} + ${fmt(b)} = ?`, answer: a + b,
    hint: `Empieza por las unidades: ${a % 10} + ${b % 10}. Si pasa de 9, te llevas 1 a la siguiente columna.`,
    explain: explainAdd(a, b),
  };
}

function subtraction(level: number): Problem {
  const [da, db] = sizes(level);
  let a = 0, b = 0;
  for (let k = 0; k < 40; k++) {
    a = num(da);
    b = num(db);
    if (b >= a) continue;
    const borrow = hasBorrow(a, b);
    if (level <= 1 ? !borrow : borrow) break;
  }
  if (b >= a) [a, b] = [b + 10, a];
  return {
    topic: 'resta', text: `${fmt(a)} − ${fmt(b)} = ?`, answer: a - b,
    hint: `Empieza por las unidades: ${a % 10} − ${b % 10}. Si el de arriba es más pequeño, súmale 10 y te llevas 1.`,
    explain: explainSub(a, b),
  };
}

function multiplication(level: number): Problem {
  if (level <= 6) {
    const tables = level <= 1 ? [2, 5, 10] : level <= 2 ? [2, 3, 4, 5, 10] : [2, 3, 4, 5, 6, 7, 8, 9];
    const t = pick(tables), k = rnd(level <= 2 ? 1 : 2, 10);
    // A partir del nivel 5 a veces falta un factor: 7 × ? = 42.
    if (level >= 5 && Math.random() < 0.35) {
      return {
        topic: 'tablas', text: `${t} × ? = ${t * k}`, answer: k,
        hint: `Recita la tabla del ${t} hasta llegar a ${t * k}.`,
        explain: `${t} × ${k} = ${t * k}, así que falta el ${k}. También se puede dividir: ${t * k} : ${t} = ${k}.`,
      };
    }
    return {
      topic: 'tablas', text: `${t} × ${k} = ?`, answer: t * k,
      hint: `Es la tabla del ${t}. ${t} × ${k - 1} = ${t * (k - 1)}, súmale ${t} más.`,
      explain: `${t} × ${k} es sumar ${k} veces el ${t}: ${t * k}.${t === 9 ? ' Truco del 9: 10 veces menos 1 vez.' : ''}`,
    };
  }
  if (level <= 8) {
    const a = rnd(12, 98), b = rnd(3, 9);
    const tens = Math.floor(a / 10) * 10, units = a % 10;
    return {
      topic: 'tablas', text: `${a} × ${b} = ?`, answer: a * b,
      hint: `Parte el ${a} en ${tens} y ${units}. Multiplica cada parte por ${b} y suma.`,
      explain: `${tens} × ${b} = ${tens * b} y ${units} × ${b} = ${units * b}. Sumando: ${tens * b} + ${units * b} = ${a * b}.`,
    };
  }
  if (Math.random() < 0.5) {
    const a = rnd(102, 899), b = rnd(3, 9);
    return {
      topic: 'tablas', text: `${a} × ${b} = ?`, answer: a * b,
      hint: `Multiplica ${b} por las unidades, luego por las decenas y luego por las centenas, llevando lo que sobre.`,
      explain: `${Math.floor(a / 100) * 100} × ${b} = ${Math.floor(a / 100) * 100 * b}, ${(a % 100)} × ${b} = ${(a % 100) * b}. Juntos: ${a * b}.`,
    };
  }
  const a = rnd(11, 25), b = rnd(11, 19);
  return {
    topic: 'tablas', text: `${a} × ${b} = ?`, answer: a * b,
    hint: `Haz ${a} × ${b % 10} y ${a} × 10, y luego súmalos.`,
    explain: `${a} × 10 = ${a * 10} y ${a} × ${b % 10} = ${a * (b % 10)}. Total: ${a * 10} + ${a * (b % 10)} = ${a * b}.`,
  };
}

function division(level: number): Problem {
  let d: number, q: number;
  if (level <= 3) { d = rnd(2, 5); q = rnd(2, 10); }
  else if (level <= 4) { d = rnd(2, 9); q = rnd(2, 10); }
  else if (level <= 6) { d = rnd(2, 6); q = rnd(11, 25); }
  else if (level <= 8) { d = rnd(3, 9); q = rnd(21, 120); }
  else { d = rnd(11, 25); q = rnd(4, 30); }
  const n = d * q;
  const small = n <= 100 && d <= 9;
  return {
    topic: 'division', text: `${fmt(n)} : ${d} = ?`, answer: q,
    hint: small
      ? `Busca en la tabla del ${d} qué número da ${n}.`
      : `Prueba: ¿cuántas veces cabe el ${d} en ${n}? Empieza por las primeras cifras.`,
    explain: `${fmt(n)} : ${d} = ${q} porque ${q} × ${d} = ${fmt(n)}. Dividir es repartir en partes iguales.`,
  };
}

const THINGS = [
  { one: 'zanahoria', many: 'zanahorias', emoji: '🥕' },
  { one: 'huevo', many: 'huevos', emoji: '🥚' },
  { one: 'bloque de piedra', many: 'bloques de piedra', emoji: '🪨' },
  { one: 'fresa', many: 'fresas', emoji: '🍓' },
  { one: 'diamante', many: 'diamantes', emoji: '💎' },
  { one: 'calabaza', many: 'calabazas', emoji: '🎃' },
  { one: 'manzana', many: 'manzanas', emoji: '🍎' },
  { one: 'antorcha', many: 'antorchas', emoji: '🔥' },
];
const BOXES = [
  { one: 'cofre', many: 'cofres' },
  { one: 'cesta', many: 'cestas' },
  { one: 'caja', many: 'cajas' },
];
const WHO = ['David', 'Juncal', 'Hugo', 'Iker'];

function wordProblem(level: number): Problem {
  const thing = pick(THINGS), box = pick(BOXES), who = pick(WHO);
  const kinds = level <= 2 ? ['juntar', 'quitar', 'grupos'] : level <= 5 ? ['juntar', 'quitar', 'grupos', 'repartir'] : ['grupos', 'repartir', 'dosPasos', 'quitar'];
  const kind = pick(kinds);
  const big = level <= 2 ? 50 : level <= 5 ? 300 : 900;
  if (kind === 'juntar') {
    const a = rnd(8, big), b = rnd(8, big);
    return {
      topic: 'problema', unit: thing.many,
      text: `${who} tiene ${a} ${thing.many} ${thing.emoji} y encuentra ${b} más. ¿${cuantos(thing.many)} tiene ahora?`,
      answer: a + b,
      hint: 'Si encuentra más, tiene más. Es una suma.',
      explain: `Juntar es sumar: ${a} + ${b} = ${a + b}.`,
    };
  }
  if (kind === 'quitar') {
    const a = rnd(20, big), b = rnd(5, a - 3);
    return {
      topic: 'problema', unit: thing.many,
      text: `Tienes ${a} ${thing.many} ${thing.emoji}. Vendes ${b} en la caja de venta. ¿${cuantos(thing.many)} te quedan?`,
      answer: a - b,
      hint: 'Si vendes, te quedan menos. Es una resta.',
      explain: `Quitar es restar: ${a} − ${b} = ${a - b}.`,
    };
  }
  if (kind === 'grupos') {
    const n = rnd(2, level <= 2 ? 5 : 9), k = rnd(2, level <= 5 ? 10 : 25);
    return {
      topic: 'problema', unit: thing.many,
      text: `Hay ${n} ${box.many} y en cada ${box.one} hay ${k} ${thing.many} ${thing.emoji}. ¿${cuantos(thing.many)} hay en total?`,
      answer: n * k,
      hint: `Son ${n} grupos iguales de ${k}. Es una multiplicación.`,
      explain: `${n} ${box.many} con ${k} cada uno: ${n} × ${k} = ${n * k}.`,
    };
  }
  if (kind === 'repartir') {
    const n = rnd(2, 9), q = rnd(2, level <= 5 ? 10 : 30);
    return {
      topic: 'problema', unit: thing.many,
      text: `Tienes ${n * q} ${thing.many} ${thing.emoji} y ${gender(thing.many) === 'f' ? 'las' : 'los'} repartes en ${n} ${box.many} por igual. ¿${cuantos(thing.many)} van en cada ${box.one}?`,
      answer: q,
      hint: `Repartir en partes iguales es dividir: ${n * q} : ${n}.`,
      explain: `${n * q} : ${n} = ${q}, porque ${q} × ${n} = ${n * q}.`,
    };
  }
  // Dos pasos: compra y cambio.
  const price = rnd(3, 15), qty = rnd(2, 6);
  const pay = Math.ceil((price * qty + 1) / 10) * 10 + (Math.random() < 0.5 ? 10 : 0);
  return {
    topic: 'problema', unit: 'monedas',
    text: `En la tienda cada ${thing.one} ${thing.emoji} cuesta ${price} 🪙. Compras ${qty} y pagas con ${pay} 🪙. ¿Cuántas monedas te devuelven?`,
    answer: pay - price * qty,
    hint: `Primero cuánto cuesta todo: ${qty} × ${price}. Luego réstalo de ${pay}.`,
    explain: `Todo cuesta ${qty} × ${price} = ${price * qty}. Te devuelven ${pay} − ${price * qty} = ${pay - price * qty}.`,
  };
}

function cuantos(word: string): string {
  return gender(word) === 'f' ? 'Cuántas' : 'Cuántos';
}

function gender(word: string): 'f' | 'm' {
  return /^(zanahorias|fresas|calabazas|manzanas|antorchas)/.test(word) ? 'f' : 'm';
}

function coins(list: Array<[number, number]>, label = (v: number) => String(v)): string {
  return `<div class="learn-coins">${list.map(([v, n]) => Array.from({ length: n }, () => `<span class="learn-coin">${label(v)}</span>`).join('')).join('')}</div>`;
}

function money(level: number): Problem {
  if (level <= 2) {
    const twos = rnd(1, 5), ones = rnd(1, 5), fives = level === 2 ? rnd(0, 2) : 0;
    const total = twos * 2 + ones + fives * 5;
    return {
      topic: 'dinero', unit: 'monedas', visual: coins([[5, fives], [2, twos], [1, ones]]),
      text: '¿Cuánto dinero hay aquí? Cada moneda vale lo que pone.', answer: total,
      hint: 'Cuenta primero las monedas grandes y luego suma las pequeñas.',
      explain: `${fives ? `${fives} de 5 son ${fives * 5}, ` : ''}${twos} de 2 son ${twos * 2} y ${ones} de 1 son ${ones}. Total: ${total}.`,
    };
  }
  if (level <= 6) {
    const pay = level <= 4 ? pick([10, 20]) : pick([20, 50, 100]);
    const price = rnd(Math.ceil(pay / 4), pay - 1);
    return {
      topic: 'dinero', unit: 'monedas',
      text: `Una espada cuesta ${price} 🪙 y pagas con ${pay} 🪙. ¿Cuánto te devuelven?`, answer: pay - price,
      hint: `Cuenta desde ${price} hasta ${pay}. ¿Cuánto has subido?`,
      explain: `El cambio es lo que pagas menos lo que cuesta: ${pay} − ${price} = ${pay - price}.`,
    };
  }
  const kind = pick(['cents', 'count', 'change']);
  if (kind === 'cents') {
    const e = rnd(1, 4), c1 = pick([10, 20, 25, 50, 75]), c2 = pick([20, 30, 50, 80, 95]);
    return {
      topic: 'dinero', unit: 'céntimos',
      text: `Tienes ${e} € y ${c1} céntimos, y te dan ${c2} céntimos más. ¿Cuántos céntimos tienes en total?`,
      answer: e * 100 + c1 + c2,
      hint: 'Un euro son 100 céntimos. Pasa los euros a céntimos y suma.',
      explain: `${e} € son ${e * 100} céntimos. ${e * 100} + ${c1} + ${c2} = ${e * 100 + c1 + c2} céntimos.`,
    };
  }
  if (kind === 'count') {
    const c = pick([10, 20, 50]), e = rnd(1, 5);
    return {
      topic: 'dinero', unit: 'monedas', visual: coins([[c, 1]], (v) => `${v}c`),
      text: `¿Cuántas monedas de ${c} céntimos hacen falta para tener ${e} €?`, answer: (e * 100) / c,
      hint: `Un euro son 100 céntimos. ¿Cuántas de ${c} caben en 100?`,
      explain: `En 1 € caben ${100 / c} monedas de ${c}. Para ${e} €: ${100 / c} × ${e} = ${(e * 100) / c}.`,
    };
  }
  const price = rnd(105, 480), pay = Math.ceil(price / 100) * 100 + (Math.random() < 0.5 ? 0 : 100);
  return {
    topic: 'dinero', unit: 'céntimos',
    text: `Un pastel cuesta ${Math.floor(price / 100)} € y ${price % 100} céntimos. Pagas con ${pay / 100} €. ¿Cuántos céntimos te devuelven?`,
    answer: pay - price,
    hint: 'Pásalo todo a céntimos (1 € = 100 céntimos) y resta.',
    explain: `${pay / 100} € son ${pay} céntimos y el pastel ${price}. ${pay} − ${price} = ${pay - price} céntimos.`,
  };
}

function fractionBar(parts: number, filled: number): string {
  const cells = Array.from({ length: parts }, (_, i) => `<span class="${i < filled ? 'on' : ''}"></span>`).join('');
  return `<div class="learn-frac" style="grid-template-columns:repeat(${parts},1fr)">${cells}</div>`;
}

function fraction(level: number): Problem {
  const names: Record<number, string> = { 2: 'la mitad', 3: 'un tercio', 4: 'un cuarto', 5: 'un quinto', 10: 'un décimo' };
  const thing = pick(THINGS);
  if (level <= 5) {
    const d = pick([2, 3, 4]), q = rnd(2, 10);
    return {
      topic: 'fraccion', unit: thing.many, visual: fractionBar(d, 1),
      text: `¿Cuánto es ${names[d]} de ${d * q} ${thing.many} ${thing.emoji}?`, answer: q,
      hint: `${names[d][0].toUpperCase() + names[d].slice(1)} es repartir en ${d} partes iguales y quedarte una.`,
      explain: `${d * q} : ${d} = ${q}. Una de las ${d} partes son ${q}.`,
    };
  }
  if (level <= 7) {
    const d = pick([3, 4, 5]), n = rnd(2, d - 1), q = rnd(2, 10);
    return {
      topic: 'fraccion', unit: thing.many, visual: fractionBar(d, n),
      text: `¿Cuánto son ${n}/${d} de ${d * q} ${thing.many} ${thing.emoji}?`, answer: n * q,
      hint: `Primero divide entre ${d} para saber cuánto es 1/${d}. Luego multiplica por ${n}.`,
      explain: `1/${d} de ${d * q} es ${d * q} : ${d} = ${q}. Entonces ${n}/${d} son ${n} × ${q} = ${n * q}.`,
    };
  }
  if (Math.random() < 0.5) {
    const d = pick([2, 3, 4, 5, 6, 8]), k = rnd(2, 4), n = rnd(1, d - 1);
    return {
      topic: 'fraccion', visual: fractionBar(d, n),
      text: `Fracciones iguales: ${n}/${d} = ?/${d * k}`, answer: n * k,
      hint: `El de abajo se ha multiplicado por ${k}. Haz lo mismo con el de arriba.`,
      explain: `${d} × ${k} = ${d * k}, así que arriba también: ${n} × ${k} = ${n * k}. ${n}/${d} = ${n * k}/${d * k}.`,
    };
  }
  const d = pick([2, 3, 4, 5]), w = rnd(2, 6);
  return {
    topic: 'fraccion', unit: 'partes', visual: fractionBar(d, d),
    text: `Una tarta se corta en ${d} trozos iguales. ¿Cuántos trozos hay en ${w} tartas?`, answer: d * w,
    hint: `Cada tarta tiene ${d} trozos. Hay ${w} tartas.`,
    explain: `${w} × ${d} = ${d * w} trozos (o sea, ${d * w}/${d}).`,
  };
}

function grid(w: number, h: number): string {
  if (w > 10 || h > 8) return '';
  const cells = Array.from({ length: w * h }, () => '<span></span>').join('');
  return `<div class="learn-grid" style="grid-template-columns:repeat(${w},1fr);aspect-ratio:${w}/${h}">${cells}</div>`;
}

function geometry(level: number): Problem {
  const areaOk = level >= 5;
  const big = level >= 7;
  const w = rnd(2, big ? 12 : 7), h = rnd(2, big ? 9 : 5);
  if (level >= 9 && Math.random() < 0.3) {
    const s = rnd(3, 12);
    return {
      topic: 'geometria', unit: 'bloques',
      text: `Un huerto cuadrado ocupa ${s * s} bloques. ¿Cuántos bloques mide cada lado?`, answer: s,
      hint: 'En un cuadrado los dos lados son iguales. ¿Qué número por sí mismo da el área?',
      explain: `${s} × ${s} = ${s * s}, así que cada lado mide ${s}.`,
    };
  }
  if (areaOk && Math.random() < 0.5) {
    return {
      topic: 'geometria', unit: 'bloques', visual: grid(w, h),
      text: `Un huerto mide ${w} bloques de largo y ${h} de ancho. ¿Cuántos bloques de tierra tiene (su área)?`, answer: w * h,
      hint: `Son ${h} filas de ${w} bloques. Multiplica.`,
      explain: `Área = largo × ancho = ${w} × ${h} = ${w * h} bloques.`,
    };
  }
  return {
    topic: 'geometria', unit: 'bloques', visual: grid(w, h),
    text: `Quieres poner una valla alrededor de un huerto de ${w} por ${h} bloques. ¿Cuántos bloques de valla necesitas (su perímetro)?`,
    answer: 2 * (w + h),
    hint: 'El perímetro es sumar los cuatro lados: dos largos y dos anchos.',
    explain: `${w} + ${h} + ${w} + ${h} = ${2 * (w + h)}. Es lo mismo que 2 × (${w} + ${h}).`,
  };
}

// Cálculo del cambio en la tienda (para el descuento).
export function changeProblem(level: number): Problem {
  const pay = level <= 3 ? pick([10, 20]) : level <= 6 ? pick([20, 50]) : pick([50, 100]);
  const price = rnd(Math.ceil(pay / 3), pay - 1);
  return {
    topic: 'dinero', unit: 'monedas',
    text: `Algo de esta tienda cuesta ${price} 🪙 y pagas con ${pay} 🪙. ¿Cuánto te devuelven?`, answer: pay - price,
    hint: `Cuenta desde ${price} hasta llegar a ${pay}.`,
    explain: `El cambio es ${pay} − ${price} = ${pay - price}.`,
  };
}
