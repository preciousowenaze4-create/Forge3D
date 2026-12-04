import * as THREE from 'three';
import { PrimitiveType, SceneObjectRecord } from '../types/scene';

export interface ProceduralTexturePack {
  leafTex: THREE.CanvasTexture;
  palmFrondTex: THREE.CanvasTexture;
  barkTex: THREE.CanvasTexture;
  woodTex: THREE.CanvasTexture;
  fabricTex: THREE.CanvasTexture;
  marbleTex: THREE.CanvasTexture;
  stoneTex: THREE.CanvasTexture;
}

export function createProceduralTexturePack(maxAnisotropy: number): ProceduralTexturePack {
  // 1. Real Botanical Serrated Leaf Cluster Texture (alpha cutout, never cartoon blobs)
  const leafCanvas = document.createElement('canvas');
  leafCanvas.width = 256;
  leafCanvas.height = 256;
  const lctx = leafCanvas.getContext('2d');
  if (lctx) {
    lctx.clearRect(0, 0, 256, 256);
    const drawSingleLeaf = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      angle: number,
      shade: string,
    ) => {
      lctx.save();
      lctx.translate(cx, cy);
      lctx.rotate(angle);

      const grad = lctx.createLinearGradient(0, -ry, 0, ry);
      grad.addColorStop(0, shade);
      grad.addColorStop(1, '#1a2e14');
      lctx.fillStyle = grad;

      lctx.beginPath();
      lctx.moveTo(0, -ry);
      lctx.bezierCurveTo(rx * 1.15, -ry * 0.45, rx * 1.1, ry * 0.55, 0, ry);
      lctx.bezierCurveTo(-rx * 1.1, ry * 0.55, -rx * 1.15, -ry * 0.45, 0, -ry);
      lctx.closePath();
      lctx.fill();

      // Central midrib & lateral veins
      lctx.strokeStyle = 'rgba(220, 245, 195, 0.38)';
      lctx.lineWidth = 2;
      lctx.beginPath();
      lctx.moveTo(0, ry * 0.92);
      lctx.lineTo(0, -ry * 0.88);
      lctx.stroke();

      lctx.lineWidth = 1.2;
      for (let v = -0.5; v <= 0.55; v += 0.28) {
        lctx.beginPath();
        lctx.moveTo(0, ry * v);
        lctx.lineTo(rx * 0.65, ry * (v - 0.22));
        lctx.moveTo(0, ry * v);
        lctx.lineTo(-rx * 0.65, ry * (v - 0.22));
        lctx.stroke();
      }
      lctx.restore();
    };

    // Draw twig + 7 overlapping natural leaves per card
    lctx.strokeStyle = '#4a3520';
    lctx.lineWidth = 5;
    lctx.beginPath();
    lctx.moveTo(128, 244);
    lctx.quadraticCurveTo(122, 130, 130, 32);
    lctx.stroke();

    drawSingleLeaf(128, 62, 30, 52, 0.04, '#f2f7ec');
    drawSingleLeaf(82, 96, 26, 46, -0.78, '#e3edd9');
    drawSingleLeaf(174, 96, 26, 46, 0.78, '#eef5e6');
    drawSingleLeaf(76, 148, 28, 48, -0.92, '#d8e6cc');
    drawSingleLeaf(180, 148, 28, 48, 0.92, '#e6f0dc');
    drawSingleLeaf(96, 198, 24, 42, -0.68, '#ccdcb9');
    drawSingleLeaf(162, 198, 24, 42, 0.68, '#d9e7c9');
  }
  const leafTex = new THREE.CanvasTexture(leafCanvas);
  leafTex.colorSpace = THREE.SRGBColorSpace;
  leafTex.anisotropy = maxAnisotropy;

  // 2. Palm Frond Alpha-Cutout Texture
  const palmCanvas = document.createElement('canvas');
  palmCanvas.width = 256;
  palmCanvas.height = 256;
  const pctx = palmCanvas.getContext('2d');
  if (pctx) {
    pctx.clearRect(0, 0, 256, 256);
    pctx.strokeStyle = '#5c4d2c';
    pctx.lineWidth = 4;
    pctx.beginPath();
    pctx.moveTo(128, 250);
    pctx.lineTo(128, 12);
    pctx.stroke();

    for (let y = 26; y <= 232; y += 14) {
      const span = Math.sin((y / 256) * Math.PI) * 112 + 18;
      for (const side of [-1, 1]) {
        pctx.fillStyle = y % 28 === 0 ? '#e8f2dc' : '#d2e2c2';
        pctx.beginPath();
        pctx.moveTo(128, y);
        pctx.quadraticCurveTo(128 + side * span * 0.55, y - 10, 128 + side * span, y + 8);
        pctx.quadraticCurveTo(128 + side * span * 0.5, y + 6, 128, y + 6);
        pctx.closePath();
        pctx.fill();
      }
    }
  }
  const palmFrondTex = new THREE.CanvasTexture(palmCanvas);
  palmFrondTex.colorSpace = THREE.SRGBColorSpace;
  palmFrondTex.anisotropy = maxAnisotropy;

  // 3. Rough Tree Bark Texture
  const barkCanvas = document.createElement('canvas');
  barkCanvas.width = 256;
  barkCanvas.height = 256;
  const bctx = barkCanvas.getContext('2d');
  if (bctx) {
    bctx.fillStyle = '#4e3a29';
    bctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 420; i += 1) {
      const x = (i * 53) % 256;
      const y = (i * 97) % 256;
      const h = 16 + (i % 38);
      bctx.fillStyle = i % 3 === 0 ? '#2e2015' : i % 3 === 1 ? '#644c37' : '#3d2c1e';
      bctx.fillRect(x, y, 2 + (i % 3), h);
    }
  }
  const barkTex = new THREE.CanvasTexture(barkCanvas);
  barkTex.colorSpace = THREE.SRGBColorSpace;
  barkTex.wrapS = THREE.RepeatWrapping;
  barkTex.wrapT = THREE.RepeatWrapping;
  barkTex.repeat.set(2, 4);
  barkTex.anisotropy = maxAnisotropy;

  // 4. Natural Oak/Walnut Wood Grain Texture
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 256;
  woodCanvas.height = 256;
  const wctx = woodCanvas.getContext('2d');
  if (wctx) {
    wctx.fillStyle = '#d4b592';
    wctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 3) {
      const shade = Math.sin(y * 0.14) * 14 + Math.cos(y * 0.37) * 8;
      wctx.fillStyle = shade > 0 ? 'rgba(92,58,28,0.12)' : 'rgba(255,244,225,0.1)';
      wctx.fillRect(0, y, 256, 2);
    }
  }
  const woodTex = new THREE.CanvasTexture(woodCanvas);
  woodTex.colorSpace = THREE.SRGBColorSpace;
  woodTex.wrapS = THREE.RepeatWrapping;
  woodTex.wrapT = THREE.RepeatWrapping;
  woodTex.anisotropy = maxAnisotropy;

  // 5. Woven Upholstery / Fabric Texture
  const fabCanvas = document.createElement('canvas');
  fabCanvas.width = 128;
  fabCanvas.height = 128;
  const fctx = fabCanvas.getContext('2d');
  if (fctx) {
    fctx.fillStyle = '#e5e7eb';
    fctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 4) {
      for (let x = 0; x < 128; x += 4) {
        fctx.fillStyle = ((x + y) / 4) % 2 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.09)';
        fctx.fillRect(x, y, 2, 2);
      }
    }
  }
  const fabricTex = new THREE.CanvasTexture(fabCanvas);
  fabricTex.colorSpace = THREE.SRGBColorSpace;
  fabricTex.wrapS = THREE.RepeatWrapping;
  fabricTex.wrapT = THREE.RepeatWrapping;
  fabricTex.repeat.set(4, 4);
  fabricTex.anisotropy = maxAnisotropy;

  // 6. Carrara Marble Texture
  const marbleCanvas = document.createElement('canvas');
  marbleCanvas.width = 256;
  marbleCanvas.height = 256;
  const mctx = marbleCanvas.getContext('2d');
  if (mctx) {
    mctx.fillStyle = '#ebedf0';
    mctx.fillRect(0, 0, 256, 256);
    mctx.strokeStyle = 'rgba(100, 116, 139, 0.25)';
    mctx.lineWidth = 2;
    for (let v = 0; v < 9; v += 1) {
      mctx.beginPath();
      mctx.moveTo(0, v * 30);
      mctx.bezierCurveTo(85, v * 30 + 22, 170, v * 30 - 18, 256, v * 30 + 12);
      mctx.stroke();
    }
  }
  const marbleTex = new THREE.CanvasTexture(marbleCanvas);
  marbleTex.colorSpace = THREE.SRGBColorSpace;
  marbleTex.wrapS = THREE.RepeatWrapping;
  marbleTex.wrapT = THREE.RepeatWrapping;
  marbleTex.anisotropy = maxAnisotropy;

  // 7. Architectural Concrete / Stone Grain Texture
  const stoneCanvas = document.createElement('canvas');
  stoneCanvas.width = 256;
  stoneCanvas.height = 256;
  const sctx = stoneCanvas.getContext('2d');
  if (sctx) {
    sctx.fillStyle = '#d4d8df';
    sctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1800; i += 1) {
      const x = (i * 89) % 256;
      const y = (i * 151) % 256;
      sctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)';
      sctx.fillRect(x, y, 2, 2);
    }
  }
  const stoneTex = new THREE.CanvasTexture(stoneCanvas);
  stoneTex.colorSpace = THREE.SRGBColorSpace;
  stoneTex.wrapS = THREE.RepeatWrapping;
  stoneTex.wrapT = THREE.RepeatWrapping;
  stoneTex.repeat.set(3, 3);
  stoneTex.anisotropy = maxAnisotropy;

  [leafTex, palmFrondTex, barkTex, woodTex, fabricTex, marbleTex, stoneTex].forEach((t) => {
    t.userData.sharedTex = true;
  });

  return { leafTex, palmFrondTex, barkTex, woodTex, fabricTex, marbleTex, stoneTex };
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function addOrganicLeafCanopy(
  group: THREE.Group,
  leafTex: THREE.CanvasTexture,
  baseColorHex: string,
  centers: { x: number; y: number; z: number; r: number }[],
  cardsPerCluster: number,
  cardSize: number,
  castShadow: boolean,
): void {
  const total = centers.length * cardsPerCluster;
  const plane = new THREE.PlaneGeometry(cardSize, cardSize);
  const cross = new THREE.PlaneGeometry(cardSize, cardSize);
  cross.rotateY(Math.PI * 0.5);

  // Merge crossed leaf cards manually via two instanced meshes or rotated single instanced mesh
  const leafMat = new THREE.MeshStandardMaterial({
    map: leafTex,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.02,
  });

  const inst = new THREE.InstancedMesh(plane, leafMat, total);
  inst.castShadow = castShadow;
  inst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const baseCol = new THREE.Color(baseColorHex);
  const tintCol = new THREE.Color();

  let idx = 0;
  for (let c = 0; c < centers.length; c += 1) {
    const ctr = centers[c];
    for (let k = 0; k < cardsPerCluster; k += 1) {
      const r1 = seededRand(idx * 3 + 1);
      const r2 = seededRand(idx * 3 + 2);
      const r3 = seededRand(idx * 3 + 3);
      const theta = r1 * Math.PI * 2;
      const phi = Math.acos(2 * r2 - 1);
      const rad = ctr.r * (0.3 + 0.7 * Math.cbrt(r3));

      dummy.position.set(
        ctr.x + rad * Math.sin(phi) * Math.cos(theta),
        ctr.y + rad * Math.cos(phi) * 0.72,
        ctr.z + rad * Math.sin(phi) * Math.sin(theta),
      );
      dummy.rotation.set(
        (r1 - 0.5) * 1.15,
        r2 * Math.PI * 2,
        (r3 - 0.5) * 1.1,
      );
      const s = 0.75 + r2 * 0.55;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);

      // Subtle botanical hue/light variation per leaf cluster
      tintCol.copy(baseCol).offsetHSL((r1 - 0.5) * 0.04, (r2 - 0.5) * 0.08, (r3 - 0.45) * 0.14);
      inst.setColorAt(idx, tintCol);
      idx += 1;
    }
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingSphere();
  inst.computeBoundingBox();
  group.add(inst);
}

function buildCurvedBranch(
  points: [number, number, number][],
  rStart: number,
  rEnd: number,
  mat: THREE.Material,
  castShadow: boolean,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
  );
  const segs = 12;
  const geo = new THREE.TubeGeometry(curve, segs, (rStart + rEnd) * 0.5, 8, false);
  // Taper radii smoothly along tube
  const pos = geo.attributes.position;
  const ringVerts = 9;
  const tmpPt = new THREE.Vector3();
  const centerPt = new THREE.Vector3();
  for (let s = 0; s <= segs; s += 1) {
    const t = s / segs;
    curve.getPointAt(t, centerPt);
    const scaleRatio = THREE.MathUtils.lerp(rStart, rEnd, t) / ((rStart + rEnd) * 0.5);
    for (let r = 0; r < ringVerts; r += 1) {
      const vi = s * ringVerts + r;
      if (vi < pos.count) {
        tmpPt.fromBufferAttribute(pos, vi).sub(centerPt).multiplyScalar(scaleRatio).add(centerPt);
        pos.setXYZ(vi, tmpPt.x, tmpPt.y, tmpPt.z);
      }
    }
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildRealisticAssetGroup(
  record: SceneObjectRecord,
  tex: ProceduralTexturePack,
  isSoftwareGl: boolean,
  roadTex: THREE.CanvasTexture,
  checkerTex: THREE.CanvasTexture,
): THREE.Group | null {
  const pType: PrimitiveType = record.primitiveType ?? 'cube';
  const castShadow = !isSoftwareGl && record.castShadow;
  const secColor = record.variantConfig?.secondaryColor ?? '#334155';
  const lightColor = record.variantConfig?.lightColor ?? '#ffefc7';

  const group = new THREE.Group();

  // --- 1. REALISTIC TREES & BOTANICAL NATURE ---
  if (pType === 'oak_tree' || pType === 'tree' || pType === 'maple_tree') {
    const isMaple = pType === 'maple_tree';
    const barkMat = new THREE.MeshStandardMaterial({
      color: record.variantConfig?.secondaryColor ?? '#4d3726',
      map: tex.barkTex,
      roughness: 0.92,
      metalness: 0.02,
    });

    const trunkH = isMaple ? 4.2 : 5.0;
    const trunk = buildCurvedBranch(
      [
        [0, 0, 0],
        [0.08, trunkH * 0.35, -0.05],
        [-0.06, trunkH * 0.72, 0.08],
        [0.04, trunkH, 0],
      ],
      isMaple ? 0.32 : 0.42,
      isMaple ? 0.14 : 0.18,
      barkMat,
      castShadow,
    );
    group.add(trunk);

    // Flared root collar
    const rootProfile = [
      new THREE.Vector2(0.58, 0),
      new THREE.Vector2(0.38, 0.35),
      new THREE.Vector2(0.3, 0.9),
      new THREE.Vector2(0.01, 0.95),
    ];
    const rootCollar = new THREE.Mesh(new THREE.LatheGeometry(rootProfile, 12), barkMat);
    rootCollar.castShadow = castShadow;
    group.add(rootCollar);

    const limbDirs: [number, number, number][] = [
      [1.7, trunkH + 0.9, 0.8],
      [-1.6, trunkH + 1.1, 0.9],
      [0.6, trunkH + 1.3, -1.7],
      [-1.1, trunkH + 0.7, -1.3],
      [0.1, trunkH + 1.85, 0.2],
    ];
    for (const [lx, ly, lz] of limbDirs) {
      const limb = buildCurvedBranch(
        [
          [0, trunkH * 0.62, 0],
          [lx * 0.45, trunkH * 0.85, lz * 0.45],
          [lx, ly, lz],
        ],
        0.16,
        0.04,
        barkMat,
        castShadow,
      );
      group.add(limb);
    }

    const clusters = limbDirs.map(([x, y, z]) => ({
      x,
      y: y + 0.25,
      z,
      r: isMaple ? 1.35 : 1.65,
    }));
    addOrganicLeafCanopy(
      group,
      tex.leafTex,
      record.color,
      clusters,
      44,
      isMaple ? 0.92 : 1.05,
      castShadow,
    );
    return group;
  }

  if (pType === 'palm_tree') {
    const trunkMat = new THREE.MeshStandardMaterial({
      color: record.variantConfig?.secondaryColor ?? '#6b4f35',
      map: tex.barkTex,
      roughness: 0.88,
      metalness: 0.02,
    });
    const trunk = buildCurvedBranch(
      [
        [0, 0, 0],
        [0.35, 2.2, 0.15],
        [0.65, 4.8, 0.1],
        [0.45, 7.2, -0.1],
      ],
      0.28,
      0.13,
      trunkMat,
      castShadow,
    );
    group.add(trunk);

    const crownPos = new THREE.Vector3(0.45, 7.2, -0.1);
    const frondMat = new THREE.MeshStandardMaterial({
      color: record.color,
      map: tex.palmFrondTex,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.68,
    });
    const frondCount = 12;
    const frondGeo = new THREE.PlaneGeometry(1.4, 3.2, 4, 8);
    // Curve frond gently downward
    const pos = frondGeo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const py = pos.getY(i); // -1.6 to +1.6
      const normY = (py + 1.6) / 3.2;
      pos.setZ(i, -normY * normY * 0.95);
    }
    frondGeo.computeVertexNormals();
    frondGeo.translate(0, 1.45, 0);

    for (let i = 0; i < frondCount; i += 1) {
      const frond = new THREE.Mesh(frondGeo, frondMat);
      frond.position.copy(crownPos);
      const yaw = (i / frondCount) * Math.PI * 2 + seededRand(i) * 0.2;
      const droop = 0.72 + (i % 3) * 0.25;
      frond.rotation.order = 'YXZ';
      frond.rotation.y = yaw;
      frond.rotation.x = droop;
      frond.castShadow = castShadow;
      group.add(frond);
    }
    return group;
  }

  if (pType === 'cypress_tree' || pType === 'bush') {
    const isCypress = pType === 'cypress_tree';
    const barkMat = new THREE.MeshStandardMaterial({
      color: secColor,
      map: tex.barkTex,
      roughness: 0.92,
    });
    const trunk = buildCurvedBranch(
      [
        [0, 0, 0],
        [0.03, isCypress ? 3.2 : 0.45, 0],
        [0, isCypress ? 6.0 : 0.9, 0],
      ],
      isCypress ? 0.22 : 0.1,
      0.05,
      barkMat,
      castShadow,
    );
    group.add(trunk);

    const clusters = isCypress
      ? [
          { x: 0, y: 2.0, z: 0, r: 0.95 },
          { x: 0, y: 3.4, z: 0, r: 0.85 },
          { x: 0, y: 4.8, z: 0, r: 0.7 },
          { x: 0, y: 6.0, z: 0, r: 0.45 },
        ]
      : [
          { x: 0, y: 0.72, z: 0, r: 0.88 },
          { x: 0.45, y: 0.58, z: 0.3, r: 0.65 },
          { x: -0.42, y: 0.6, z: -0.25, r: 0.65 },
        ];
    addOrganicLeafCanopy(
      group,
      tex.leafTex,
      record.color,
      clusters,
      36,
      isCypress ? 0.75 : 0.62,
      castShadow,
    );
    return group;
  }

  if (pType === 'potted_plant') {
    const potMat = new THREE.MeshStandardMaterial({
      color: secColor,
      roughness: 0.45,
      metalness: 0.1,
    });
    const potPts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.24, 0),
      new THREE.Vector2(0.32, 0.55),
      new THREE.Vector2(0.34, 0.62),
      new THREE.Vector2(0.29, 0.62),
      new THREE.Vector2(0.27, 0.5),
      new THREE.Vector2(0.01, 0.5),
    ];
    const pot = new THREE.Mesh(new THREE.LatheGeometry(potPts, 20), potMat);
    pot.castShadow = castShadow;
    pot.receiveShadow = true;
    const soil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.27, 0.27, 0.05, 16),
      new THREE.MeshStandardMaterial({ color: 0x2a1d14, roughness: 0.95 }),
    );
    soil.position.y = 0.52;
    group.add(pot, soil);

    const stemMat = new THREE.MeshStandardMaterial({ color: 0x3b4d2b, roughness: 0.8 });
    for (const [sx, sz, tx, ty, tz] of [
      [0, 0, 0.25, 1.35, 0.18],
      [0.05, -0.05, -0.28, 1.25, 0.15],
      [-0.04, 0.04, 0.05, 1.55, -0.25],
    ]) {
      group.add(
        buildCurvedBranch(
          [
            [sx, 0.5, sz],
            [tx * 0.5, 0.95, tz * 0.5],
            [tx, ty, tz],
          ],
          0.035,
          0.018,
          stemMat,
          castShadow,
        ),
      );
    }
    addOrganicLeafCanopy(
      group,
      tex.leafTex,
      record.color,
      [
        { x: 0.22, y: 1.35, z: 0.16, r: 0.45 },
        { x: -0.24, y: 1.28, z: 0.12, r: 0.42 },
        { x: 0.05, y: 1.55, z: -0.2, r: 0.45 },
      ],
      16,
      0.46,
      castShadow,
    );
    return group;
  }

  if (pType === 'rock') {
    const geo = new THREE.IcosahedronGeometry(1.1, 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n = 0.8 + seededRand(Math.round((vx + vy * 3 + vz * 7) * 100)) * 0.38;
      pos.setXYZ(i, vx * n * 1.2, Math.max(-0.55, vy * n * 0.72), vz * n);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: record.color,
      map: tex.stoneTex,
      roughness: 0.92,
      metalness: 0.04,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0.55;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.userData.paintPart = true;
    group.add(mesh);
    return group;
  }

  // --- 2. REALISTIC LIGHTING FIXTURES ---
  if (pType === 'floor_lamp' || pType === 'desk_lamp') {
    const isFloor = pType === 'floor_lamp';
    const scaleH = isFloor ? 1 : 0.34;
    const brassMat = new THREE.MeshStandardMaterial({
      color: secColor,
      metalness: 0.85,
      roughness: 0.22,
    });
    const baseMat = new THREE.MeshStandardMaterial({
      color: record.color,
      map: tex.marbleTex,
      roughness: 0.32,
      metalness: 0.1,
    });
    const shadeMat = new THREE.MeshStandardMaterial({
      color: '#f5f0e6',
      map: tex.fabricTex,
      emissive: new THREE.Color(lightColor),
      emissiveIntensity: 0.45,
      roughness: 0.85,
      side: THREE.DoubleSide,
    });

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24 * (isFloor ? 1 : 0.6), 0.26 * (isFloor ? 1 : 0.6), 0.05, 24),
      baseMat,
    );
    base.position.y = 0.025;
    base.castShadow = castShadow;
    group.add(base);

    const pole = buildCurvedBranch(
      [
        [0, 0.05, 0],
        [0, 1.35 * scaleH, 0],
        [isFloor ? 0.32 : 0.08, 1.88 * scaleH, 0],
        [isFloor ? 0.52 : 0.12, 1.72 * scaleH, 0],
      ],
      0.022,
      0.015,
      brassMat,
      castShadow,
    );
    group.add(pole);

    const shadeX = isFloor ? 0.52 : 0.12;
    const shadeY = 1.62 * scaleH;
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(
        isFloor ? 0.2 : 0.11,
        isFloor ? 0.28 : 0.16,
        isFloor ? 0.3 : 0.18,
        24,
        1,
        true,
      ),
      shadeMat,
    );
    shade.position.set(shadeX, shadeY, 0);
    shade.castShadow = castShadow;
    group.add(shade);

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(isFloor ? 0.06 : 0.035, 12, 10),
      new THREE.MeshBasicMaterial({ color: lightColor }),
    );
    bulb.position.set(shadeX, shadeY - 0.02, 0);
    group.add(bulb);

    const pt = new THREE.PointLight(new THREE.Color(lightColor), isFloor ? 9 : 5, 14, 1.6);
    pt.position.set(shadeX, shadeY - 0.1, 0);
    group.add(pt);
    return group;
  }

  if (pType === 'chandelier') {
    const metalMat = new THREE.MeshStandardMaterial({
      color: secColor,
      metalness: 0.9,
      roughness: 0.18,
    });
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 3.2, 12), metalMat);
    stand.position.y = 1.6;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.035, 14, 42), metalMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 2.6;
    const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.05, 0.1, 18), metalMat);
    canopy.position.y = 3.2;
    group.add(stand, ring, canopy);

    const globeMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: new THREE.Color(lightColor),
      emissiveIntensity: 0.85,
      roughness: 0.15,
    });
    for (let i = 0; i < 8; i += 1) {
      const ang = (i / 8) * Math.PI * 2;
      const gx = Math.cos(ang) * 0.78;
      const gz = Math.sin(ang) * 0.78;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 8), metalMat);
      stem.position.set(gx, 2.7, gz);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 12), globeMat);
      globe.position.set(gx, 2.82, gz);
      group.add(stem, globe);
    }
    const pt = new THREE.PointLight(new THREE.Color(lightColor), 14, 22, 1.5);
    pt.position.set(0, 2.6, 0);
    group.add(pt);
    return group;
  }

  if (pType === 'wall_sconce') {
    const metalMat = new THREE.MeshStandardMaterial({
      color: secColor,
      metalness: 0.88,
      roughness: 0.22,
    });
    const backplate = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 20), metalMat);
    backplate.rotation.x = Math.PI / 2;
    backplate.position.set(0, 1.6, 0.02);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 10), metalMat);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(0, 1.6, 0.11);
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.095, 0.28, 18, 1, true),
      new THREE.MeshStandardMaterial({
        color: '#fffbeb',
        emissive: new THREE.Color(lightColor),
        emissiveIntensity: 0.75,
        roughness: 0.25,
        side: THREE.DoubleSide,
      }),
    );
    glass.position.set(0, 1.7, 0.2);
    const pt = new THREE.PointLight(new THREE.Color(lightColor), 6, 10, 1.7);
    pt.position.set(0, 1.7, 0.25);
    group.add(backplate, arm, glass, pt);
    return group;
  }

  if (pType === 'flood_light') {
    const frameMat = new THREE.MeshStandardMaterial({
      color: secColor,
      metalness: 0.85,
      roughness: 0.3,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.7), frameMat);
    base.position.y = 0.06;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 4.2, 14), frameMat);
    mast.position.y = 2.15;
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.08), frameMat);
    crossbar.position.y = 4.25;
    group.add(base, mast, crossbar);

    const lampFaceMat = new THREE.MeshBasicMaterial({ color: lightColor });
    for (const sx of [-0.45, 0, 0.45]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.18), frameMat);
      pod.position.set(sx, 4.4, 0.04);
      pod.rotation.x = 0.25;
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.04), lampFaceMat);
      lens.position.set(sx, 4.38, 0.13);
      lens.rotation.x = 0.25;
      group.add(pod, lens);
    }
    const pt = new THREE.PointLight(new THREE.Color(lightColor), 22, 34, 1.4);
    pt.position.set(0, 4.2, 1.2);
    group.add(pt);
    return group;
  }

  // --- 3. REALISTIC FURNITURE & INTERIOR ---
  if (pType === 'armchair' || pType === 'sofa') {
    const isSofa = pType === 'sofa';
    const w = isSofa ? 2.2 : 0.92;
    const fabMat = new THREE.MeshStandardMaterial({
      color: record.color,
      map: tex.fabricTex,
      roughness: record.roughness,
      metalness: record.metalness,
    });
    const legMat = new THREE.MeshStandardMaterial({
      color: secColor,
      map: tex.woodTex,
      roughness: 0.48,
      metalness: 0.15,
    });

    // Tapered wooden legs
    const lx = w * 0.42;
    for (const [px, pz] of [
      [-lx, -0.34],
      [lx, -0.34],
      [-lx, 0.34],
      [lx, 0.34],
    ]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.018, 0.22, 12), legMat);
      leg.position.set(px, 0.11, pz);
      leg.castShadow = castShadow;
      group.add(leg);
    }

    // Beveled cushion shape via ExtrudeGeometry
    const deckShape = new THREE.Shape();
    const hw = w / 2;
    deckShape.moveTo(-hw + 0.06, -0.4);
    deckShape.lineTo(hw - 0.06, -0.4);
    deckShape.quadraticCurveTo(hw, -0.4, hw, -0.34);
    deckShape.lineTo(hw, 0.34);
    deckShape.quadraticCurveTo(hw, 0.4, hw - 0.06, 0.4);
    deckShape.lineTo(-hw + 0.06, 0.4);
    deckShape.quadraticCurveTo(-hw, 0.4, -hw, 0.34);
    deckShape.lineTo(-hw, -0.34);
    deckShape.quadraticCurveTo(-hw, -0.4, -hw + 0.06, -0.4);

    const baseGeo = new THREE.ExtrudeGeometry(deckShape, {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 3,
    });
    baseGeo.rotateX(Math.PI / 2);
    const baseDeck = new THREE.Mesh(baseGeo, fabMat);
    baseDeck.position.y = 0.41;
    baseDeck.castShadow = castShadow;
    baseDeck.receiveShadow = true;
    baseDeck.userData.paintPart = true;
    group.add(baseDeck);

    // Seat cushions
    const cushionCount = isSofa ? 3 : 1;
    const cw = (w - 0.22) / cushionCount;
    for (let i = 0; i < cushionCount; i += 1) {
      const cx = -((cushionCount - 1) * cw) * 0.5 + i * cw;
      const cush = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.03, 0.14, 0.68), fabMat);
      cush.position.set(cx, 0.49, 0.04);
      cush.castShadow = castShadow;
      cush.userData.paintPart = true;
      group.add(cush);
    }

    // Backrest & Armrests
    const back = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, 0.52, 0.18), fabMat);
    back.position.set(0, 0.68, -0.34);
    back.rotation.x = -0.1;
    back.castShadow = castShadow;
    back.userData.paintPart = true;
    group.add(back);

    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.8), fabMat);
      arm.position.set(side * (hw - 0.06), 0.55, 0);
      arm.castShadow = castShadow;
      arm.userData.paintPart = true;
      group.add(arm);
    }
    return group;
  }

  if (pType === 'dining_chair') {
    const woodMat = new THREE.MeshStandardMaterial({
      color: secColor,
      map: tex.woodTex,
      roughness: 0.48,
    });
    const seatMat = new THREE.MeshStandardMaterial({
      color: record.color,
      map: tex.fabricTex,
      roughness: 0.75,
    });
    for (const [px, pz] of [
      [-0.2, -0.2],
      [0.2, -0.2],
      [-0.2, 0.2],
      [0.2, 0.2],
    ]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.015, 0.45, 10), woodMat);
      leg.position.set(px, 0.225, pz);
      leg.castShadow = castShadow;
      group.add(leg);
    }
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.46), seatMat);
    seat.position.y = 0.46;
    seat.castShadow = castShadow;
    seat.userData.paintPart = true;
    group.add(seat);

    for (const sx of [-0.2, 0.2]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.018, 0.48, 10), woodMat);
      post.position.set(sx, 0.68, -0.21);
      post.rotation.x = -0.08;
      group.add(post);
    }
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.045), woodMat);
    crest.position.set(0, 0.85, -0.23);
    crest.rotation.x = -0.08;
    group.add(crest);
    return group;
  }

  if (pType === 'office_chair') {
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.88,
      roughness: 0.18,
    });
    const cushionMat = new THREE.MeshStandardMaterial({
      color: record.color,
      map: tex.fabricTex,
      roughness: 0.62,
    });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.035, 0.42, 12), chromeMat);
    stem.position.y = 0.26;
    group.add(stem);

    for (let i = 0; i < 5; i += 1) {
      const ang = (i / 5) * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, 0.34), chromeMat);
      leg.position.set(Math.sin(ang) * 0.16, 0.06, Math.cos(ang) * 0.16);
      leg.rotation.y = ang;
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.025, 10), chromeMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(Math.sin(ang) * 0.31, 0.025, Math.cos(ang) * 0.31);
      group.add(leg, wheel);
    }
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.09, 0.5), cushionMat);
    seat.position.y = 0.49;
    seat.castShadow = castShadow;
    seat.userData.paintPart = true;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.07), cushionMat);
    back.position.set(0, 0.84, -0.23);
    back.rotation.x = -0.08;
    back.castShadow = castShadow;
    back.userData.paintPart = true;
    group.add(seat, back);
    return group;
  }

  if (pType === 'coffee_table' || pType === 'dining_table' || pType === 'desk') {
    const isCoffee = pType === 'coffee_table';
    const isDesk = pType === 'desk';
    const w = isCoffee ? 1.35 : isDesk ? 1.6 : 2.1;
    const d = isCoffee ? 0.78 : isDesk ? 0.8 : 1.05;
    const h = isCoffee ? 0.42 : 0.76;

    const topMat = new THREE.MeshStandardMaterial({
      color: record.color,
      map: record.color.toLowerCase().includes('e2') ? tex.marbleTex : tex.woodTex,
      roughness: record.roughness,
      metalness: record.metalness,
    });
    const legMat = new THREE.MeshStandardMaterial({
      color: secColor,
      metalness: 0.72,
      roughness: 0.3,
    });

    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.055, d), topMat);
    top.position.y = h - 0.028;
    top.castShadow = castShadow;
    top.receiveShadow = true;
    top.userData.paintPart = true;
    group.add(top);

    const lx = w * 0.43;
    const lz = d * 0.41;
    for (const [px, pz] of [
      [-lx, -lz],
      [lx, -lz],
      [-lx, lz],
      [lx, lz],
    ]) {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.02, h - 0.04, 12),
        legMat,
      );
      leg.position.set(px, (h - 0.04) * 0.5, pz);
      leg.castShadow = castShadow;
      group.add(leg);
    }

    if (isDesk) {
      const drawer = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.24, d * 0.82), topMat);
      drawer.position.set(w * 0.3, h - 0.17, 0);
      drawer.castShadow = castShadow;
      group.add(drawer);
    }
    return group;
  }

  if (pType === 'bookshelf') {
    const frameMat = new THREE.MeshStandardMaterial({
      color: secColor,
      metalness: 0.75,
      roughness: 0.32,
    });
    const shelfMat = new THREE.MeshStandardMaterial({
      color: record.color,
      map: tex.woodTex,
      roughness: 0.55,
    });
    for (const [px, pz] of [
      [-0.58, -0.18],
      [0.58, -0.18],
      [-0.58, 0.18],
      [0.58, 0.18],
    ]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.9, 0.04), frameMat);
      post.position.set(px, 0.95, pz);
      post.castShadow = castShadow;
      group.add(post);
    }
    const bookColors = [0x991b1b, 0x1e3a8a, 0x065f46, 0xb45309, 0x334155];
    for (let s = 0; s < 5; s += 1) {
      const sy = 0.12 + s * 0.42;
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.035, 0.38), shelfMat);
      shelf.position.y = sy;
      shelf.castShadow = castShadow;
      shelf.userData.paintPart = true;
      group.add(shelf);
      if (s < 4) {
        for (let b = 0; b < 5; b += 1) {
          const bk = new THREE.Mesh(
            new THREE.BoxGeometry(0.055, 0.22 + (b % 3) * 0.03, 0.22),
            new THREE.MeshStandardMaterial({
              color: bookColors[(s + b) % bookColors.length],
              roughness: 0.75,
            }),
          );
          bk.position.set(-0.42 + b * 0.075, sy + 0.13, 0);
          group.add(bk);
        }
      }
    }
    return group;
  }

  if (pType === 'bed') {
    const frameMat = new THREE.MeshStandardMaterial({
      color: secColor,
      map: tex.woodTex,
      roughness: 0.52,
    });
    const fabMat = new THREE.MeshStandardMaterial({
      color: record.color,
      map: tex.fabricTex,
      roughness: 0.8,
    });
    const sheetMat = new THREE.MeshStandardMaterial({
      color: '#f1f5f9',
      map: tex.fabricTex,
      roughness: 0.85,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.28, 2.2), frameMat);
    base.position.set(0, 0.18, 0);
    base.castShadow = castShadow;
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(1.96, 1.1, 0.12), fabMat);
    headboard.position.set(0, 0.58, -1.06);
    headboard.userData.paintPart = true;
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.24, 2.04), sheetMat);
    mattress.position.set(0, 0.42, 0.04);
    const duvet = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.14, 1.4), fabMat);
    duvet.position.set(0, 0.48, 0.36);
    duvet.userData.paintPart = true;
    group.add(base, headboard, mattress, duvet);

    for (const sx of [-0.46, 0.46]) {
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.42), sheetMat);
      pillow.position.set(sx, 0.58, -0.72);
      pillow.rotation.x = 0.15;
      group.add(pillow);
    }
    return group;
  }

  // --- 4. REALISTIC VEHICLES ---
  if (pType === 'car' || pType === 'suv' || pType === 'truck') {
    const isSuv = pType === 'suv';
    const isTruck = pType === 'truck';
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(record.color),
      metalness: record.metalness,
      roughness: record.roughness,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const darkTrim = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.65,
      metalness: 0.25,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1322,
      roughness: 0.08,
      metalness: 0.85,
      clearcoat: 1.0,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xdbe2ea,
      metalness: 0.92,
      roughness: 0.16,
    });
    const caliperMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      metalness: 0.5,
      roughness: 0.3,
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x0b0d12,
      roughness: 0.9,
      metalness: 0.04,
    });

    // Sculpted side profile extruded cleanly across vehicle width
    const profile = new THREE.Shape();
    if (isTruck) {
      profile.moveTo(-2.35, 0.34);
      profile.lineTo(2.45, 0.34);
      profile.lineTo(2.5, 0.88);
      profile.lineTo(1.25, 0.98);
      profile.lineTo(0.85, 1.62);
      profile.lineTo(-0.35, 1.62);
      profile.lineTo(-0.42, 0.98);
      profile.lineTo(-2.38, 0.98);
      profile.closePath();
    } else if (isSuv) {
      profile.moveTo(-2.22, 0.34);
      profile.lineTo(2.26, 0.34);
      profile.lineTo(2.3, 0.84);
      profile.lineTo(1.15, 0.95);
      profile.lineTo(0.7, 1.56);
      profile.lineTo(-1.65, 1.54);
      profile.lineTo(-2.22, 0.96);
      profile.closePath();
    } else {
      // Sleek GT Supercar silhouette
      profile.moveTo(-2.18, 0.26);
      profile.lineTo(2.24, 0.24);
      profile.lineTo(2.22, 0.58);
      profile.lineTo(1.1, 0.78);
      profile.lineTo(0.45, 1.24);
      profile.lineTo(-0.9, 1.24);
      profile.lineTo(-1.85, 0.86);
      profile.lineTo(-2.2, 0.72);
      profile.closePath();
    }

    const bodyWidth = isTruck || isSuv ? 1.88 : 1.86;
    const bodyGeo = new THREE.ExtrudeGeometry(profile, {
      depth: bodyWidth,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 3,
    });
    // Profile X -> local +Z (forward), Profile Y -> local +Y (up), Extrude Z -> centered X
    bodyGeo.rotateY(-Math.PI / 2);
    bodyGeo.translate(bodyWidth * 0.5, 0, 0);

    const chassis = new THREE.Mesh(bodyGeo, bodyMat);
    chassis.castShadow = castShadow;
    chassis.receiveShadow = true;
    chassis.userData.paintPart = true;
    group.add(chassis);

    // Greenhouse cabin glass inlay
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(bodyWidth - 0.14, isSuv || isTruck ? 0.54 : 0.38, isSuv ? 2.2 : 1.48),
      glassMat,
    );
    cabin.position.set(0, isSuv || isTruck ? 1.24 : 0.99, isTruck ? 0.25 : -0.25);
    group.add(cabin);

    // Front splitter & rear diffuser
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth + 0.08, 0.07, 0.36), darkTrim);
    splitter.position.set(0, 0.23, isTruck ? 2.38 : 2.15);
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth, 0.16, 0.24), darkTrim);
    diffuser.position.set(0, 0.28, -2.14);
    group.add(splitter, diffuser);

    // Headlights & Taillights
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
    const tlMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    for (const sx of [-0.66, 0.66]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.06), hlMat);
      hl.position.set(sx, isSuv || isTruck ? 0.72 : 0.52, isTruck ? 2.48 : 2.24);
      group.add(hl);
    }
    const tail = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth - 0.16, 0.08, 0.05), tlMat);
    tail.position.set(0, isSuv || isTruck ? 0.78 : 0.68, isTruck ? -2.38 : -2.2);
    group.add(tail);

    // Wheels + Brake Calipers at Y = wheelRadius so tires touch exact Y = 0
    const wr = isSuv || isTruck ? 0.42 : 0.35;
    const tireGeo = new THREE.CylinderGeometry(wr, wr, 0.28, 28);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(wr * 0.64, wr * 0.64, 0.295, 16);
    rimGeo.rotateZ(Math.PI / 2);
    const calGeo = new THREE.BoxGeometry(0.3, wr * 0.42, wr * 0.45);

    const wzF = isTruck ? 1.56 : 1.38;
    const wzR = isTruck ? -1.48 : -1.36;
    for (const [wx, wz] of [
      [-0.92, wzF],
      [0.92, wzF],
      [-0.92, wzR],
      [0.92, wzR],
    ]) {
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.position.set(wx, wr, wz);
      tire.castShadow = castShadow;
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.position.copy(tire.position);
      const cal = new THREE.Mesh(calGeo, caliperMat);
      cal.position.set(wx * 0.96, wr, wz - wr * 0.25);
      group.add(tire, rim, cal);
    }
    return group;
  }

  if (pType === 'motorcycle') {
    const paintMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(record.color),
      metalness: 0.78,
      roughness: 0.2,
      clearcoat: 1,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      metalness: 0.6,
      roughness: 0.4,
    });
    const tireGeo = new THREE.TorusGeometry(0.28, 0.08, 14, 28);
    tireGeo.rotateY(Math.PI / 2);
    for (const wz of [0.76, -0.74]) {
      const w = new THREE.Mesh(tireGeo, darkMat);
      w.position.set(0, 0.36, wz);
      w.castShadow = castShadow;
      group.add(w);
    }
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.4, 1.1), darkMat);
    frame.position.set(0, 0.56, 0);
    const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.78), paintMat);
    fairing.position.set(0, 0.78, 0.35);
    fairing.rotation.x = 0.28;
    fairing.userData.paintPart = true;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.58), darkMat);
    seat.position.set(0, 0.8, -0.35);
    const hl = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.1, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xfef9c3 }),
    );
    hl.position.set(0, 0.78, 0.78);
    group.add(frame, fairing, seat, hl);
    return group;
  }

  // --- 5. REALISTIC ARCHITECTURE & STREET ---
  if (pType === 'house') {
    const wallMat = new THREE.MeshStandardMaterial({
      color: record.color,
      map: tex.stoneTex,
      roughness: 0.82,
      metalness: 0.05,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: secColor,
      map: tex.woodTex,
      roughness: 0.55,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      metalness: 0.2,
      roughness: 0.08,
      transparent: true,
      opacity: 0.58,
      clearcoat: 1,
    });

    const foundation = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.3, 7.6), trimMat);
    foundation.position.y = 0.15;
    foundation.receiveShadow = true;

    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(8.8, 3.2, 6.8), wallMat);
    lowerBody.position.y = 1.9;
    lowerBody.castShadow = castShadow;
    lowerBody.receiveShadow = true;
    lowerBody.userData.paintPart = true;

    const upperBody = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.8, 5.8), wallMat);
    upperBody.position.set(0.6, 4.9, -0.2);
    upperBody.castShadow = castShadow;
    upperBody.userData.paintPart = true;

    const lowerRoof = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.24, 7.6), trimMat);
    lowerRoof.position.y = 3.55;
    const upperRoof = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.24, 6.6), trimMat);
    upperRoof.position.set(0.6, 6.38, -0.2);

    const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.4, 0.12), trimMat);
    door.position.set(-2.2, 1.5, 3.42);
    const win1 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.9, 0.1), glassMat);
    win1.position.set(1.5, 1.9, 3.42);
    const win2 = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.7, 0.1), glassMat);
    win2.position.set(0.6, 4.9, 2.72);

    group.add(foundation, lowerBody, upperBody, lowerRoof, upperRoof, door, win1, win2);
    return group;
  }

  if (pType === 'garage') {
    const wallMat = new THREE.MeshStandardMaterial({
      color: record.color,
      map: tex.stoneTex,
      roughness: 0.72,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: secColor,
      metalness: 0.78,
      roughness: 0.28,
    });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(9.2, 4.2, 0.35), wallMat);
    backWall.position.set(0, 2.1, -4.4);
    backWall.castShadow = castShadow;
    backWall.userData.paintPart = true;

    for (const sx of [-4.45, 4.45]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.2, 9.0), wallMat);
      side.position.set(sx, 2.1, 0);
      side.castShadow = castShadow;
      side.userData.paintPart = true;
      group.add(side);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.35, 9.4), steelMat);
    roof.position.y = 4.35;
    roof.castShadow = castShadow;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.55, 0.3), steelMat);
    beam.position.set(0, 3.9, 4.35);
    const lightBar = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.1, 0.2),
      new THREE.MeshBasicMaterial({ color: 0xfef3c7 }),
    );
    lightBar.position.set(0, 4.12, 0);
    group.add(backWall, roof, beam, lightBar);
    return group;
  }

  if (pType === 'fountain') {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: record.color,
      map: tex.marbleTex,
      roughness: 0.42,
      metalness: 0.08,
    });
    const pts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(2.2, 0),
      new THREE.Vector2(2.35, 0.55),
      new THREE.Vector2(2.1, 0.62),
      new THREE.Vector2(2.0, 0.32),
      new THREE.Vector2(0.45, 0.32),
      new THREE.Vector2(0.35, 1.35),
      new THREE.Vector2(1.05, 1.55),
      new THREE.Vector2(0.95, 1.68),
      new THREE.Vector2(0.2, 1.5),
      new THREE.Vector2(0.15, 2.2),
      new THREE.Vector2(0.01, 2.25),
    ];
    const basin = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), stoneMat);
    basin.castShadow = castShadow;
    basin.receiveShadow = true;
    basin.userData.paintPart = true;
    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(2.0, 2.0, 0.04, 24),
      new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        roughness: 0.06,
        metalness: 0.15,
        transparent: true,
        opacity: 0.72,
      }),
    );
    water.position.y = 0.42;
    group.add(basin, water);
    return group;
  }

  if (pType === 'bench') {
    const woodMat = new THREE.MeshStandardMaterial({
      color: record.color,
      map: tex.woodTex,
      roughness: 0.58,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: secColor,
      metalness: 0.8,
      roughness: 0.35,
    });
    for (const sx of [-0.72, 0.72]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.54), ironMat);
      leg.position.set(sx, 0.225, 0);
      const backIron = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 0.06), ironMat);
      backIron.position.set(sx, 0.65, -0.24);
      backIron.rotation.x = -0.14;
      group.add(leg, backIron);
    }
    for (let i = 0; i < 3; i += 1) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.04, 0.14), woodMat);
      slat.position.set(0, 0.46, -0.16 + i * 0.16);
      slat.castShadow = castShadow;
      slat.userData.paintPart = true;
      group.add(slat);
    }
    for (let i = 0; i < 2; i += 1) {
      const bSlat = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.12, 0.04), woodMat);
      bSlat.position.set(0, 0.64 + i * 0.16, -0.22 - i * 0.02);
      bSlat.rotation.x = -0.14;
      bSlat.userData.paintPart = true;
      group.add(bSlat);
    }
    return group;
  }

  if (pType === 'traffic_light') {
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.82,
      roughness: 0.3,
    });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 4.8, 12), poleMat);
    pole.position.y = 2.4;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.1), poleMat);
    arm.position.set(1.05, 4.65, 0);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.05, 0.28), poleMat);
    housing.position.set(1.85, 4.2, 0);
    group.add(pole, arm, housing);
    const lensColors = [0xef4444, 0xf59e0b, 0x22c55e];
    for (let i = 0; i < 3; i += 1) {
      const lens = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 12, 10),
        new THREE.MeshBasicMaterial({ color: lensColors[i] }),
      );
      lens.position.set(1.85, 4.5 - i * 0.3, 0.13);
      group.add(lens);
    }
    return group;
  }

  if (pType === 'fence') {
    const railMat = new THREE.MeshStandardMaterial({
      color: record.color,
      map: tex.woodTex,
      roughness: 0.68,
    });
    for (const sx of [-1.4, 0, 1.4]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.15, 0.11), railMat);
      post.position.set(sx, 0.575, 0);
      post.castShadow = castShadow;
      post.userData.paintPart = true;
      group.add(post);
    }
    for (const ry of [0.38, 0.86]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.1, 0.05), railMat);
      rail.position.set(0, ry, 0);
      rail.castShadow = castShadow;
      rail.userData.paintPart = true;
      group.add(rail);
    }
    return group;
  }

  // Fallback check for road, road_curve, ramp, gate, building, street_lamp, cone, robot, drone, primitives
  void roadTex;
  void checkerTex;
  return null;
}
