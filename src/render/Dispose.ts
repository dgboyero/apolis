import * as THREE from 'three';

// Libera la memoria de vídeo de un objeto que ya no se va a usar: geometrías y materiales de
// todas sus mallas. Solo para objetos cuyas geometrías y materiales no comparte nadie más.
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.geometry) return;
    m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) mat?.dispose();
  });
}
