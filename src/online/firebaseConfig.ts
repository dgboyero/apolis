// Configuración pública del proyecto Firebase de Apolis (no es un secreto: la seguridad está en las reglas
// y en la lista de cuentas permitidas). Con null el juego funciona sin nada online.
export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  databaseURL: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export const firebaseConfig: FirebaseConfig | null = {
  apiKey: 'AIzaSyCyZbs30DhyAFis9wBq77opN_tC3qhHHI8',
  authDomain: 'apolis-7147b.firebaseapp.com',
  databaseURL: 'https://apolis-7147b-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'apolis-7147b',
  storageBucket: 'apolis-7147b.firebasestorage.app',
  messagingSenderId: '459496638092',
  appId: '1:459496638092:web:3a8ad5a2c80ac3e5961da9',
};
