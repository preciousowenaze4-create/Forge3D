import * as THREE from 'three';
import { ForgeBlueprint } from '../types/forge';

function hasEmbeddedColorsOrTexture(root: THREE.Object3D): boolean {
  let hasData = false;
  root.traverse((child) => {
    if (hasData) return;
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial | undefined;
        if (std?.map) {
          hasData = true;
          return;
        }
        // Check if model has non-white distinct material colors across multiple meshes
        if (std?.color) {
          const hsl = { h: 0, s: 0, l: 0 };
          std.color.getHSL(hsl);
          if (hsl.l < 0.86 && hsl.l > 0.04) {
            // Multiple varied colors? Wait until vertex check too
          }
        }
      }
      if (mesh.geometry?.getAttribute('color')) {
        hasData = true;
      }
    }
  });
  return hasData;
}

async function decodeImagePixels(photoUrl: string): Promise<{
  width: number;
  height: number;
  data: Uint8ClampedArray;
  bg: [number, number, number];
  fgBox: { minX: number; maxX: number; minY: number; maxY: number };
} | null> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = photoUrl;
    });
    const maxDim = 512;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const w = Math.max(8, Math.round(img.width * scale));
    const h = Math.max(8, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h).data;

    // Sample corner background average
    const corners = [
      0,
      (w - 1) * 4,
      (h - 1) * w * 4,
      ((h - 1) * w + (w - 1)) * 4,
    ];
    let bgR = 0;
    let bgG = 0;
    let bgB = 0;
    for (const idx of corners) {
      bgR += imgData[idx];
      bgG += imgData[idx + 1];
      bgB += imgData[idx + 2];
    }
    bgR /= 4;
    bgG /= 4;
    bgB /= 4;

    // Find tight foreground bounding box inside image
    let minX = w - 1;
    let maxX = 0;
    let minY = h - 1;
    let maxY = 0;
    let fgPixels = 0;
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const dist = Math.hypot(
          imgData[i] - bgR,
          imgData[i + 1] - bgG,
          imgData[i + 2] - bgB,
        );
        if (dist > 28) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          fgPixels += 1;
        }
      }
    }

    if (fgPixels < 40 || maxX - minX < w * 0.15 || maxY - minY < h * 0.15) {
      minX = Math.round(w * 0.08);
      maxX = Math.round(w * 0.92);
      minY = Math.round(h * 0.08);
      maxY = Math.round(h * 0.92);
    }

    return {
      width: w,
      height: h,
      data: imgData,
      bg: [bgR, bgG, bgB],
      fgBox: { minX, maxX, minY, maxY },
    };
  } catch {
    return null;
  }
}

export async function applyPhotoProjectionIfUntextured(
  root: THREE.Object3D,
  photoUrl?: string,
  blueprint?: ForgeBlueprint | null,
): Promise<boolean> {
  if (!photoUrl) return false;
  if (hasEmbeddedColorsOrTexture(root)) return false;

  const pixels = await decodeImagePixels(photoUrl);
  if (!pixels) return false;

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  if (size.x < 1e-4 || size.y < 1e-4 || size.z < 1e-4) return false;

  const isVehicle =
    blueprint?.category === 'car' ||
    blueprint?.category === 'suv' ||
    blueprint?.category === 'coupe' ||
    blueprint?.category === 'truck';

  const primaryCol = new THREE.Color(blueprint?.colors.primaryBody || '#334155');
  const trimCol = new THREE.Color(blueprint?.colors.secondaryTrim || '#111827');
  const tmpCol = new THREE.Color();
  const v = new THREE.Vector3();
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const useXAsHorizontal = size.x >= size.z * 0.85;
  const { width, height, data, bg, fgBox } = pixels;
  const fgW = Math.max(1, fgBox.maxX - fgBox.minX);
  const fgH = Math.max(1, fgBox.maxY - fgBox.minY);

  let projectedCount = 0;

  root.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const pos = mesh.geometry?.getAttribute('position');
    if (!pos || pos.count === 0) return;

    const toRoot = new THREE.Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld);
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i).applyMatrix4(toRoot);

      const xNorm = (v.x - box.min.x) / size.x;
      const yNorm = (v.y - box.min.y) / size.y;
      const zNorm = (v.z - box.min.z) / size.z;

      const uNorm = THREE.MathUtils.clamp(useXAsHorizontal ? xNorm : zNorm, 0.02, 0.98);
      const vNorm = THREE.MathUtils.clamp(1 - yNorm, 0.02, 0.98);

      const px = Math.min(width - 1, Math.max(0, Math.round(fgBox.minX + uNorm * fgW)));
      const py = Math.min(height - 1, Math.max(0, Math.round(fgBox.minY + vNorm * fgH)));
      const pIdx = (py * width + px) * 4;

      const r = data[pIdx];
      const g = data[pIdx + 1];
      const b = data[pIdx + 2];
      const bgDist = Math.hypot(r - bg[0], g - bg[1], b - bg[2]);

      if (bgDist > 26) {
        tmpCol.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
      } else {
        tmpCol.copy(primaryCol);
      }

      // Enhance real-life automotive zones on untextured meshes
      if (isVehicle) {
        const horizMain = useXAsHorizontal ? zNorm : xNorm;
        const horizCross = useXAsHorizontal ? xNorm : zNorm;
        if (yNorm < 0.2 && (horizMain < 0.36 || horizMain > 0.64) && (horizCross < 0.25 || horizCross > 0.75)) {
          tmpCol.lerp(trimCol, 0.65);
        }
      }

      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }

    mesh.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    mesh.material = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      metalness: isVehicle ? 0.38 : 0.1,
      roughness: isVehicle ? 0.24 : 0.58,
      clearcoat: isVehicle ? 0.88 : 0.18,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.35,
    });
    projectedCount += 1;
  });

  return projectedCount > 0;
}
