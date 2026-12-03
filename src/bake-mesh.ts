import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** 遠景用：入れ子の部品をすべて、材質ごとに1つの形へまとめる。 */
export function bakeTree(group:T.Object3D){
  group.updateMatrixWorld(true);
  const inverse=new T.Matrix4().copy(group.matrixWorld).invert();
  const batches=new Map<T.Material,T.BufferGeometry[]>();
  group.traverse(part=>{
    if(!(part instanceof T.Mesh))return;
    const geometry=part.geometry.index?part.geometry.toNonIndexed():part.geometry.clone();
    // 円（翼の膜）など法線・UV の構成が違う形も、位置と法線だけにそろえてまとめる。
    for(const name of Object.keys(geometry.attributes))if(name!=='position'&&name!=='normal')geometry.deleteAttribute(name);
    geometry.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse,part.matrixWorld));
    const material=part.material as T.Material;
    const batch=batches.get(material);
    if(batch)batch.push(geometry);else batches.set(material,[geometry]);
  });
  group.clear();
  return Array.from(batches,([material,parts])=>{
    const geometry=mergeGeometries(parts)??parts[0];
    parts.forEach(part=>{if(part!==geometry)part.dispose();});
    group.add(new T.Mesh(geometry,material));
    return geometry;
  });
}
