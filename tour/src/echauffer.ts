// Avant de jouer, on dessine une fois tout ce qui est caché ou hors du champ : la carte graphique prépare chaque matériau à
// sa première apparition, et ça lui prend de 50 à 300 ms. Sans ça, le jeu se fige en plein combat au premier bouclier
// qui vole, au premier membre arraché, à la première tour gelée...
import * as THREE from 'three/webgpu';

/** Dessine (`rendre`) avec tout de visible, puis remet tout comme avant. À appeler juste avant la vraie image : elle la recouvre. */
export function echauffer(scenes: THREE.Object3D[], rendre: () => void): number {
  const avant: (() => void)[] = [];
  let n = 0;
  // Les lumières éteintes le restent, même celles d'un groupe caché : une de plus, et tous les matériaux seraient à refaire
  const eteindre = (o: THREE.Object3D, vu: boolean): void => {
    const la = vu && o.visible;
    if ((o as THREE.Light).isLight && !la && o.visible) {
      o.visible = false;
      avant.push(() => (o.visible = true));
    }
    for (const e of o.children) eteindre(e, la);
  };
  for (const s of scenes) eteindre(s, true);
  for (const s of scenes)
    s.traverse((o) => {
      const { visible } = o;
      if (!visible && !(o as THREE.Light).isLight) {
        avant.push(() => (o.visible = false));
        o.visible = true;
      }
      const m = o as THREE.InstancedMesh;
      if (!m.isMesh) return;
      n++;
      const { frustumCulled, count } = m;
      if (!visible || frustumCulled || count === 0)
        avant.push(() => {
          m.frustumCulled = frustumCulled;
          if (count === 0) m.count = 0;
        });
      m.frustumCulled = false;
      if (m.isInstancedMesh && count === 0) m.count = 1;
    });
  try {
    rendre();
  } finally {
    for (const f of avant) f();
  }
  return n;
}
