import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export interface CropBounds {
  minX: number; // 0..1
  maxX: number; // 0..1
  minY: number; // 0..1
  maxY: number; // 0..1
  minZ: number; // 0..1
  maxZ: number; // 0..1
}

export const DEFAULT_CROP_BOUNDS: CropBounds = {
  minX: 0,
  maxX: 1,
  minY: 0,
  maxY: 1,
  minZ: 0,
  maxZ: 1,
};

export function isFullCropBounds(b: CropBounds): boolean {
  return (
    b.minX <= 0.001 &&
    b.maxX >= 0.999 &&
    b.minY <= 0.001 &&
    b.maxY >= 0.999 &&
    b.minZ <= 0.001 &&
    b.maxZ >= 0.999
  );
}

interface ClipVertex {
  pos: THREE.Vector3;
  norm: THREE.Vector3;
  uv: THREE.Vector2;
  hasUv: boolean;
}

interface ClipPlane {
  axis: 'x' | 'y' | 'z';
  sign: 1 | -1; // +1 keeps >= bound, -1 keeps <= bound
  bound: number;
}

function evalPlane(v: ClipVertex, plane: ClipPlane): number {
  return plane.sign === 1
    ? v.pos[plane.axis] - plane.bound
    : plane.bound - v.pos[plane.axis];
}

function intersectEdge(a: ClipVertex, b: ClipVertex, da: number, db: number): ClipVertex {
  const denom = da - db;
  const t = Math.abs(denom) < 1e-8 ? 0.5 : THREE.MathUtils.clamp(da / denom, 0, 1);
  return {
    pos: new THREE.Vector3().lerpVectors(a.pos, b.pos, t),
    norm: new THREE.Vector3().lerpVectors(a.norm, b.norm, t).normalize(),
    uv: new THREE.Vector2().lerpVectors(a.uv, b.uv, t),
    hasUv: a.hasUv && b.hasUv,
  };
}

function clipPolyAgainstPlane(poly: ClipVertex[], plane: ClipPlane): ClipVertex[] {
  if (poly.length === 0) return [];
  const out: ClipVertex[] = [];
  const eps = -1e-5;

  for (let i = 0; i < poly.length; i += 1) {
    const curr = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const dc = evalPlane(curr, plane);
    const dp = evalPlane(prev, plane);
    const currIn = dc >= eps;
    const prevIn = dp >= eps;

    if (currIn) {
      if (!prevIn) {
        out.push(intersectEdge(prev, curr, dp, dc));
      }
      out.push(curr);
    } else if (prevIn) {
      out.push(intersectEdge(prev, curr, dp, dc));
    }
  }
  return out;
}

/**
 * Clips a BufferGeometry in `rootObj` local space against the world-aligned CropBounds
 * derived from the model's original uncropped Box3 (`origBox`).
 * Preserves normals, UVs, and multi-material groups losslessly from `sourceGeo`.
 */
export function clipGeometryToCropBox(
  sourceGeo: THREE.BufferGeometry,
  meshToRoot: THREE.Matrix4,
  origBox: THREE.Box3,
  bounds: CropBounds,
): THREE.BufferGeometry | null {
  if (isFullCropBounds(bounds)) {
    return sourceGeo.clone();
  }

  const posAttr = sourceGeo.getAttribute('position');
  if (!posAttr || posAttr.count < 3) return null;

  const normAttr = sourceGeo.getAttribute('normal');
  const uvAttr = sourceGeo.getAttribute('uv');
  const indexAttr = sourceGeo.getIndex();

  const rootToMesh = new THREE.Matrix4().copy(meshToRoot).invert();
  const normalMatRoot = new THREE.Matrix3().getNormalMatrix(meshToRoot);
  const normalMatBack = new THREE.Matrix3().getNormalMatrix(rootToMesh);

  const minX = THREE.MathUtils.lerp(origBox.min.x, origBox.max.x, bounds.minX);
  const maxX = THREE.MathUtils.lerp(origBox.min.x, origBox.max.x, bounds.maxX);
  const minY = THREE.MathUtils.lerp(origBox.min.y, origBox.max.y, bounds.minY);
  const maxY = THREE.MathUtils.lerp(origBox.min.y, origBox.max.y, bounds.maxY);
  const minZ = THREE.MathUtils.lerp(origBox.min.z, origBox.max.z, bounds.minZ);
  const maxZ = THREE.MathUtils.lerp(origBox.min.z, origBox.max.z, bounds.maxZ);

  if (minX >= maxX || minY >= maxY || minZ >= maxZ) {
    return null;
  }

  const planes: ClipPlane[] = [
    { axis: 'x', sign: 1, bound: minX },
    { axis: 'x', sign: -1, bound: maxX },
    { axis: 'y', sign: 1, bound: minY },
    { axis: 'y', sign: -1, bound: maxY },
    { axis: 'z', sign: 1, bound: minZ },
    { axis: 'z', sign: -1, bound: maxZ },
  ];

  const totalIndices = indexAttr ? indexAttr.count : posAttr.count;
  const groups =
    sourceGeo.groups && sourceGeo.groups.length > 0
      ? sourceGeo.groups
      : [{ start: 0, count: totalIndices, materialIndex: 0 }];

  const outPositions: number[] = [];
  const outNormals: number[] = [];
  const outUvs: number[] = [];
  const outGroups: { start: number; count: number; materialIndex?: number }[] = [];
  const hasUv = Boolean(uvAttr);

  const readVertex = (idx: number): ClipVertex => {
    const pos = new THREE.Vector3().fromBufferAttribute(posAttr, idx).applyMatrix4(meshToRoot);
    const norm = normAttr
      ? new THREE.Vector3()
          .fromBufferAttribute(normAttr, idx)
          .applyMatrix3(normalMatRoot)
          .normalize()
      : new THREE.Vector3(0, 1, 0);
    const uv = uvAttr
      ? new THREE.Vector2(uvAttr.getX(idx), uvAttr.getY(idx))
      : new THREE.Vector2(0, 0);
    return { pos, norm, uv, hasUv };
  };

  for (const grp of groups) {
    const grpStartVert = outPositions.length / 3;
    const end = Math.min(grp.start + grp.count, totalIndices);

    for (let i = grp.start; i + 2 < end; i += 3) {
      const i0 = indexAttr ? indexAttr.getX(i) : i;
      const i1 = indexAttr ? indexAttr.getX(i + 1) : i + 1;
      const i2 = indexAttr ? indexAttr.getX(i + 2) : i + 2;

      let poly: ClipVertex[] = [readVertex(i0), readVertex(i1), readVertex(i2)];

      // Fast reject if all 3 vertices lie strictly outside any single plane
      let rejected = false;
      for (const p of planes) {
        if (
          evalPlane(poly[0], p) < -1e-5 &&
          evalPlane(poly[1], p) < -1e-5 &&
          evalPlane(poly[2], p) < -1e-5
        ) {
          rejected = true;
          break;
        }
      }
      if (rejected) continue;

      for (const p of planes) {
        poly = clipPolyAgainstPlane(poly, p);
        if (poly.length < 3) break;
      }
      if (poly.length < 3) continue;

      // Convert clipped polygon vertices back into mesh-local space and fan-triangulate
      for (let t = 1; t < poly.length - 1; t += 1) {
        const tri = [poly[0], poly[t], poly[t + 1]];
        for (const v of tri) {
          const pMesh = v.pos.clone().applyMatrix4(rootToMesh);
          const nMesh = v.norm.clone().applyMatrix3(normalMatBack).normalize();
          outPositions.push(pMesh.x, pMesh.y, pMesh.z);
          outNormals.push(
            Number.isFinite(nMesh.x) ? nMesh.x : 0,
            Number.isFinite(nMesh.y) ? nMesh.y : 1,
            Number.isFinite(nMesh.z) ? nMesh.z : 0,
          );
          if (hasUv) {
            outUvs.push(v.uv.x, v.uv.y);
          }
        }
      }
    }

    const grpVertCount = outPositions.length / 3 - grpStartVert;
    if (grpVertCount > 0) {
      outGroups.push({
        start: grpStartVert,
        count: grpVertCount,
        materialIndex: grp.materialIndex ?? 0,
      });
    }
  }

  if (outPositions.length === 0) {
    return null;
  }

  const outGeo = new THREE.BufferGeometry();
  outGeo.setAttribute('position', new THREE.Float32BufferAttribute(outPositions, 3));
  outGeo.setAttribute('normal', new THREE.Float32BufferAttribute(outNormals, 3));
  if (hasUv && outUvs.length > 0) {
    outGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outUvs, 2));
  }
  for (const g of outGroups) {
    outGeo.addGroup(g.start, g.count, g.materialIndex);
  }
  outGeo.computeBoundingBox();
  outGeo.computeBoundingSphere();
  return outGeo;
}

export type ExportModelFormat = 'glb' | 'obj' | 'stl';

export async function exportSceneGroupToBlob(
  group: THREE.Object3D,
  format: ExportModelFormat,
  animations?: THREE.AnimationClip[],
): Promise<Blob> {
  group.updateMatrixWorld(true);

  if (format === 'obj') {
    const exporter = new OBJExporter();
    const objText = exporter.parse(group);
    return new Blob([objText], { type: 'text/plain;charset=utf-8' });
  }

  if (format === 'stl') {
    const exporter = new STLExporter();
    const stlBuffer = exporter.parse(group, { binary: true }) as DataView;
    const bytes = new Uint8Array(
      stlBuffer.buffer,
      stlBuffer.byteOffset,
      stlBuffer.byteLength,
    );
    return new Blob([bytes.slice().buffer], { type: 'application/octet-stream' });
  }

  // Binary .glb export via GLTFExporter (preserving keyframe AnimationClips when provided)
  const exporter = new GLTFExporter();
  const arrayBuffer = await exporter.parseAsync(group, {
    binary: true,
    onlyVisible: true,
    ...(animations && animations.length > 0 ? { animations } : {}),
  });

  if (arrayBuffer instanceof ArrayBuffer) {
    return new Blob([arrayBuffer], { type: 'model/gltf-binary' });
  }
  return new Blob([JSON.stringify(arrayBuffer)], { type: 'model/gltf+json' });
}

export type CompressionLevel = 'light' | 'medium' | 'heavy';

/**
 * Compresses/optimizes a BufferGeometry by welding nearby vertices on a quantized spatial grid
 * and discarding degenerate triangles, reducing file weight while preserving shape & UVs.
 */
export function compressBufferGeometry(
  sourceGeo: THREE.BufferGeometry,
  level: CompressionLevel,
): THREE.BufferGeometry {
  const cloned = sourceGeo.clone();
  cloned.computeBoundingBox();
  const box = cloned.boundingBox;
  if (!box) return cloned;

  const size = new THREE.Vector3();
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);

  const ratio = level === 'heavy' ? 0.014 : level === 'medium' ? 0.005 : 0.0012;
  const tol = Math.max(1e-5, maxDim * ratio);

  // Strip unused extra attributes like tangent/color if heavy compression requested
  if (level === 'heavy') {
    cloned.deleteAttribute('tangent');
  }

  let welded: THREE.BufferGeometry;
  try {
    welded = mergeVertices(cloned, tol);
  } catch {
    welded = cloned;
  }

  const posAttr = welded.getAttribute('position');
  const idxAttr = welded.getIndex();
  if (idxAttr && posAttr) {
    const cleanIdx: number[] = [];
    for (let i = 0; i + 2 < idxAttr.count; i += 3) {
      const a = idxAttr.getX(i);
      const b = idxAttr.getX(i + 1);
      const c = idxAttr.getX(i + 2);
      if (a !== b && b !== c && a !== c) {
        cleanIdx.push(a, b, c);
      }
    }
    if (cleanIdx.length >= 3) {
      welded.setIndex(cleanIdx);
    }
  }

  if (!welded.getAttribute('normal')) {
    welded.computeVertexNormals();
  }
  welded.computeBoundingBox();
  welded.computeBoundingSphere();
  if (welded !== cloned) cloned.dispose();
  return welded;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 1500);
}
