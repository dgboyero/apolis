// Pruebas de las reglas de Firestore y Realtime Database contra los emuladores (no toca el proyecto real).
// Se lanza con npm run test:rules (tests/rules/run.cjs arranca los emuladores en puertos +400 y los para al acabar).
import { initializeApp, deleteApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential } from 'firebase/auth';
import {
  Bytes, connectFirestoreEmulator, deleteDoc, doc, getDoc, getFirestore, runTransaction, setDoc, terminate, writeBatch,
} from 'firebase/firestore';
import {
  connectDatabaseEmulator, getDatabase, get, goOffline, push, ref, remove, runTransaction as rtdbTransaction,
  serverTimestamp, set, update,
} from 'firebase/database';

const PLUS = Number(process.env.APOLIS_EMU_PLUS ?? 400);
const FS_PORT = 8085 + PLUS;
const DB_PORT = 9000 + PLUS;
const AUTH_PORT = 9099 + PLUS;
const PROJECT = 'apolis-7147b';
const NS = 'apolis-7147b-default-rtdb';
const config = {
  apiKey: 'fake-api-key',
  authDomain: `${PROJECT}.firebaseapp.com`,
  databaseURL: `https://${NS}.europe-west1.firebasedatabase.app`,
  projectId: PROJECT,
  appId: '1:1:web:1',
};

// Cuentas de prueba (dominio reservado .test, ningún correo real).
const FAMILY = ['familia1@example.test', 'familia2@example.test'];
const OUTSIDER = 'fuera@example.test';
// Administrador (como papá): el primero de la familia. El segundo es un niño.
const ADMIN = FAMILY[0];

let failures = 0;
let passes = 0;
async function expectOk(what, fn) {
  try {
    await fn();
    passes++;
    console.log(`  OK   ${what}`);
  } catch (error) {
    failures++;
    console.log(`  MAL  ${what} (debía dejar): ${String(error?.code ?? error?.message ?? error).slice(0, 160)}`);
  }
}
async function expectDenied(what, fn) {
  try {
    await fn();
    failures++;
    console.log(`  MAL  ${what} (debía negar y dejó)`);
  } catch (error) {
    const text = String(error?.code ?? '') + ' ' + String(error?.message ?? error);
    if (/permission|PERMISSION_DENIED/i.test(text)) {
      passes++;
      console.log(`  OK   ${what} (negado)`);
    } else {
      failures++;
      console.log(`  MAL  ${what} (error que no es de permisos): ${text.slice(0, 160)}`);
    }
  }
}

// Datos iniciales con permisos de administrador del emulador.
async function seed() {
  for (const email of FAMILY) {
    const res = await fetch(`http://127.0.0.1:${FS_PORT}/v1/projects/${PROJECT}/databases/(default)/documents/allowed?documentId=${encodeURIComponent(email)}`,
      { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: {} }) });
    if (!res.ok) throw new Error(`seed firestore ${res.status} ${await res.text()}`);
    const key = email.replace(/\./g, ',');
    const r2 = await fetch(`http://127.0.0.1:${DB_PORT}/allowed/${encodeURIComponent(key)}.json?ns=${NS}`,
      { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: 'true' });
    if (!r2.ok) throw new Error(`seed rtdb ${r2.status} ${await r2.text()}`);
  }
  const r3 = await fetch(`http://127.0.0.1:${DB_PORT}/admins/${encodeURIComponent(ADMIN.replace(/\./g, ','))}.json?ns=${NS}`,
    { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: 'true' });
  if (!r3.ok) throw new Error(`seed rtdb admins ${r3.status}`);
  const ra = await fetch(`http://127.0.0.1:${FS_PORT}/v1/projects/${PROJECT}/databases/(default)/documents/admins?documentId=${encodeURIComponent(ADMIN)}`,
    { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: {} }) });
  if (!ra.ok) throw new Error(`seed admins ${ra.status} ${await ra.text()}`);
  const res = await fetch(`http://127.0.0.1:${FS_PORT}/v1/projects/${PROJECT}/databases/(default)/documents/families/familia/config?documentId=main`,
    { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { barrioKey: { stringValue: 'x'.repeat(44) } } }) });
  if (!res.ok) throw new Error(`seed config ${res.status}`);
}

async function ownerPut(path, value) {
  const res = await fetch(`http://127.0.0.1:${DB_PORT}/${path}.json?ns=${NS}`,
    { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify(value) });
  if (!res.ok) throw new Error(`ownerPut ${res.status}`);
}

const apps = [];
async function client(name, email, verified = true) {
  const app = initializeApp(config, name);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://127.0.0.1:${AUTH_PORT}`, { disableWarnings: true });
  const fs = getFirestore(app);
  connectFirestoreEmulator(fs, '127.0.0.1', FS_PORT);
  const db = getDatabase(app);
  connectDatabaseEmulator(db, '127.0.0.1', DB_PORT);
  let uid = null;
  if (email) {
    const token = JSON.stringify({ sub: `sub-${name}`, email, email_verified: verified });
    const cred = await signInWithCredential(auth, GoogleAuthProvider.credential(token));
    uid = cred.user.uid;
  }
  return { fs, db, uid, app };
}

const bytes = (n) => Bytes.fromUint8Array(new Uint8Array(n).fill(7));

async function main() {
  await seed();
  const anon = await client('anon', null);
  const out = await client('out', OUTSIDER);
  const unverified = await client('unv', FAMILY[1], false);
  const a = await client('a', FAMILY[0]);
  const b = await client('b', FAMILY[1]);
  const world = (c) => doc(c.fs, 'families', 'familia', 'world', 'main');

  console.log('Firestore');
  await expectDenied('sin cuenta lee el mundo de la familia', () => getDoc(world(anon)));
  await expectDenied('cuenta no permitida lee el mundo', () => getDoc(world(out)));
  await expectDenied('cuenta no permitida lee la configuración', () => getDoc(doc(out.fs, 'families', 'familia', 'config', 'main')));
  await expectDenied('correo sin verificar lee el mundo', () => getDoc(world(unverified)));
  await expectOk('familia lee la configuración', () => getDoc(doc(a.fs, 'families', 'familia', 'config', 'main')));
  await expectDenied('familia cambia la configuración (clave de Mi barrio)', () => setDoc(doc(a.fs, 'families', 'familia', 'config', 'main'), { barrioKey: 'y' }));

  // Como FamilyCloud.writeWorld: transacción con trozos y meta.
  const writeWorld = (c, expect, epoch, rev, size = 1000) => runTransaction(c.fs, async (tx) => {
    const cur = (await tx.get(world(c))).data();
    if ((cur?.epoch ?? 0) !== expect) throw new Error('Época distinta');
    if (rev !== null && (cur?.rev ?? 0) !== rev) throw new Error('rev');
    const next = (cur?.rev ?? 0) + 1;
    const parts = Math.max(1, Math.ceil(size / 900000));
    for (let i = 0; i < parts; i++) tx.set(doc(world(c), 'parts', String(i)), { b: bytes(Math.min(900000, size - i * 900000)) });
    for (let i = parts; i < (cur?.parts ?? 0); i++) tx.delete(doc(world(c), 'parts', String(i)));
    tx.set(world(c), { v: 1, epoch, seed: 123, updatedAt: Date.now(), parts, size, by: 'Hugo', rev: next });
  });
  await expectOk('familia crea el mundo (como el primer anfitrión)', () => writeWorld(a, 0, 1, null));
  await expectOk('otro de la familia guarda el mundo (relevo)', () => writeWorld(b, 1, 1, 1, 1_000_000));
  await expectOk('se guarda más pequeño y se borran trozos sobrantes', () => writeWorld(a, 1, 1, 2, 500));
  await expectDenied('un niño (no administrador) reinicia el mundo', () => writeWorld(b, 1, 2, null));
  await expectOk('administrador reinicia: época nueva', () => writeWorld(a, 1, 2, null));
  await expectOk('un niño guarda el mundo de la época nueva', async () => {
    const cur = (await getDoc(world(b))).data();
    await writeWorld(b, 2, 2, cur.rev);
  });
  await expectDenied('un niño sube la época con setDoc', async () => {
    const cur = (await getDoc(world(b))).data();
    await setDoc(world(b), { ...cur, epoch: cur.epoch + 1, rev: cur.rev + 1 });
  });
  await expectDenied('mundo con rev que salta', () => setDoc(world(a), { v: 1, epoch: 2, seed: 1, updatedAt: 1, parts: 1, size: 10, by: 'x', rev: 99 }));
  await expectDenied('mundo con época que salta', async () => {
    const cur = (await getDoc(world(a))).data();
    await setDoc(world(a), { ...cur, epoch: cur.epoch + 5, rev: cur.rev + 1 });
  });
  await expectDenied('mundo con campo extra', async () => {
    const cur = (await getDoc(world(a))).data();
    await setDoc(world(a), { ...cur, rev: cur.rev + 1, evil: true });
  });
  await expectDenied('mundo con 50 trozos', async () => {
    const cur = (await getDoc(world(a))).data();
    await setDoc(world(a), { ...cur, rev: cur.rev + 1, parts: 50 });
  });
  await expectDenied('borrar el mundo', () => deleteDoc(world(a)));
  await expectDenied('trozo de más de 900 KB', () => setDoc(doc(world(a), 'parts', '0'), { b: bytes(900001) }));
  await expectDenied('trozo con texto en vez de bytes', () => setDoc(doc(world(a), 'parts', '0'), { b: 'hola' }));
  await expectDenied('trozo con nombre raro', () => setDoc(doc(world(a), 'parts', 'zz'), { b: bytes(10) }));
  await expectDenied('cuenta no permitida escribe un trozo', () => setDoc(doc(world(out), 'parts', '0'), { b: bytes(10) }));
  await expectDenied('trozo con cero delante', () => setDoc(doc(world(a), 'parts', '01'), { b: bytes(10) }));
  await expectDenied('un niño cambia un trozo fuera del guardado', () => setDoc(doc(world(b), 'parts', '0'), { b: bytes(10) }));
  await expectDenied('un niño borra un trozo fuera del guardado', () => deleteDoc(doc(world(b), 'parts', '0')));
  await expectDenied('un niño guarda la cabecera sin los trozos', async () => {
    const cur = (await getDoc(world(b))).data();
    await setDoc(world(b), { ...cur, rev: cur.rev + 1, parts: 3, size: 2000000 });
  });
  await expectDenied('guardado con un trozo de más allá de los que dice la cabecera', () => runTransaction(b.fs, async (tx) => {
    const cur = (await tx.get(world(b))).data();
    tx.set(doc(world(b), 'parts', '0'), { b: bytes(10) });
    tx.set(doc(world(b), 'parts', '5'), { b: bytes(10) });
    tx.set(world(b), { ...cur, rev: cur.rev + 1, parts: 1, size: 10 });
  }));
  await expectOk('administrador arregla un trozo a mano', async () => {
    const cur = (await getDoc(world(a))).data();
    const last = String(cur.parts - 1);
    const old = (await getDoc(doc(world(a), 'parts', last))).data();
    await setDoc(doc(world(a), 'parts', last), old);
  });

  // Copias como writeBackup y prune.
  const backupId = (c, t = Date.now()) => `${String(t).padStart(15, '0')}-${c.uid.slice(0, 6)}`;
  const backup = (c, id, kind = 'auto', t = Number(id.split('-')[0])) => {
    const base = doc(c.fs, 'families', 'familia', 'backups', id);
    const batch = writeBatch(c.fs);
    batch.set(doc(base, 'parts', '0'), { b: bytes(100) });
    batch.set(base, { t, kind, by: '', epoch: 1, seed: 1, parts: 1, size: 100 });
    return batch.commit();
  };
  const bid = backupId(a);
  await expectOk('familia crea una copia', () => backup(a, bid));
  await expectOk('familia lee una copia', () => getDoc(doc(b.fs, 'families', 'familia', 'backups', bid)));
  await expectDenied('reescribir una copia', () => setDoc(doc(b.fs, 'families', 'familia', 'backups', bid), { t: 1, kind: 'auto', by: '', epoch: 1, seed: 1, parts: 1, size: 1 }));
  await expectDenied('reescribir el trozo de una copia', () => setDoc(doc(b.fs, 'families', 'familia', 'backups', bid, 'parts', '0'), { b: bytes(5) }));
  await expectDenied('copia con tipo inventado', () => backup(a, backupId(a, Date.now() + 1), 'evil'));
  await expectDenied('copia con fecha antigua (para que la limpieza borre las buenas)', () => backup(b, backupId(b, Date.now() - 86400000)));
  await expectDenied('copia con fecha que no coincide con su id', () => backup(b, backupId(b, Date.now() + 3), 'auto', Date.now() - 86400000));
  await expectDenied('trozo suelto en una copia ya hecha', () => setDoc(doc(b.fs, 'families', 'familia', 'backups', bid, 'parts', '1'), { b: bytes(5) }));
  const prune = (c) => {
    const batch = writeBatch(c.fs);
    batch.delete(doc(c.fs, 'families', 'familia', 'backups', bid, 'parts', '0'));
    batch.delete(doc(c.fs, 'families', 'familia', 'backups', bid));
    return batch.commit();
  };
  await expectDenied('un niño borra copias (limpieza)', () => prune(b));
  await expectDenied('un niño borra solo el trozo de una copia', () => deleteDoc(doc(b.fs, 'families', 'familia', 'backups', bid, 'parts', '0')));
  await expectOk('niño: crea su copia diaria aunque no pueda limpiar', () => backup(b, backupId(b, Date.now() + 2)));
  await expectOk('administrador limpia copias viejas (prune)', () => prune(a));
  await expectOk('administrador mira si lo es (admins/su correo)', async () => {
    const snap = await getDoc(doc(a.fs, 'admins', ADMIN));
    if (!snap.exists()) throw new Error('no aparece como administrador');
  });
  await expectOk('un niño mira si es administrador (no lo es)', async () => {
    const snap = await getDoc(doc(b.fs, 'admins', FAMILY[1]));
    if (snap.exists()) throw new Error('aparece como administrador');
  });
  await expectDenied('un niño lee el documento de administrador de otro', () => getDoc(doc(b.fs, 'admins', ADMIN)));
  await expectDenied('un niño se hace administrador', () => setDoc(doc(b.fs, 'admins', FAMILY[1]), {}));
  await expectDenied('cuenta no permitida mira si es administrador', () => getDoc(doc(out.fs, 'admins', OUTSIDER)));
  await expectDenied('otra colección dentro de la familia', () => setDoc(doc(a.fs, 'families', 'familia', 'otra', 'x'), { a: 1 }));

  await expectOk('perfil propio', () => setDoc(doc(a.fs, 'users', a.uid, 'family', 'main'), { inv: '{}', t: 1 }, { merge: true }));
  await expectDenied('leer el perfil de otro de la familia', () => getDoc(doc(b.fs, 'users', a.uid, 'family', 'main')));
  await expectDenied('escribir el perfil de otro', () => setDoc(doc(b.fs, 'users', a.uid, 'profile', 'main'), { nick: 'x' }));
  await expectOk('código de amigo propio', () => setDoc(doc(a.fs, 'codes', 'ABCDEF'), { uid: a.uid, nick: 'Hugo', t: 1 }));
  await expectDenied('código de amigo a nombre de otro', () => setDoc(doc(b.fs, 'codes', 'BCDEFG'), { uid: a.uid, nick: 'Hugo', t: 1 }));
  await expectDenied('código con apodo enorme', () => setDoc(doc(a.fs, 'codes', 'ABCDEF'), { uid: a.uid, nick: 'x'.repeat(500), t: 1 }));
  await expectDenied('leer la lista de permitidos', () => getDoc(doc(a.fs, 'allowed', FAMILY[0])));

  console.log('Realtime Database');
  await expectDenied('sin cuenta lee la familia', () => get(ref(anon.db, 'family')));
  await expectDenied('cuenta no permitida lee las salas', () => get(ref(out.db, 'rooms/FAMI')));
  await expectDenied('cuenta no permitida escribe presencia', () => set(ref(out.db, `presence/${out.uid}`), { nick: 'x', t: 1 }));
  await expectOk('presencia propia (Online.setRoom)', () => set(ref(a.db, `presence/${a.uid}`), { nick: 'Hugo', room: 'FAMI', t: serverTimestamp() }));
  await expectDenied('presencia con campo extra', () => set(ref(a.db, `presence/${a.uid}`), { nick: 'Hugo', t: 1, x: 'y' }));
  await expectDenied('presencia con apodo enorme', () => set(ref(a.db, `presence/${a.uid}`), { nick: 'x'.repeat(300), t: 1 }));
  await expectDenied('presencia de otro', () => set(ref(b.db, `presence/${a.uid}`), { nick: 'Hugo', t: 1 }));
  await expectOk('miembro de la familia', () => set(ref(a.db, `family/members/${a.uid}`), { nick: 'Hugo', t: serverTimestamp() }));
  await expectOk('miembro de la familia (el otro)', () => set(ref(b.db, `family/members/${b.uid}`), { nick: 'Iker', t: serverTimestamp() }));

  // Sala como FirePeer.claim y el latido.
  const claim = (c, code) => rtdbTransaction(ref(c.db, `rooms/${code}/host`), (cur) => {
    if (cur?.uid && cur.uid !== c.uid) return undefined;
    return { uid: c.uid, nick: 'Hugo', t: Date.now(), ...(cur?.b !== undefined ? { b: cur.b } : {}) };
  }).then((r) => { if (!r.committed) throw new Error('no committed'); });
  await expectOk('reservar la sala FAMI', () => claim(a, 'FAMI'));
  await expectOk('latido del anfitrión', () => set(ref(a.db, 'rooms/FAMI/host/b'), serverTimestamp()));
  await expectDenied('otro borra la sala con anfitrión vivo', () => set(ref(b.db, 'rooms/FAMI/host'), null));
  await expectDenied('otro se pone de anfitrión en sala ajena', () => set(ref(b.db, 'rooms/FAMI/host'), { uid: b.uid, nick: 'x', t: 1 }));
  await expectDenied('sala con código en minúsculas', () => set(ref(a.db, 'rooms/fami/host'), { uid: a.uid, nick: 'x', t: 1 }));
  await expectDenied('anfitrión con hora en el futuro', () => set(ref(a.db, 'rooms/FAMC/host'), { uid: a.uid, nick: 'x', t: Date.now() + 3600000 }));
  await expectDenied('latido en el futuro', () => set(ref(a.db, 'rooms/FAMI/host/b'), Date.now() + 3600000));
  await expectDenied('señal en una sala sin anfitrión', () => set(ref(b.db, `rooms/FAMD/sig/${a.uid}/${b.uid}`), { n: 'x', t: serverTimestamp() }));
  await expectDenied('señal a alguien que no es el anfitrión', () => set(ref(b.db, `rooms/FAMI/sig/${out.uid ?? 'otro'}/${b.uid}`), { n: 'x', t: serverTimestamp() }));
  // Invitado b: señales y relé.
  await expectOk('invitado abre su señal', () => set(ref(b.db, `rooms/FAMI/sig/${a.uid}/${b.uid}`), { n: 'abc123', t: serverTimestamp() }));
  await expectOk('invitado manda oferta y candidato', async () => {
    await update(ref(b.db, `rooms/FAMI/sig/${a.uid}/${b.uid}`), { offer: 'v=0 sdp' });
    await set(ref(b.db, `rooms/FAMI/sig/${a.uid}/${b.uid}/c/0`), JSON.stringify({ candidate: 'x' }));
    await update(ref(b.db, `rooms/FAMI/sig/${a.uid}/${b.uid}`), { relay: 'abc123' });
  });
  await expectDenied('señal con campo extra', () => update(ref(b.db, `rooms/FAMI/sig/${a.uid}/${b.uid}`), { evil: 'x' }));
  await expectDenied('candidato 31 (como mucho 30 por conexión)', () => set(ref(b.db, `rooms/FAMI/sig/${a.uid}/${b.uid}/c/31`), 'x'));
  await expectDenied('candidato con clave de push (sin tope)', () => push(ref(b.db, `rooms/FAMI/sig/${a.uid}/${b.uid}/c`), 'x'));
  await expectDenied('señal que es un texto suelto', () => set(ref(b.db, `rooms/FAMI/sig/${a.uid}/${b.uid}`), 'hola'));
  await expectDenied('señal a nombre de otro', () => set(ref(b.db, `rooms/FAMI/sig/${b.uid}/${a.uid}`), { n: 'x', t: 1 }));
  await expectOk('anfitrión responde', () => set(ref(a.db, `rooms/FAMI/sig/${b.uid}/${a.uid}`), { n: 'abc123', t: serverTimestamp(), answer: 'v=0' }));
  let msgKey = '';
  await expectOk('invitado manda un lote por el relé', async () => {
    const r = await push(ref(b.db, `rooms/FAMI/relay/${a.uid}/${b.uid}`), { n: 'abc123', d: ['{"t":"pos"}', '{"t":"block"}'] });
    msgKey = r.key;
  });
  await expectOk('lote grande (trozo del mundo de 64 KB en base64)', () => push(ref(b.db, `rooms/FAMI/relay/${a.uid}/${b.uid}`), { n: 'abc123', d: ['x'.repeat(90000)] }));
  await expectDenied('lote con mensaje enorme', () => push(ref(b.db, `rooms/FAMI/relay/${a.uid}/${b.uid}`), { n: 'abc123', d: ['x'.repeat(250000)] }));
  await expectDenied('lote sin nonce', () => push(ref(b.db, `rooms/FAMI/relay/${a.uid}/${b.uid}`), { d: ['x'] }));
  await expectDenied('lote con más de 1000 mensajes', () => push(ref(b.db, `rooms/FAMI/relay/${a.uid}/${b.uid}`), { n: 'x', d: { 1000: 'x' } }));
  await expectDenied('lote con d de texto suelto', () => push(ref(b.db, `rooms/FAMI/relay/${a.uid}/${b.uid}`), { n: 'x', d: 'x' }));
  await expectDenied('anfitrión escribe en el buzón de otro como si fuera el invitado', () => push(ref(a.db, `rooms/FAMI/relay/${a.uid}/${b.uid}`), { n: 'x', d: ['x'] }));
  await expectDenied('anfitrión cambia la señal del invitado', () => update(ref(a.db, `rooms/FAMI/sig/${a.uid}/${b.uid}`), { offer: 'falsa' }));
  await expectDenied('anfitrión escribe en toda la sala de golpe', () => set(ref(a.db, 'rooms/FAMI'), { host: { uid: a.uid, nick: 'x', t: Date.now() } }));
  await expectDenied('invitado borra todas las señales de la sala', () => remove(ref(b.db, 'rooms/FAMI/sig')));
  await expectDenied('invitado manda un lote a nombre de otro', () => push(ref(b.db, `rooms/FAMI/relay/${a.uid}/${a.uid}`), { n: 'x', d: ['x'] }));
  await expectOk('anfitrión borra el lote leído', () => remove(ref(a.db, `rooms/FAMI/relay/${a.uid}/${b.uid}/${msgKey}`)));
  await expectOk('invitado vacía su buzón (clearInbox)', () => remove(ref(b.db, `rooms/FAMI/relay/${b.uid}/${a.uid}`)));
  await expectOk('anfitrión borra la señal del invitado', () => remove(ref(a.db, `rooms/FAMI/sig/${a.uid}/${b.uid}`)));
  // Sala con anfitrión que dejó de latir hace rato: otro la libera (FamilyOnline.freeStaleRoom).
  await ownerPut('rooms/FAMB/host', { uid: 'viejo', nick: 'x', t: 1, b: Date.now() - 60000 });
  await expectOk('liberar sala con anfitrión que no late', () => rtdbTransaction(ref(b.db, 'rooms/FAMB/host'), (cur) => {
    if (!cur?.uid) return null;
    return null;
  }).then((r) => { if (!r.committed) throw new Error('no committed'); }));
  await expectOk('reservar la sala liberada', () => claim(b, 'FAMB'));
  // Anfitrión sin latido (se cortó antes del primero): se libera cuando su hora es vieja.
  await ownerPut('rooms/FAME/host', { uid: 'viejo', nick: 'x', t: Date.now() - 120000 });
  await expectOk('liberar sala sin latido y con hora vieja', () => remove(ref(b.db, 'rooms/FAME/host')));
  await ownerPut('rooms/FAMF/host', { uid: 'viejo', nick: 'x', t: Date.now() });
  await expectDenied('liberar sala sin latido pero recién reservada', () => remove(ref(b.db, 'rooms/FAMF/host')));
  await expectOk('anfitrión cierra su sala (FirePeer.destroy)', () => update(ref(a.db, 'rooms/FAMI'), { host: null, sig: null, relay: null }));

  await expectOk('relevo propio', () => set(ref(b.db, 'family/handover'), { uid: b.uid, t: Date.now() }));
  await expectDenied('relevo a nombre de otro', () => set(ref(b.db, 'family/handover'), { uid: a.uid, t: Date.now() }));
  await expectDenied('relevo con hora en el futuro', () => set(ref(b.db, 'family/handover'), { uid: b.uid, t: Date.now() + 3600000 }));
  await expectDenied('un niño manda el aviso de mundo nuevo', () => set(ref(b.db, 'family/reset'), { epoch: 2, by: 'Iker', kind: 'reset', t: serverTimestamp() }));
  await expectOk('administrador manda el aviso de mundo nuevo', () => set(ref(a.db, 'family/reset'), { epoch: 2, by: 'Hugo', kind: 'reset', t: serverTimestamp() }));
  await expectDenied('aviso con la misma época', () => set(ref(a.db, 'family/reset'), { epoch: 2, by: 'Hugo', kind: 'reset', t: serverTimestamp() }));
  await expectOk('aviso seguido con época nueva (reiniciar y recuperar)', () => set(ref(a.db, 'family/reset'), { epoch: 3, by: 'Hugo', kind: 'restore', t: serverTimestamp() }));
  await expectDenied('aviso con hora inventada', () => set(ref(a.db, 'family/reset'), { epoch: 4, by: 'Hugo', kind: 'reset', t: 1 }));
  await expectDenied('aviso con tipo inventado', () => set(ref(a.db, 'family/reset'), { epoch: 5, by: 'Hugo', kind: 'evil', t: serverTimestamp() }));
  await expectDenied('aviso con nombre enorme', () => set(ref(a.db, 'family/reset'), { epoch: 5, by: 'x'.repeat(500), kind: 'reset', t: serverTimestamp() }));
  await expectDenied('leer la lista de administradores', () => get(ref(a.db, 'admins')));
  await expectDenied('nodo inventado en la familia', () => set(ref(a.db, 'family/evil'), 1));
  await expectDenied('nodo inventado en la raíz', () => set(ref(a.db, 'evil'), 1));
  await expectDenied('leer la lista de permitidos', () => get(ref(a.db, 'allowed')));

  for (const c of [anon, out, unverified, a, b]) {
    goOffline(c.db);
    await terminate(c.fs).catch(() => {});
  }
  await Promise.all(apps.map((x) => deleteApp(x).catch(() => {})));
  console.log(`\nReglas: ${passes} bien, ${failures} mal`);
  process.exit(failures ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(2);
});
