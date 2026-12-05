import * as THREE from 'three';

let sharedToonGradient: THREE.DataTexture | null = null;

function getSharedToonGradient(): THREE.DataTexture {
  if (sharedToonGradient) return sharedToonGradient;
  // Crisp 4-band anime cel-shading ramp
  const bands = new Uint8Array([
    82, 82, 82, 255,
    148, 148, 148, 255,
    218, 218, 218, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(bands, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  tex.userData.sharedTex = true;
  sharedToonGradient = tex;
  return tex;
}

function toToonMaterial(src: THREE.Material): THREE.Material {
  if (!src) return src;
  const std = src as THREE.MeshStandardMaterial;
  // Keep glass / glowing lights / basic unlit elements clean
  if (std.transparent && (std.opacity ?? 1) < 0.78) {
    return src.clone();
  }
  const toon = new THREE.MeshToonMaterial({
    color: std.color ? std.color.clone() : new THREE.Color(0xcbd5e1),
    map: std.map ?? null,
    gradientMap: getSharedToonGradient(),
    emissive: std.emissive ? std.emissive.clone() : new THREE.Color(0x000000),
    emissiveMap: std.emissiveMap ?? null,
    emissiveIntensity: std.emissiveIntensity ?? 1,
    transparent: std.transparent ?? false,
    opacity: std.opacity ?? 1,
    side: std.side ?? THREE.FrontSide,
    alphaTest: std.alphaTest ?? 0,
  });
  return toon;
}

export function stripAnimeOutlines(root: THREE.Object3D): void {
  const toRemove: THREE.Object3D[] = [];
  root.traverse((child) => {
    if (child.userData?.isAnimeOutline) {
      toRemove.push(child);
    }
  });
  for (const item of toRemove) {
    item.parent?.remove(item);
    if ((item as THREE.LineSegments).isLineSegments) {
      (item as THREE.LineSegments).geometry?.dispose();
      const mat = (item as THREE.LineSegments).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    }
  }
}

export function rebuildAnimeOutlineForMesh(mesh: THREE.Mesh): void {
  const existing = mesh.children.filter((c) => c.userData?.isAnimeOutline);
  existing.forEach((c) => {
    mesh.remove(c);
    if ((c as THREE.LineSegments).isLineSegments) {
      (c as THREE.LineSegments).geometry?.dispose();
    }
  });

  const pos = mesh.geometry?.getAttribute('position');
  if (!pos || pos.count < 3) return;
  // Skip tiny edge spam on ultra-dense meshes or transparent windows
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const isGlass = mats.some((m) => m && m.transparent && m.opacity < 0.75);
  if (isGlass) return;

  const thresholdAngle = pos.count > 12000 ? 32 : 22;
  const edges = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle);
  const lineMat = new THREE.LineBasicMaterial({
    color: 0x07090d,
    transparent: true,
    opacity: 0.78,
  });
  const lines = new THREE.LineSegments(edges, lineMat);
  lines.userData.isAnimeOutline = true;
  lines.userData.isCutterHelper = true;
  lines.raycast = () => {};
  mesh.add(lines);
}

/**
 * Toggles real Anime Cel-Shading (4-step Toon Material + Crisp Ink Edge Outlines)
 * cleanly across any uploaded, GitHub, Hugging Face, or Gemini-forged 3D model.
 */
export function applyAnimeLook(root: THREE.Object3D, enabled: boolean): void {
  stripAnimeOutlines(root);

  root.traverse((child) => {
    if (child.userData?.isAnimeOutline || child.userData?.isCutterHelper) return;
    if (!(child as THREE.Mesh).isMesh) return;

    const mesh = child as THREE.Mesh;
    if (!mesh.userData._pbrBackupMat) {
      mesh.userData._pbrBackupMat = mesh.material;
    }

    if (!enabled) {
      if (mesh.userData._toonActiveMat) {
        const mats = Array.isArray(mesh.userData._toonActiveMat)
          ? mesh.userData._toonActiveMat
          : [mesh.userData._toonActiveMat];
        mats.forEach((m: THREE.Material) => m?.dispose());
        delete mesh.userData._toonActiveMat;
      }
      mesh.material = mesh.userData._pbrBackupMat;
      return;
    }

    const orig = mesh.userData._pbrBackupMat as THREE.Material | THREE.Material[];
    const toonMat = Array.isArray(orig)
      ? orig.map((m) => toToonMaterial(m))
      : toToonMaterial(orig);
    mesh.userData._toonActiveMat = toonMat;
    mesh.material = toonMat;

    if (mesh.visible) {
      rebuildAnimeOutlineForMesh(mesh);
    }
  });
}
