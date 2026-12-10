// @ts-nocheck
// trineo visual (trineo-listones.glb): una instancia para el jugador local,
// colgada del cuerpo de la patinadora, y otra por cada jugador remoto de la
// sala. El GLB se carga una sola vez y se clona para cada trineo.
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { body } from './skater';

export type SledInstance = {
  root: T.Group;
  setVisible(v: boolean): void;
  getRails(out: number[][]): number[][] | null;
};

let source: T.Group | null = null,
  loading = false,
  wanted = false,
  local: SledInstance | null = null;
const pending: ((src: T.Group) => void)[] = [];

// puntos de contacto de los dos listones en coordenadas locales del trineo
const railLocal = [new T.Vector3(), new T.Vector3()],
  _railW = new T.Vector3();

// normaliza el modelo una sola vez: escala, apoyo en el hielo y contacto real
// de los listones (se escanean los vértices de la franja inferior y se toma la
// mediana de cada lado, no los bordes del bounding box)
function prepare(root: T.Group) {
  root.updateMatrixWorld(true);
  // el largo del trineo ronda el de la patinadora: se normaliza a ~2.2
  const size = new T.Box3().setFromObject(root).getSize(new T.Vector3());
  root.scale.setScalar(2.2 / Math.max(0.01, Math.max(size.x, size.z)));
  root.updateMatrixWorld(true);
  const bb = new T.Box3().setFromObject(root);
  const band = bb.min.y + 0.06,
    xsL: number[] = [],
    xsR: number[] = [],
    v = new T.Vector3();
  root.traverse((o: any) => {
    const pos = o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position;
    if (!pos) return;
    o.updateWorldMatrix(true, false);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (v.y > band) continue;
      (v.x < 0 ? xsL : xsR).push(v.x);
    }
  });
  const median = (arr: number[]) => {
    if (!arr.length) return null;
    arr.sort((a, b) => a - b);
    return arr[Math.floor(arr.length / 2)];
  };
  // los vértices quedaron escaneados en el espacio ya escalado; se guardan
  // en coordenadas locales sin escala para que matrixWorld no las escale dos veces.
  // el frente del trineo es +z (ahí van los agarres delanteros): el contacto
  // de las huellas va en el extremo trasero de los listones
  const s = root.scale.x || 1,
    tailZ = bb.min.z + 0.08,
    railL = median(xsL),
    railR = median(xsR);
  railLocal[0].set(
    (railL != null ? Math.min(railL, -0.05) : bb.min.x + 0.03) / s,
    bb.min.y / s,
    tailZ / s,
  );
  railLocal[1].set(
    (railR != null ? Math.max(railR, 0.05) : bb.max.x - 0.03) / s,
    bb.min.y / s,
    tailZ / s,
  );
  // apoyado en el hielo (y = 0 local) y centrado bajo la cadera
  root.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y + 0.02, -(bb.min.z + bb.max.z) / 2);
  root.traverse((o: any) => {
    if (o.isMesh) {
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
    }
  });
}

// carga perezosa del GLB original; los clones que se pidan antes de terminar
// se crean en cuanto llega
function ensureSource(cb: (src: T.Group) => void) {
  if (source) {
    cb(source);
    return;
  }
  pending.push(cb);
  if (loading) return;
  loading = true;
  new GLTFLoader().load('/trineo-listones.glb', (g) => {
    loading = false;
    const root = g.scene as T.Group;
    prepare(root);
    source = root;
    const waiters = pending.splice(0);
    for (const fn of waiters) fn(root);
  });
}

// instancia independiente del trineo, colgada del grupo que se indique
// (cuerpo local o avatar remoto)
export function createSledInstance(
  parent: T.Object3D,
  opts: { shadows?: boolean } = {},
): SledInstance {
  const holder = new T.Group();
  holder.visible = false;
  parent.add(holder);
  let root: T.Group | null = null;
  ensureSource((src) => {
    root = src.clone(true);
    root.visible = true;
    if (opts.shadows === false)
      root.traverse((o: any) => {
        if (o.isMesh) o.castShadow = o.receiveShadow = false;
      });
    holder.add(root);
  });
  return {
    root: holder,
    setVisible(v: boolean) {
      holder.visible = !!v;
    },
    getRails(out: number[][]) {
      if (!holder.visible || !root) return null;
      // el clon conserva el desplazamiento y la escala del modelo original
      root.updateWorldMatrix(true, false);
      for (let i = 0; i < 2; i++) {
        _railW.copy(railLocal[i]).applyMatrix4(root.matrixWorld);
        out[i][0] = _railW.x;
        out[i][1] = _railW.y;
        out[i][2] = _railW.z;
      }
      return out;
    },
  };
}

// trineo del jugador local
export function loadSled() {
  if (local) return;
  local = createSledInstance(body);
  local.setVisible(wanted);
}

export function setSledVisible(v: boolean) {
  wanted = !!v;
  if (local) local.setVisible(wanted);
}

// posiciones de mundo de ambos listones locales, para que las huellas caigan
// justo bajo ellos (equivalente a getRigBlades con las cuchillas de las botas)
export function getSledRails(out: number[][]) {
  return local ? local.getRails(out) : null;
}
