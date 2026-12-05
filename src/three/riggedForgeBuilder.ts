import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ForgeBlueprint, ForgePartSpec } from '../types/forge';

export interface RiggedForgeResult {
  group: THREE.Group;
  animations: THREE.AnimationClip[];
  blueprint: ForgeBlueprint;
}

function makeMat(
  colorHex: string | number,
  metalness: number,
  roughness: number,
  opts?: {
    clearcoat?: number;
    clearcoatRoughness?: number;
    emissive?: string | number;
    emissiveIntensity?: number;
    transparent?: boolean;
    opacity?: number;
    side?: THREE.Side;
  },
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(colorHex),
    metalness: THREE.MathUtils.clamp(metalness, 0, 1),
    roughness: THREE.MathUtils.clamp(roughness, 0.04, 1),
    clearcoat: opts?.clearcoat ?? 0,
    clearcoatRoughness: opts?.clearcoatRoughness ?? 0.14,
    emissive:
      opts?.emissive !== undefined ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts?.emissiveIntensity ?? 0,
    transparent: opts?.transparent ?? (opts?.opacity !== undefined && opts.opacity < 0.99),
    opacity: opts?.opacity ?? 1,
    side: opts?.side ?? THREE.FrontSide,
  });
}

function roundedBox(
  w: number,
  h: number,
  d: number,
  radius = 0.04,
  segments = 3,
): THREE.BufferGeometry {
  const minDim = Math.max(0.01, Math.min(w, h, d));
  const clampedRadius = Math.min(radius, minDim * 0.42);
  return new RoundedBoxGeometry(
    Math.max(0.015, w),
    Math.max(0.015, h),
    Math.max(0.015, d),
    segments,
    clampedRadius,
  );
}

function createExtrudedProfile(
  points: [number, number][],
  widthX: number,
  bevelSize = 0.04,
): THREE.ExtrudeGeometry {
  const safePts: [number, number][] =
    points.length >= 3
      ? points
      : [
          [-0.5, -0.3],
          [0.5, -0.3],
          [0.4, 0.3],
          [-0.4, 0.3],
        ];
  const shape = new THREE.Shape();
  shape.moveTo(safePts[0][0], safePts[0][1]);
  for (let i = 1; i < safePts.length; i += 1) {
    shape.lineTo(safePts[i][0], safePts[i][1]);
  }
  shape.closePath();

  const safeBevel = Math.min(bevelSize, Math.max(0.005, widthX * 0.25));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, widthX - safeBevel * 2),
    bevelEnabled: safeBevel > 0.004,
    bevelThickness: safeBevel,
    bevelSize: safeBevel,
    bevelSegments: 3,
    curveSegments: 10,
  });
  // Map Shape X->Z, Shape Y->Y, extrude centered across X
  geo.rotateY(Math.PI / 2);
  geo.translate(-(widthX - safeBevel * 2) * 0.5, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

function snapGroupBottomToZero(group: THREE.Object3D): void {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  if (Number.isFinite(box.min.y)) {
    group.position.y -= box.min.y;
    group.updateMatrixWorld(true);
  }
}

function buildDetailedWheel(
  name: string,
  radius: number,
  width: number,
  spokes: number,
  isLeftSide: boolean,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  caliperMat: THREE.Material,
  rotorMat: THREE.Material,
): THREE.Group {
  const wheelGroup = new THREE.Group();
  wheelGroup.name = name;

  // Sculpted tire profile via Lathe (rounded sidewalls + clean shoulder, zero cartoonish sticks!)
  const rimR = radius * 0.68;
  const halfW = width * 0.5;
  const lathePts = [
    new THREE.Vector2(rimR, -halfW * 0.88),
    new THREE.Vector2(radius * 0.94, -halfW),
    new THREE.Vector2(radius, -halfW * 0.72),
    new THREE.Vector2(radius, halfW * 0.72),
    new THREE.Vector2(radius * 0.94, halfW),
    new THREE.Vector2(rimR, halfW * 0.88),
    new THREE.Vector2(rimR, -halfW * 0.88),
  ];
  const tireGeo = new THREE.LatheGeometry(lathePts, 32);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.name = `${name}_Tire`;
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  wheelGroup.add(tireMesh);

  // Subtle tread grooves via thin outer ring bands
  for (const zOff of [-halfW * 0.42, 0, halfW * 0.42]) {
    const groove = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.994, 0.007, 6, 32),
      tireMat,
    );
    groove.rotation.y = Math.PI / 2;
    groove.position.x = zOff;
    wheelGroup.add(groove);
  }

  // Concave metallic rim lip & inner barrel
  const barrelGeo = new THREE.CylinderGeometry(rimR, rimR, width * 0.86, 28, 1, true);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrelMesh = new THREE.Mesh(barrelGeo, rimMat);
  barrelMesh.name = `${name}_RimBarrel`;
  wheelGroup.add(barrelMesh);

  const lipRing = new THREE.Mesh(
    new THREE.TorusGeometry(rimR, 0.018, 10, 32),
    rimMat,
  );
  lipRing.rotation.y = Math.PI / 2;
  lipRing.position.x = isLeftSide ? halfW * 0.44 : -halfW * 0.44;
  wheelGroup.add(lipRing);

  // Ventilated brake rotor & multi-piston caliper
  const rotor = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR * 0.76, rimR * 0.76, 0.032, 24),
    rotorMat,
  );
  rotor.rotation.z = Math.PI / 2;
  rotor.name = `${name}_BrakeRotor`;
  rotor.position.x = isLeftSide ? width * 0.1 : -width * 0.1;
  wheelGroup.add(rotor);

  const caliper = new THREE.Mesh(
    roundedBox(0.07, rimR * 0.44, rimR * 0.25, 0.018),
    caliperMat,
  );
  caliper.name = `${name}_BrakeCaliper`;
  caliper.position.set(
    isLeftSide ? width * 0.2 : -width * 0.2,
    rimR * 0.34,
    -rimR * 0.34,
  );
  wheelGroup.add(caliper);

  // Forged Y/split spoke design on outer face
  const faceX = isLeftSide ? halfW * 0.42 : -halfW * 0.42;
  const hubCap = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR * 0.22, rimR * 0.24, 0.055, 18),
    rimMat,
  );
  hubCap.name = `${name}_HubCap`;
  hubCap.rotation.z = Math.PI / 2;
  hubCap.position.x = faceX;
  wheelGroup.add(hubCap);

  const spokeLen = rimR * 0.88;
  const spokeGeo = roundedBox(0.036, spokeLen, 0.042, 0.01);
  for (let s = 0; s < spokes; s += 1) {
    const a = (s / spokes) * Math.PI * 2;
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.name = `${name}_Spoke_${s + 1}`;
    spoke.position.set(faceX, Math.cos(a) * (spokeLen * 0.5), Math.sin(a) * (spokeLen * 0.5));
    spoke.rotation.x = a;
    wheelGroup.add(spoke);
  }

  return wheelGroup;
}

function buildEngineFan(
  name: string,
  radius: number,
  bladeMat: THREE.Material,
  hubMat: THREE.Material,
): THREE.Group {
  const fan = new THREE.Group();
  fan.name = name;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.24, radius * 0.24, 0.035, 16), hubMat);
  hub.rotation.x = Math.PI / 2;
  fan.add(hub);

  const bladeCount = 7;
  const bladeGeo = roundedBox(radius * 0.72, radius * 0.2, 0.012, 0.004);
  for (let i = 0; i < bladeCount; i += 1) {
    const a = (i / bladeCount) * Math.PI * 2;
    const bPivot = new THREE.Group();
    bPivot.rotation.z = a;
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.x = radius * 0.5;
    blade.rotation.x = 0.44;
    bPivot.add(blade);
    fan.add(bPivot);
  }
  return fan;
}

function attachCustomPartsToGroup(
  root: THREE.Group,
  parts: ForgePartSpec[],
  clearcoat: number,
): {
  spinX: THREE.Object3D[];
  spinY: THREE.Object3D[];
  spinZ: THREE.Object3D[];
  doorPivots: THREE.Object3D[];
  lidPivots: THREE.Object3D[];
  bobNodes: THREE.Object3D[];
} {
  const nodeMap = new Map<string, THREE.Group>();
  const spinX: THREE.Object3D[] = [];
  const spinY: THREE.Object3D[] = [];
  const spinZ: THREE.Object3D[] = [];
  const doorPivots: THREE.Object3D[] = [];
  const lidPivots: THREE.Object3D[] = [];
  const bobNodes: THREE.Object3D[] = [];

  for (const part of parts) {
    const holder = new THREE.Group();
    holder.name = part.id || part.name;
    holder.position.set(part.position[0], part.position[1], part.position[2]);
    holder.rotation.set(
      THREE.MathUtils.degToRad(part.rotationDeg[0]),
      THREE.MathUtils.degToRad(part.rotationDeg[1]),
      THREE.MathUtils.degToRad(part.rotationDeg[2]),
    );

    const [sx, sy, sz] = part.scale;
    let geo: THREE.BufferGeometry;

    if (part.shape === 'sphere') {
      geo = new THREE.SphereGeometry(0.5, 24, 18);
      geo.scale(sx, sy, sz);
    } else if (part.shape === 'cylinder') {
      geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 24);
      geo.scale(sx, sy, sz);
    } else if (part.shape === 'capsule') {
      const r = Math.max(0.05, Math.min(sx, sz) * 0.5);
      const bodyLen = Math.max(0.02, sy - r * 2);
      geo = new THREE.CapsuleGeometry(r, bodyLen, 8, 18);
      if (Math.abs(sx - sz) > 0.02) {
        geo.scale(sx / (r * 2), 1, sz / (r * 2));
      }
    } else if (part.shape === 'cone') {
      geo = new THREE.ConeGeometry(0.5, 1, 22);
      geo.scale(sx, sy, sz);
    } else if (part.shape === 'torus') {
      const majorR = Math.max(0.12, Math.max(sx, sy) * 0.38);
      const tubeR = Math.max(0.03, sz * 0.35);
      geo = new THREE.TorusGeometry(majorR, tubeR, 14, 28);
    } else if (part.shape === 'extrude' && part.profile2d && part.profile2d.length >= 3) {
      geo = createExtrudedProfile(part.profile2d, sx, Math.min(0.04, sx * 0.08));
    } else if (part.shape === 'box') {
      geo = new THREE.BoxGeometry(sx, sy, sz);
    } else {
      geo = roundedBox(sx, sy, sz, Math.min(0.05, Math.min(sx, sy, sz) * 0.16));
    }

    const mat = makeMat(part.material.color, part.material.metalness, part.material.roughness, {
      clearcoat: part.material.metalness > 0.3 ? clearcoat : clearcoat * 0.35,
      emissive: part.material.emissive,
      emissiveIntensity: part.material.emissiveIntensity ?? 0,
      opacity: part.material.opacity ?? 1,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = part.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    holder.add(mesh);

    if (part.motion === 'spin_x') {
      holder.userData.customSpinAxis = 'x';
      spinX.push(holder);
    } else if (part.motion === 'spin_y') {
      holder.userData.customSpinAxis = 'y';
      spinY.push(holder);
    } else if (part.motion === 'spin_z') {
      holder.userData.customSpinAxis = 'z';
      spinZ.push(holder);
    } else if (part.motion === 'swing_door') {
      holder.name = doorPivots.length === 0 ? 'Door_Main_Pivot' : `Door_${part.id}`;
      doorPivots.push(holder);
    } else if (part.motion === 'swing_lid') {
      holder.name = lidPivots.length === 0 ? 'BonnetPivot' : `Lid_${part.id}`;
      lidPivots.push(holder);
    } else if (part.motion === 'bob') {
      bobNodes.push(holder);
    }

    nodeMap.set(part.id, holder);
  }

  for (const part of parts) {
    const node = nodeMap.get(part.id);
    if (!node) continue;
    const parent = part.parentId ? nodeMap.get(part.parentId) : undefined;
    if (parent && parent !== node) {
      parent.add(node);
    } else {
      root.add(node);
    }
  }

  return { spinX, spinY, spinZ, doorPivots, lidPivots, bobNodes };
}

function buildCarRig(bp: ForgeBlueprint): RiggedForgeResult {
  const root = new THREE.Group();
  root.name = bp.title || 'Studio_Vehicle';

  const isSuv = bp.vehicleSpec.bodyStyle === 'suv' || bp.category === 'suv';
  const isTruck = bp.vehicleSpec.bodyStyle === 'truck' || bp.category === 'truck';
  const isTwoDoor = bp.vehicleSpec.doorCount === 2 && !isSuv && !isTruck;

  const L = Math.max(4.1, Math.min(5.4, bp.dimensions.length || (isSuv ? 4.88 : 4.65)));
  const W = Math.max(1.9, Math.min(2.38, bp.dimensions.width || (bp.vehicleSpec.hasWidebody ? 2.16 : 2.02)));
  const H = Math.max(1.22, Math.min(2.0, bp.dimensions.height || (isSuv ? 1.74 : 1.34)));
  const wheelRadius = isSuv || isTruck ? 0.41 : 0.36;
  const wheelWidth = 0.3;
  const groundClear = Math.max(0.14, wheelRadius * 0.46);

  const clearcoat = bp.styleMode === 'realistic' ? 0.92 : 0.3;
  const bodyMat = makeMat(bp.colors.primaryBody, 0.62, 0.18, { clearcoat, clearcoatRoughness: 0.1 });
  const trimMat = makeMat(bp.colors.secondaryTrim, 0.32, 0.42, { clearcoat: 0.25 });
  const accentMat = makeMat(bp.colors.accentGlow, 0.15, 0.18, {
    emissive: bp.colors.accentGlow,
    emissiveIntensity: 1.65,
  });
  const tailMat = makeMat('#ef4444', 0.18, 0.16, {
    emissive: '#ef4444',
    emissiveIntensity: 1.9,
  });
  const glassMat = makeMat('#0b1322', 0.1, 0.06, {
    clearcoat: 1,
    transparent: true,
    opacity: 0.44,
  });
  const leatherMat = makeMat(bp.colors.interiorLeather, 0.08, 0.62);
  const dashMat = makeMat('#11151d', 0.18, 0.55);
  const tireMat = makeMat('#0d1015', 0.04, 0.86);
  const rimMat = makeMat(bp.colors.rimMetal, 0.92, 0.16, { clearcoat: 0.4 });
  const caliperMat = makeMat(bp.colors.caliper, 0.6, 0.22, { clearcoat: 0.65 });
  const rotorMat = makeMat('#94a3b8', 0.88, 0.28);
  const engineMetalMat = makeMat('#cbd5e1', 0.9, 0.22);

  const frontAxleZ = L * 0.315;
  const rearAxleZ = -L * 0.315;
  const beltY = groundClear + (isSuv ? 0.72 : 0.56);
  const roofY = groundClear + H - wheelRadius * 0.06;
  const floorY = groundClear + 0.06;
  const frontZ = L * 0.475;
  const rearZ = -L * 0.475;
  const windshieldBaseZ = frontAxleZ - 0.24;
  const windshieldTopZ = windshieldBaseZ - (isSuv ? 0.58 : 0.76);
  const rearRoofZ = isSuv ? rearAxleZ - 0.22 : rearAxleZ + 0.06;
  const hoodFrontY = beltY - (isSuv ? 0.14 : 0.2);

  const headlampWhiteMat = makeMat('#f8fafc', 0.12, 0.08, {
    emissive: '#ffffff',
    emissiveIntensity: 2.2,
    clearcoat: 1,
  });
  const tailGlassMat = makeMat('#b91c1c', 0.18, 0.12, {
    emissive: '#ef4444',
    emissiveIntensity: 2.0,
    clearcoat: 1,
  });
  const blackGlossMat = makeMat('#0a0d12', 0.35, 0.12, { clearcoat: 0.95 });

  // 1. Continuous Watertight Sculpted Automotive Monocoque Shell (Zero gaps or sticks!)
  const chassisGroup = new THREE.Group();
  chassisGroup.name = 'Chassis_Body';

  const bodyProfile: [number, number][] = isTruck
    ? [
        [frontZ + 0.1, floorY + 0.04],
        [frontZ + 0.14, hoodFrontY * 0.72],
        [frontZ + 0.06, hoodFrontY],
        [windshieldBaseZ, beltY],
        [windshieldTopZ, roofY],
        [0.05, roofY],
        [0.0, beltY + 0.04],
        [rearZ - 0.06, beltY + 0.02],
        [rearZ - 0.1, floorY + 0.14],
        [rearZ + 0.02, floorY],
        [frontZ - 0.06, floorY],
      ]
    : [
        [frontZ + 0.12, floorY + 0.04],
        [frontZ + 0.15, floorY + (hoodFrontY - floorY) * 0.58],
        [frontZ + 0.05, hoodFrontY],
        [windshieldBaseZ + 0.02, beltY],
        [windshieldTopZ, roofY],
        [rearRoofZ, roofY - (isSuv ? 0.03 : 0.08)],
        [rearZ + 0.08, beltY + 0.1],
        [rearZ - 0.08, beltY - 0.04],
        [rearZ - 0.11, floorY + 0.14],
        [rearZ + 0.02, floorY],
        [frontZ - 0.04, floorY],
      ];

  const shellGeo = createExtrudedProfile(bodyProfile, W * 0.84, 0.11);
  // Vertex-sculpt the extruded monocoque for realistic automotive tumblehome & nose/tail taper
  const sPos = shellGeo.getAttribute('position');
  for (let i = 0; i < sPos.count; i += 1) {
    let x = sPos.getX(i);
    const y = sPos.getY(i);
    const z = sPos.getZ(i);

    // Cabin tumblehome: smoothly narrow upper greenhouse above beltY
    if (y > beltY) {
      const tCabin = THREE.MathUtils.clamp((y - beltY) / Math.max(0.15, roofY - beltY), 0, 1);
      x *= 1 - tCabin * 0.18;
    }

    // Plan-view nose & tail aerodynamic corner wrap
    if (z > frontAxleZ) {
      const tFront = THREE.MathUtils.clamp((z - frontAxleZ) / Math.max(0.2, frontZ + 0.15 - frontAxleZ), 0, 1);
      x *= 1 - tFront * tFront * 0.12;
    } else if (z < rearAxleZ) {
      const tRear = THREE.MathUtils.clamp((rearAxleZ - z) / Math.max(0.2, rearAxleZ - (rearZ - 0.12)), 0, 1);
      x *= 1 - tRear * tRear * 0.11;
    }

    sPos.setX(i, x);
  }
  sPos.needsUpdate = true;
  shellGeo.computeVertexNormals();

  const monocoqueMesh = new THREE.Mesh(shellGeo, bodyMat);
  monocoqueMesh.name = 'SculptedBodyShell';
  monocoqueMesh.castShadow = true;
  monocoqueMesh.receiveShadow = true;
  chassisGroup.add(monocoqueMesh);

  // Full-width lower rocker panels & sculpted fender haunches
  const bodyCoreSideLen = Math.max(1.2, frontAxleZ - rearAxleZ - wheelRadius * 2.15);
  for (const sx of [-1, 1]) {
    const sideLower = new THREE.Mesh(
      roundedBox(0.14, beltY - floorY, bodyCoreSideLen, 0.05),
      bodyMat,
    );
    sideLower.name = sx < 0 ? 'BodySide_Right' : 'BodySide_Left';
    sideLower.position.set(sx * (W * 0.44), floorY + (beltY - floorY) * 0.5, 0);
    sideLower.castShadow = true;
    chassisGroup.add(sideLower);

    const sideSkirt = new THREE.Mesh(
      roundedBox(0.15, 0.12, bodyCoreSideLen * 1.04, 0.035),
      trimMat,
    );
    sideSkirt.name = sx < 0 ? 'SideSkirt_Right' : 'SideSkirt_Left';
    sideSkirt.position.set(sx * (W * 0.46), floorY + 0.05, 0);
    sideSkirt.castShadow = true;
    chassisGroup.add(sideSkirt);
  }

  // Smooth Curved Wheel Arch Fenders (front + rear)
  const flareW = bp.vehicleSpec.hasWidebody ? 0.24 : 0.17;
  const archProfile: [number, number][] = [
    [-wheelRadius * 1.18, 0.01],
    [-wheelRadius * 1.06, wheelRadius * 0.96],
    [-wheelRadius * 0.45, wheelRadius * 1.24],
    [wheelRadius * 0.45, wheelRadius * 1.24],
    [wheelRadius * 1.06, wheelRadius * 0.96],
    [wheelRadius * 1.18, 0.01],
    [wheelRadius * 0.96, 0.01],
    [wheelRadius * 0.86, wheelRadius * 0.72],
    [wheelRadius * 0.4, wheelRadius * 1.04],
    [-wheelRadius * 0.4, wheelRadius * 1.04],
    [-wheelRadius * 0.86, wheelRadius * 0.72],
    [-wheelRadius * 0.96, 0.01],
  ];

  for (const az of [frontAxleZ, rearAxleZ]) {
    for (const sx of [-1, 1]) {
      const archMesh = new THREE.Mesh(
        createExtrudedProfile(archProfile, flareW, 0.03),
        bodyMat,
      );
      archMesh.name = `FenderArch_${az > 0 ? 'Front' : 'Rear'}_${sx > 0 ? 'L' : 'R'}`;
      archMesh.position.set(sx * (W * 0.45), wheelRadius * 0.76, az);
      archMesh.castShadow = true;
      chassisGroup.add(archMesh);
    }
  }

  // Sculpted Front Bumper Fascia + Splitter + Recessed Grille + Multi-Element LED Headlights
  const frontBumper = new THREE.Mesh(
    roundedBox(W * 0.92, (hoodFrontY - floorY) * 0.85, 0.28, 0.08),
    bodyMat,
  );
  frontBumper.name = 'FrontBumper';
  frontBumper.position.set(0, floorY + (hoodFrontY - floorY) * 0.46, frontZ + 0.03);
  frontBumper.castShadow = true;
  chassisGroup.add(frontBumper);

  const frontSplitter = new THREE.Mesh(
    roundedBox(W * 0.96, 0.055, 0.3, 0.02),
    trimMat,
  );
  frontSplitter.name = 'FrontAeroSplitter';
  frontSplitter.position.set(0, floorY + 0.02, frontZ + 0.09);
  chassisGroup.add(frontSplitter);

  const grilleW = W * 0.46;
  const grilleH = Math.max(0.24, (hoodFrontY - floorY) * 0.52);
  const grilleBack = new THREE.Mesh(
    roundedBox(grilleW, grilleH, 0.09, 0.03),
    blackGlossMat,
  );
  grilleBack.name = 'FrontGrille';
  grilleBack.position.set(0, floorY + grilleH * 0.72, frontZ + 0.14);
  chassisGroup.add(grilleBack);

  const slatCount = bp.vehicleSpec.grilleStyle === 'panamericana' ? 11 : 6;
  for (let i = 0; i < slatCount; i += 1) {
    const offset = (i / (slatCount - 1) - 0.5) * (grilleW * 0.86);
    const slat = new THREE.Mesh(
      roundedBox(0.018, grilleH * 0.84, 0.03, 0.006),
      rimMat,
    );
    slat.position.set(offset, grilleBack.position.y, frontZ + 0.18);
    chassisGroup.add(slat);
  }

  for (const sx of [-1, 1]) {
    const intake = new THREE.Mesh(
      roundedBox(W * 0.19, grilleH * 0.6, 0.07, 0.025),
      blackGlossMat,
    );
    intake.position.set(sx * (W * 0.34), floorY + grilleH * 0.5, frontZ + 0.13);
    chassisGroup.add(intake);

    const hlPod = new THREE.Mesh(
      roundedBox(W * 0.22, 0.11, 0.16, 0.035),
      blackGlossMat,
    );
    hlPod.name = sx < 0 ? 'Headlight_R' : 'Headlight_L';
    hlPod.position.set(sx * (W * 0.34), hoodFrontY - 0.08, frontZ + 0.1);
    hlPod.rotation.y = sx * -0.16;
    chassisGroup.add(hlPod);

    // Twin crystal projector lenses inside headlight pod
    for (const px of [-0.04, 0.04]) {
      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.028, 0.03, 14),
        headlampWhiteMat,
      );
      lens.rotation.x = Math.PI / 2;
      lens.position.set(sx * (W * 0.34) + px, hoodFrontY - 0.075, frontZ + 0.17);
      chassisGroup.add(lens);
    }

    // Crisp DRL brow
    const drl = new THREE.Mesh(
      roundedBox(W * 0.2, 0.022, 0.035, 0.008),
      accentMat,
    );
    drl.position.set(sx * (W * 0.34), hoodFrontY - 0.045, frontZ + 0.175);
    drl.rotation.y = sx * -0.16;
    drl.rotation.z = sx * -0.08;
    chassisGroup.add(drl);
  }

  // Sculpted Rear Bumper + Diffuser + Full-Width Tail Light Clusters + Quad Exhausts
  const rearBumper = new THREE.Mesh(
    roundedBox(W * 0.92, (beltY - floorY) * 0.78, 0.28, 0.08),
    bodyMat,
  );
  rearBumper.name = 'RearBumper';
  rearBumper.position.set(0, floorY + (beltY - floorY) * 0.4, rearZ - 0.02);
  rearBumper.castShadow = true;
  chassisGroup.add(rearBumper);

  const diffuser = new THREE.Mesh(
    roundedBox(W * 0.86, 0.15, 0.2, 0.03),
    trimMat,
  );
  diffuser.name = 'RearDiffuser';
  diffuser.position.set(0, floorY + 0.07, rearZ - 0.11);
  chassisGroup.add(diffuser);

  const tailHousing = new THREE.Mesh(
    roundedBox(W * 0.84, 0.11, 0.06, 0.025),
    blackGlossMat,
  );
  tailHousing.name = 'RearTailHousing';
  tailHousing.position.set(0, beltY - 0.04, rearZ - 0.13);
  chassisGroup.add(tailHousing);

  const tailLightStrip = new THREE.Mesh(
    roundedBox(W * 0.8, 0.055, 0.035, 0.012),
    tailGlassMat,
  );
  tailLightStrip.name = 'RearTailLightBar';
  tailLightStrip.position.set(0, beltY - 0.04, rearZ - 0.15);
  chassisGroup.add(tailLightStrip);

  const pipeOffsets =
    bp.vehicleSpec.exhaustStyle === 'center_f1'
      ? [-0.09, 0.09]
      : [-W * 0.34, -W * 0.26, W * 0.26, W * 0.34];
  pipeOffsets.forEach((px, idx) => {
    const tip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.15, 16),
      rimMat,
    );
    tip.name = `ExhaustTip_${idx + 1}`;
    tip.rotation.x = Math.PI / 2;
    tip.position.set(px, floorY + 0.08, rearZ - 0.17);
    chassisGroup.add(tip);
  });

  // Flush Curved Greenhouse Glass (Front Windshield, Rear Glass, Side Windows) on top of Solid Shell
  const cabinRoofW = W * 0.68;
  const wsLen = Math.hypot(windshieldBaseZ - windshieldTopZ, roofY - beltY);
  const wsPitch = Math.atan2(windshieldBaseZ - windshieldTopZ, roofY - beltY);
  const windshield = new THREE.Mesh(
    roundedBox(cabinRoofW * 0.94, wsLen * 0.9, 0.03, 0.01),
    glassMat,
  );
  windshield.name = 'Windshield';
  windshield.position.set(0, (beltY + roofY) * 0.5 + 0.01, (windshieldBaseZ + windshieldTopZ) * 0.5 + 0.025);
  windshield.rotation.x = -wsPitch;
  chassisGroup.add(windshield);

  const rearGlassLen = Math.hypot(rearRoofZ - (rearZ + 0.12), roofY - beltY);
  const rearGlassPitch = Math.atan2(rearRoofZ - (rearZ + 0.12), roofY - beltY);
  const rearGlass = new THREE.Mesh(
    roundedBox(cabinRoofW * 0.9, rearGlassLen * 0.85, 0.03, 0.01),
    glassMat,
  );
  rearGlass.name = 'RearWindow';
  rearGlass.position.set(0, (beltY + roofY) * 0.5 + 0.02, (rearRoofZ + rearZ + 0.12) * 0.5 - 0.025);
  rearGlass.rotation.x = rearGlassPitch;
  chassisGroup.add(rearGlass);

  if (bp.vehicleSpec.hasSunroof) {
    const sunroof = new THREE.Mesh(
      roundedBox(cabinRoofW * 0.72, 0.03, Math.max(0.7, (windshieldTopZ - rearRoofZ) * 0.65), 0.015),
      blackGlossMat,
    );
    sunroof.name = 'PanoramicSunroof';
    sunroof.position.set(0, roofY + 0.005, (windshieldTopZ + rearRoofZ) * 0.5);
    chassisGroup.add(sunroof);
  }

  if (bp.vehicleSpec.spoilerStyle !== 'none') {
    const wingY = bp.vehicleSpec.spoilerStyle === 'roof_wing' ? roofY + 0.05 : beltY + 0.24;
    const wingZ = bp.vehicleSpec.spoilerStyle === 'roof_wing' ? rearRoofZ - 0.1 : rearZ + 0.04;
    const wingBlade = new THREE.Mesh(roundedBox(W * 0.84, 0.04, 0.22, 0.018), trimMat);
    wingBlade.name = 'RearSpoilerWing';
    wingBlade.position.set(0, wingY, wingZ);
    wingBlade.rotation.x = 0.12;
    chassisGroup.add(wingBlade);
  }

  root.add(chassisGroup);

  // 2. Detailed Interior Cabin
  const interior = new THREE.Group();
  interior.name = 'Interior_Cabin';

  const cabinConsole = new THREE.Mesh(roundedBox(0.28, 0.24, 1.55, 0.04), dashMat);
  cabinConsole.name = 'CenterConsole';
  cabinConsole.position.set(0, floorY + 0.18, 0.1);
  interior.add(cabinConsole);

  const dash = new THREE.Mesh(roundedBox(W * 0.78, 0.27, 0.42, 0.05), dashMat);
  dash.name = 'Dashboard';
  dash.position.set(0, floorY + 0.5, windshieldBaseZ - 0.34);
  interior.add(dash);

  const gaugeScreen = new THREE.Mesh(roundedBox(W * 0.42, 0.11, 0.035, 0.01), accentMat);
  gaugeScreen.name = 'DigitalCockpitDisplay';
  gaugeScreen.position.set(0.18, floorY + 0.62, windshieldBaseZ - 0.48);
  interior.add(gaugeScreen);

  const steerGroup = new THREE.Group();
  steerGroup.name = 'SteeringWheel';
  steerGroup.position.set(W * 0.22, floorY + 0.58, windshieldBaseZ - 0.62);
  steerGroup.rotation.x = -0.35;
  const steerRim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.024, 12, 24), leatherMat);
  const steerHub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 16), dashMat);
  steerHub.rotation.x = Math.PI / 2;
  steerGroup.add(steerRim, steerHub);
  interior.add(steerGroup);

  for (const sx of [-1, 1]) {
    const seat = new THREE.Group();
    seat.name = sx > 0 ? 'DriverSeat' : 'PassengerSeat';
    seat.position.set(sx * (W * 0.22), floorY + 0.14, 0.05);
    const cushion = new THREE.Mesh(roundedBox(0.46, 0.12, 0.48, 0.04), leatherMat);
    const backrest = new THREE.Mesh(roundedBox(0.44, 0.64, 0.12, 0.04), leatherMat);
    backrest.position.set(0, 0.36, -0.2);
    backrest.rotation.x = -0.18;
    const headrest = new THREE.Mesh(roundedBox(0.24, 0.17, 0.1, 0.04), leatherMat);
    headrest.position.set(0, 0.72, -0.27);
    seat.add(cushion, backrest, headrest);
    interior.add(seat);
  }

  if (!isTwoDoor) {
    const rearSeatBase = new THREE.Mesh(roundedBox(W * 0.7, 0.14, 0.46, 0.04), leatherMat);
    rearSeatBase.name = 'RearBenchSeat';
    rearSeatBase.position.set(0, floorY + 0.16, -0.78);
    const rearSeatBack = new THREE.Mesh(roundedBox(W * 0.7, 0.56, 0.12, 0.04), leatherMat);
    rearSeatBack.position.set(0, floorY + 0.46, -0.98);
    rearSeatBack.rotation.x = -0.16;
    interior.add(rearSeatBase, rearSeatBack);
  }
  root.add(interior);

  // 3. Engine Bay + V8 + Twin Spinning Radiator Cooling Fans
  const engineBay = new THREE.Group();
  engineBay.name = 'Engine_Bay';
  const engineCenterZ = frontAxleZ + 0.06;

  const bayTub = new THREE.Mesh(roundedBox(W * 0.68, 0.24, 0.9, 0.03), dashMat);
  bayTub.position.set(0, floorY + 0.2, engineCenterZ);
  engineBay.add(bayTub);

  const engineBlock = new THREE.Mesh(roundedBox(0.54, 0.26, 0.6, 0.04), engineMetalMat);
  engineBlock.name = 'V8_EngineBlock';
  engineBlock.position.set(0, floorY + 0.44, engineCenterZ);
  engineBay.add(engineBlock);

  const engineCover = new THREE.Mesh(roundedBox(0.44, 0.08, 0.52, 0.025), caliperMat);
  engineCover.name = 'EngineCover_TwinTurbo';
  engineCover.position.set(0, floorY + 0.58, engineCenterZ);
  engineBay.add(engineCover);

  for (const sx of [-0.25, 0.25]) {
    const intakePipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.044, 0.48, 14),
      engineMetalMat,
    );
    intakePipe.rotation.x = Math.PI / 2;
    intakePipe.position.set(sx, floorY + 0.5, engineCenterZ + 0.1);
    engineBay.add(intakePipe);
  }

  const fanL = buildEngineFan('EngineFan_L', 0.17, accentMat, engineMetalMat);
  fanL.position.set(0.2, floorY + 0.42, frontZ - 0.18);
  const fanR = buildEngineFan('EngineFan_R', 0.17, accentMat, engineMetalMat);
  fanR.position.set(-0.2, floorY + 0.42, frontZ - 0.18);
  engineBay.add(fanL, fanR);
  root.add(engineBay);

  // 4. Hinged Sculpted Bonnet
  const bonnetPivot = new THREE.Group();
  bonnetPivot.name = 'BonnetPivot';
  const bonnetHingeZ = windshieldBaseZ - 0.04;
  bonnetPivot.position.set(0, beltY + 0.02, bonnetHingeZ);

  const bonnetLen = Math.max(0.95, frontZ + 0.08 - bonnetHingeZ);
  const bonnetPanel = new THREE.Mesh(
    roundedBox(W * 0.78, 0.07, bonnetLen, 0.03),
    bodyMat,
  );
  bonnetPanel.name = 'Bonnet_Hood';
  bonnetPanel.position.set(0, 0, bonnetLen * 0.5);
  bonnetPanel.castShadow = true;
  bonnetPivot.add(bonnetPanel);

  if (bp.vehicleSpec.hasHoodScoop) {
    const powerDome = new THREE.Mesh(
      roundedBox(W * 0.34, 0.065, bonnetLen * 0.62, 0.025),
      trimMat,
    );
    powerDome.name = 'HoodPowerScoop';
    powerDome.position.set(0, 0.045, bonnetLen * 0.48);
    bonnetPivot.add(powerDome);
  }
  root.add(bonnetPivot);

  // 5. Hinged Doors with Mirrors & Flush Glass
  const doorPivots: { group: THREE.Group; isLeft: boolean }[] = [];
  const cabinLen = Math.max(1.2, windshieldBaseZ - rearRoofZ + 0.15);
  const frontDoorLen = isTwoDoor ? cabinLen * 0.78 : cabinLen * 0.48;
  const frontDoorHingeZ = windshieldBaseZ - 0.08;

  const buildDoor = (
    doorName: string,
    hingeZ: number,
    doorLen: number,
    isLeft: boolean,
    includeMirror: boolean,
  ) => {
    const sx = isLeft ? 1 : -1;
    const pivot = new THREE.Group();
    pivot.name = doorName;
    pivot.position.set(sx * (W * 0.47), floorY + 0.08, hingeZ);

    const doorH = beltY - (floorY + 0.08);
    const panel = new THREE.Mesh(roundedBox(0.085, doorH, doorLen, 0.03), bodyMat);
    panel.name = `${doorName}_OuterPanel`;
    panel.position.set(0, doorH * 0.5, -doorLen * 0.5);
    panel.castShadow = true;
    pivot.add(panel);

    const innerCard = new THREE.Mesh(
      roundedBox(0.04, doorH * 0.84, doorLen * 0.9, 0.015),
      leatherMat,
    );
    innerCard.position.set(-sx * 0.045, doorH * 0.5, -doorLen * 0.5);
    pivot.add(innerCard);

    const handle = new THREE.Mesh(roundedBox(0.035, 0.035, 0.16, 0.012), trimMat);
    handle.position.set(sx * 0.048, doorH * 0.78, -doorLen * 0.76);
    pivot.add(handle);

    const winH = roofY - beltY - 0.08;
    const windowGlass = new THREE.Mesh(
      roundedBox(0.025, winH, doorLen * 0.85, 0.008),
      glassMat,
    );
    windowGlass.position.set(-sx * 0.035, doorH + winH * 0.48, -doorLen * 0.5);
    pivot.add(windowGlass);

    if (includeMirror) {
      const mirrorCap = new THREE.Mesh(roundedBox(0.14, 0.09, 0.11, 0.03), trimMat);
      mirrorCap.name = `${doorName}_Mirror`;
      mirrorCap.position.set(sx * 0.09, doorH + 0.05, -0.14);
      pivot.add(mirrorCap);
    }

    root.add(pivot);
    doorPivots.push({ group: pivot, isLeft });
  };

  buildDoor('Door_FL_Pivot', frontDoorHingeZ, frontDoorLen, true, true);
  buildDoor('Door_FR_Pivot', frontDoorHingeZ, frontDoorLen, false, true);
  if (!isTwoDoor) {
    const rearDoorHingeZ = frontDoorHingeZ - frontDoorLen - 0.04;
    const rearDoorLen = Math.max(0.68, frontDoorLen * 0.82);
    buildDoor('Door_RL_Pivot', rearDoorHingeZ, rearDoorLen, true, false);
    buildDoor('Door_RR_Pivot', rearDoorHingeZ, rearDoorLen, false, false);
  }

  // 6. Hinged Boot / Trunk Lid
  const bootPivot = new THREE.Group();
  bootPivot.name = 'BootPivot';
  const bootHingeZ = isSuv ? rearRoofZ : rearAxleZ - 0.1;
  const bootHingeY = isSuv ? roofY - 0.04 : beltY + 0.04;
  bootPivot.position.set(0, bootHingeY, bootHingeZ);

  const bootDepth = Math.max(0.45, Math.abs(bootHingeZ - (rearZ + 0.05)));
  const bootHeight = isSuv ? roofY - beltY + 0.2 : 0.28;
  const bootLid = new THREE.Mesh(
    roundedBox(W * 0.78, isSuv ? bootHeight : 0.08, bootDepth, 0.03),
    bodyMat,
  );
  bootLid.name = 'Boot_TrunkLid';
  bootLid.position.set(0, isSuv ? -bootHeight * 0.48 : -0.02, -bootDepth * 0.5);
  bootLid.castShadow = true;
  bootPivot.add(bootLid);

  const tailBar = new THREE.Mesh(roundedBox(W * 0.74, 0.065, 0.05, 0.015), tailMat);
  tailBar.name = 'RearTailLightBar';
  tailBar.position.set(0, isSuv ? -bootHeight * 0.78 : -0.08, -bootDepth - 0.02);
  bootPivot.add(tailBar);
  root.add(bootPivot);

  // 7. Four Detailed Lathe Wheels
  const wheelTrackX = W * 0.47 - wheelWidth * 0.32;
  const wheels = [
    { name: 'Wheel_FL', x: wheelTrackX, z: frontAxleZ, left: true },
    { name: 'Wheel_FR', x: -wheelTrackX, z: frontAxleZ, left: false },
    { name: 'Wheel_RL', x: wheelTrackX, z: rearAxleZ, left: true },
    { name: 'Wheel_RR', x: -wheelTrackX, z: rearAxleZ, left: false },
  ];
  const wheelGroups: THREE.Group[] = [];
  for (const w of wheels) {
    const wg = buildDetailedWheel(
      w.name,
      wheelRadius,
      wheelWidth,
      bp.vehicleSpec.wheelSpokes,
      w.left,
      tireMat,
      rimMat,
      caliperMat,
      rotorMat,
    );
    wg.position.set(w.x, wheelRadius, w.z);
    root.add(wg);
    wheelGroups.push(wg);
  }

  if (bp.customParts.length > 0) {
    attachCustomPartsToGroup(root, bp.customParts, clearcoat);
  }

  snapGroupBottomToZero(root);

  // Keyframe Animations
  const spinClipTracks: THREE.KeyframeTrack[] = [];
  const q0 = new THREE.Quaternion();
  const qHalf = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  const qFull = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI * 2);

  for (const wg of wheelGroups) {
    spinClipTracks.push(
      new THREE.QuaternionKeyframeTrack(
        `${wg.name}.quaternion`,
        [0, 0.6, 1.2],
        [q0.x, q0.y, q0.z, q0.w, qHalf.x, qHalf.y, qHalf.z, qHalf.w, qFull.x, qFull.y, qFull.z, qFull.w],
      ),
    );
  }

  const f0 = new THREE.Quaternion();
  const fHalf = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI);
  const fFull = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * 2);
  for (const fan of [fanL, fanR]) {
    spinClipTracks.push(
      new THREE.QuaternionKeyframeTrack(
        `${fan.name}.quaternion`,
        [0, 0.3, 0.6],
        [f0.x, f0.y, f0.z, f0.w, fHalf.x, fHalf.y, fHalf.z, fHalf.w, fFull.x, fFull.y, fFull.z, fFull.w],
      ),
    );
  }

  const doorTracks: THREE.KeyframeTrack[] = doorPivots.map((d) => {
    const qOpen = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      d.isLeft ? -1.02 : 1.02,
    );
    return new THREE.QuaternionKeyframeTrack(
      `${d.group.name}.quaternion`,
      [0, 0.8],
      [0, 0, 0, 1, qOpen.x, qOpen.y, qOpen.z, qOpen.w],
    );
  });

  const qBonnetOpen = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.88);
  const qBootOpen = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.02);

  return {
    group: root,
    animations: [
      new THREE.AnimationClip('SpinWheelsAndFans', 1.2, spinClipTracks),
      new THREE.AnimationClip('OpenDoors', 0.8, doorTracks),
      new THREE.AnimationClip('OpenBonnet', 0.8, [
        new THREE.QuaternionKeyframeTrack(
          'BonnetPivot.quaternion',
          [0, 0.8],
          [0, 0, 0, 1, qBonnetOpen.x, qBonnetOpen.y, qBonnetOpen.z, qBonnetOpen.w],
        ),
      ]),
      new THREE.AnimationClip('OpenBoot', 0.8, [
        new THREE.QuaternionKeyframeTrack(
          'BootPivot.quaternion',
          [0, 0.8],
          [0, 0, 0, 1, qBootOpen.x, qBootOpen.y, qBootOpen.z, qBootOpen.w],
        ),
      ]),
    ],
    blueprint: bp,
  };
}

function buildHouseRig(bp: ForgeBlueprint): RiggedForgeResult {
  const root = new THREE.Group();
  root.name = bp.title || 'Modern_Architectural_Villa';

  const W = Math.max(5.5, Math.min(11, bp.dimensions.width || 7.8));
  const D = Math.max(5.0, Math.min(10, bp.dimensions.length || 6.8));
  const floorH = 2.85;
  const totalFloors = bp.houseSpec.floors === 2 ? 2 : 1;

  const wallMat = makeMat(bp.colors.primaryBody, 0.05, 0.78);
  const trimMat = makeMat(bp.colors.secondaryTrim, 0.45, 0.36, { clearcoat: 0.2 });
  const glowMat = makeMat(bp.colors.accentGlow, 0.1, 0.2, {
    emissive: bp.colors.accentGlow,
    emissiveIntensity: 1.4,
  });
  const woodMat = makeMat('#8b5e3c', 0.08, 0.58);
  const sofaMat = makeMat(bp.colors.interiorLeather, 0.06, 0.76);
  const glassMat = makeMat('#7dd3fc', 0.12, 0.08, {
    clearcoat: 1,
    transparent: true,
    opacity: 0.34,
  });

  const baseSlab = new THREE.Mesh(roundedBox(W + 0.7, 0.22, D + 0.7, 0.04), trimMat);
  baseSlab.name = 'FoundationSlab';
  baseSlab.position.y = 0.11;
  baseSlab.receiveShadow = true;
  root.add(baseSlab);

  const wallT = 0.22;
  const backWall = new THREE.Mesh(
    roundedBox(W, floorH * totalFloors, wallT, 0.025),
    wallMat,
  );
  backWall.name = 'BackWall';
  backWall.position.set(0, 0.22 + floorH * totalFloors * 0.5, -D * 0.5 + wallT * 0.5);
  backWall.castShadow = true;
  root.add(backWall);

  for (const sx of [-1, 1]) {
    const sideWall = new THREE.Mesh(
      roundedBox(wallT, floorH * totalFloors, D - wallT * 2, 0.025),
      wallMat,
    );
    sideWall.name = sx > 0 ? 'LeftWall' : 'RightWall';
    sideWall.position.set(sx * (W * 0.5 - wallT * 0.5), 0.22 + floorH * totalFloors * 0.5, 0);
    sideWall.castShadow = true;
    root.add(sideWall);
  }

  const frontLeftWall = new THREE.Mesh(roundedBox(W * 0.34, floorH, wallT, 0.025), wallMat);
  frontLeftWall.position.set(-W * 0.33, 0.22 + floorH * 0.5, D * 0.5 - wallT * 0.5);
  const frontGlass = new THREE.Mesh(roundedBox(W * 0.32, floorH * 0.75, 0.06, 0.01), glassMat);
  frontGlass.name = 'PanoramicWindow';
  frontGlass.position.set(W * 0.3, 0.22 + floorH * 0.55, D * 0.5 - wallT * 0.5);
  root.add(frontLeftWall, frontGlass);

  // Balcony glass rail on 2nd floor
  if (totalFloors === 2 && bp.houseSpec.hasBalcony) {
    const balDeck = new THREE.Mesh(roundedBox(W * 0.94, 0.16, 1.3, 0.03), trimMat);
    balDeck.name = 'UpperBalconyDeck';
    balDeck.position.set(0, 0.22 + floorH, D * 0.5 + 0.52);
    const balRail = new THREE.Mesh(roundedBox(W * 0.92, 0.85, 0.04, 0.01), glassMat);
    balRail.name = 'BalconyGlassRail';
    balRail.position.set(0, 0.22 + floorH + 0.5, D * 0.5 + 1.12);
    root.add(balDeck, balRail);
  }

  const doorPivot = new THREE.Group();
  doorPivot.name = 'Door_Main_Pivot';
  const doorW = 1.22;
  const doorH = 2.25;
  doorPivot.position.set(-doorW * 0.5, 0.22, D * 0.5 - wallT * 0.5);

  const frontDoor = new THREE.Mesh(roundedBox(doorW, doorH, 0.09, 0.02), woodMat);
  frontDoor.name = 'FrontEntryDoor';
  frontDoor.position.set(doorW * 0.5, doorH * 0.5, 0);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 14), trimMat);
  knob.position.set(doorW * 0.86, doorH * 0.46, 0.065);
  doorPivot.add(frontDoor, knob);
  root.add(doorPivot);

  const garagePivot = new THREE.Group();
  garagePivot.name = 'BootPivot';
  garagePivot.position.set(W * 0.28, 0.22 + floorH * 0.8, D * 0.5 - wallT * 0.2);
  const garageDoor = new THREE.Mesh(roundedBox(W * 0.34, floorH * 0.72, 0.08, 0.02), trimMat);
  garageDoor.name = 'GarageRollerDoor';
  garageDoor.position.set(0, -floorH * 0.36, 0);
  garagePivot.add(garageDoor);
  root.add(garagePivot);

  const interior = new THREE.Group();
  interior.name = 'Interior_Furniture';

  const sofaBase = new THREE.Mesh(roundedBox(2.4, 0.42, 1.0, 0.06), sofaMat);
  sofaBase.name = 'LivingRoom_Sofa';
  sofaBase.position.set(-W * 0.16, 0.42, -D * 0.18);
  const sofaBack = new THREE.Mesh(roundedBox(2.4, 0.52, 0.22, 0.05), sofaMat);
  sofaBack.position.set(-W * 0.16, 0.74, -D * 0.18 - 0.38);
  interior.add(sofaBase, sofaBack);

  const tableTop = new THREE.Mesh(roundedBox(1.4, 0.07, 0.8, 0.02), woodMat);
  tableTop.name = 'Coffee_Table';
  tableTop.position.set(-W * 0.16, 0.62, D * 0.05);
  interior.add(tableTop);

  const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.075, 1.85, 14), trimMat);
  lampStem.position.set(-W * 0.38, 1.12, -D * 0.24);
  const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 0.34, 18), glowMat);
  lampShade.name = 'Designer_FloorLamp';
  lampShade.position.set(-W * 0.38, 2.08, -D * 0.24);
  interior.add(lampStem, lampShade);

  const ceilingFan = new THREE.Group();
  ceilingFan.name = 'EngineFan_L';
  ceilingFan.position.set(0, 0.22 + floorH - 0.24, 0);
  ceilingFan.rotation.x = Math.PI / 2;
  ceilingFan.add(buildEngineFan('CeilingFanBlades', 0.85, woodMat, trimMat));
  interior.add(ceilingFan);

  if (totalFloors === 2) {
    const midFloor = new THREE.Mesh(roundedBox(W - 0.4, 0.16, D - 0.4, 0.02), trimMat);
    midFloor.name = 'SecondFloor_Deck';
    midFloor.position.set(0, 0.22 + floorH, 0);
    interior.add(midFloor);

    const bed = new THREE.Mesh(roundedBox(1.85, 0.42, 2.2, 0.07), sofaMat);
    bed.name = 'Upstairs_Bed';
    bed.position.set(-W * 0.18, 0.22 + floorH + 0.3, -D * 0.16);
    interior.add(bed);
  }
  root.add(interior);

  const roofPivot = new THREE.Group();
  roofPivot.name = 'BonnetPivot';
  const roofBaseY = 0.22 + floorH * totalFloors;
  roofPivot.position.set(0, roofBaseY, -D * 0.5);

  const roofMesh = new THREE.Mesh(roundedBox(W + 0.8, 0.24, D + 0.8, 0.04), trimMat);
  roofMesh.name = 'Roof_Cap';
  roofMesh.position.set(0, 0.12, D * 0.5);
  roofMesh.castShadow = true;
  roofPivot.add(roofMesh);
  root.add(roofPivot);

  if (bp.customParts.length > 0) {
    attachCustomPartsToGroup(root, bp.customParts, 0.25);
  }

  snapGroupBottomToZero(root);

  const f0 = new THREE.Quaternion();
  const fHalf = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI);
  const fFull = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * 2);
  const qDoorOpen = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -1.35);
  const qRoofOpen = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.68);
  const qGarageOpen = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.35);

  return {
    group: root,
    animations: [
      new THREE.AnimationClip('SpinWheelsAndFans', 1.0, [
        new THREE.QuaternionKeyframeTrack(
          'EngineFan_L.quaternion',
          [0, 0.5, 1.0],
          [f0.x, f0.y, f0.z, f0.w, fHalf.x, fHalf.y, fHalf.z, fHalf.w, fFull.x, fFull.y, fFull.z, fFull.w],
        ),
      ]),
      new THREE.AnimationClip('OpenDoors', 0.8, [
        new THREE.QuaternionKeyframeTrack(
          'Door_Main_Pivot.quaternion',
          [0, 0.8],
          [0, 0, 0, 1, qDoorOpen.x, qDoorOpen.y, qDoorOpen.z, qDoorOpen.w],
        ),
      ]),
      new THREE.AnimationClip('OpenBonnet', 0.8, [
        new THREE.QuaternionKeyframeTrack(
          'BonnetPivot.quaternion',
          [0, 0.8],
          [0, 0, 0, 1, qRoofOpen.x, qRoofOpen.y, qRoofOpen.z, qRoofOpen.w],
        ),
      ]),
      new THREE.AnimationClip('OpenBoot', 0.8, [
        new THREE.QuaternionKeyframeTrack(
          'BootPivot.quaternion',
          [0, 0.8],
          [0, 0, 0, 1, qGarageOpen.x, qGarageOpen.y, qGarageOpen.z, qGarageOpen.w],
        ),
      ]),
    ],
    blueprint: bp,
  };
}

function buildHumanRig(bp: ForgeBlueprint): RiggedForgeResult {
  const root = new THREE.Group();
  root.name = bp.title || 'Articulated_Human';

  const hs = bp.humanSpec;
  const hScale = Math.max(1.2, Math.min(2.4, hs.height || bp.dimensions.height || 1.78)) / 1.78;
  const bulk =
    hs.buildType === 'heavy'
      ? 1.24
      : hs.buildType === 'slim'
        ? 0.84
        : hs.buildType === 'armored'
          ? 1.18
          : 1.0;

  const skinMat = makeMat(hs.skinTone, 0.04, 0.56);
  const hairMat = makeMat(hs.hairColor, 0.12, 0.58);
  const shirtMat = makeMat(hs.shirtColor, hs.outfitStyle === 'tactical' ? 0.35 : 0.06, 0.65);
  const jacketMat = makeMat(bp.colors.secondaryTrim, 0.25, 0.42, { clearcoat: 0.2 });
  const pantsMat = makeMat(hs.pantsColor, 0.06, 0.72);
  const shoeMat = makeMat(hs.shoesColor, 0.15, 0.45);
  const soleMat = makeMat('#0f172a', 0.08, 0.82);
  const darkEyeMat = makeMat('#111827', 0.2, 0.22);
  const scleraMat = makeMat('#f8fafc', 0.05, 0.25);
  const visorMat = makeMat(bp.colors.accentGlow, 0.7, 0.12, {
    emissive: bp.colors.accentGlow,
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.78,
  });

  // Pelvis Root (~0.92m up)
  const pelvisPivot = new THREE.Group();
  pelvisPivot.name = 'Pelvis_Root';
  pelvisPivot.position.set(0, 0.92 * hScale, 0);

  const pelvisMesh = new THREE.Mesh(
    roundedBox(0.28 * bulk, 0.16, 0.19 * bulk, 0.05),
    pantsMat,
  );
  pelvisMesh.name = 'Pelvis';
  pelvisMesh.castShadow = true;
  pelvisPivot.add(pelvisMesh);

  const belt = new THREE.Mesh(roundedBox(0.295 * bulk, 0.045, 0.205 * bulk, 0.012), soleMat);
  belt.position.y = 0.055;
  pelvisPivot.add(belt);

  // Torso Pivot
  const torsoPivot = new THREE.Group();
  torsoPivot.name = 'Torso_Pivot';
  torsoPivot.position.set(0, 0.08, 0);

  const abdomen = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15 * bulk, 0.13 * bulk, 0.24 * hScale, 18),
    shirtMat,
  );
  abdomen.scale.z = 0.68;
  abdomen.position.y = 0.11 * hScale;
  abdomen.castShadow = true;
  torsoPivot.add(abdomen);

  const chest = new THREE.Mesh(
    roundedBox(0.35 * bulk, 0.3 * hScale, 0.22 * bulk, 0.065),
    hs.hasJacket ? jacketMat : shirtMat,
  );
  chest.name = 'Torso_Chest';
  chest.position.y = 0.33 * hScale;
  chest.castShadow = true;
  torsoPivot.add(chest);

  if (hs.hasJacket) {
    const innerShirt = new THREE.Mesh(
      roundedBox(0.14 * bulk, 0.29 * hScale, 0.225 * bulk, 0.02),
      shirtMat,
    );
    innerShirt.position.set(0, 0.33 * hScale, 0.008);
    torsoPivot.add(innerShirt);
  }

  if (hs.hasBackpack) {
    const pack = new THREE.Mesh(
      roundedBox(0.26 * bulk, 0.36 * hScale, 0.14, 0.04),
      jacketMat,
    );
    pack.name = 'Tactical_Backpack';
    pack.position.set(0, 0.32 * hScale, -0.17 * bulk);
    pack.castShadow = true;
    torsoPivot.add(pack);
  }

  // Neck & Head Pivot
  const headPivot = new THREE.Group();
  headPivot.name = 'Head_Pivot';
  headPivot.position.set(0, 0.49 * hScale, 0);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.1, 14), skinMat);
  neck.position.y = 0.04;
  headPivot.add(neck);

  const headCranium = new THREE.Mesh(new THREE.SphereGeometry(0.112, 22, 18), skinMat);
  headCranium.name = 'Head_Cranium';
  headCranium.scale.set(0.88, 1.06, 0.96);
  headCranium.position.y = 0.17;
  headCranium.castShadow = true;
  headPivot.add(headCranium);

  // Subtle sculpted nose & realistic eyes (mature proportions, not cartoon)
  const nose = new THREE.Mesh(roundedBox(0.024, 0.038, 0.026, 0.008), skinMat);
  nose.position.set(0, 0.165, 0.106);
  headPivot.add(nose);

  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), skinMat);
    ear.scale.set(0.5, 1.15, 0.85);
    ear.position.set(sx * 0.098, 0.165, -0.005);
    headPivot.add(ear);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.015, 10, 10), scleraMat);
    sclera.scale.set(1.25, 0.72, 0.5);
    sclera.position.set(sx * 0.036, 0.184, 0.095);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 10), darkEyeMat);
    pupil.position.set(sx * 0.036, 0.184, 0.102);
    headPivot.add(sclera, pupil);
  }

  // Hair / Helmet / Cap
  if (hs.hairStyle === 'helmet') {
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.128, 22, 16), jacketMat);
    helmet.name = 'Head_Helmet';
    helmet.position.y = 0.185;
    headPivot.add(helmet);
  } else if (hs.hairStyle === 'cap') {
    const capCrown = new THREE.Mesh(
      new THREE.SphereGeometry(0.116, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
      jacketMat,
    );
    capCrown.position.y = 0.19;
    const capBrim = new THREE.Mesh(roundedBox(0.15, 0.018, 0.11, 0.008), jacketMat);
    capBrim.position.set(0, 0.215, 0.11);
    headPivot.add(capCrown, capBrim);
  } else if (hs.hairStyle !== 'none') {
    const hairTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.116, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hairMat,
    );
    hairTop.name = 'Hair_Style';
    hairTop.scale.set(0.92, 1.05, 1.0);
    hairTop.position.set(0, 0.188, -0.006);
    hairTop.rotation.x = -0.18;
    headPivot.add(hairTop);

    if (hs.hairStyle === 'long') {
      const hairBack = new THREE.Mesh(roundedBox(0.19, 0.24, 0.08, 0.035), hairMat);
      hairBack.position.set(0, 0.12, -0.075);
      headPivot.add(hairBack);
    }
  }

  if (hs.hasGlasses) {
    const glasses = new THREE.Mesh(roundedBox(0.145, 0.032, 0.025, 0.008), visorMat);
    glasses.name = 'Sunglasses_Visor';
    glasses.position.set(0, 0.185, 0.105);
    headPivot.add(glasses);
  }

  torsoPivot.add(headPivot);

  // Arms (`Arm_L_Pivot`, `Arm_R_Pivot`)
  const buildArm = (isLeft: boolean) => {
    const sx = isLeft ? 1 : -1;
    const armPivot = new THREE.Group();
    armPivot.name = isLeft ? 'Arm_L_Pivot' : 'Arm_R_Pivot';
    armPivot.position.set(sx * (0.21 * bulk), 0.44 * hScale, 0);

    const shoulder = new THREE.Mesh(
      new THREE.SphereGeometry(0.062 * bulk, 14, 14),
      hs.hasJacket ? jacketMat : shirtMat,
    );
    armPivot.add(shoulder);

    const upperArm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.048 * bulk, 0.2 * hScale, 8, 14),
      hs.hasJacket ? jacketMat : shirtMat,
    );
    upperArm.position.y = -0.14 * hScale;
    upperArm.castShadow = true;
    armPivot.add(upperArm);

    const forearmPivot = new THREE.Group();
    forearmPivot.name = isLeft ? 'Forearm_L_Pivot' : 'Forearm_R_Pivot';
    forearmPivot.position.set(0, -0.27 * hScale, 0);

    const forearmMat = hs.hasJacket ? jacketMat : skinMat;
    const forearm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.04 * bulk, 0.18 * hScale, 8, 14),
      forearmMat,
    );
    forearm.position.y = -0.12 * hScale;
    forearm.castShadow = true;
    forearmPivot.add(forearm);

    const hand = new THREE.Mesh(roundedBox(0.052, 0.09, 0.036, 0.015), skinMat);
    hand.name = isLeft ? 'Hand_Left' : 'Hand_Right';
    hand.position.y = -0.26 * hScale;
    forearmPivot.add(hand);

    armPivot.add(forearmPivot);
    torsoPivot.add(armPivot);
  };

  buildArm(true);
  buildArm(false);
  pelvisPivot.add(torsoPivot);

  // Legs (`Leg_L_Pivot`, `Leg_R_Pivot`)
  const buildLeg = (isLeft: boolean) => {
    const sx = isLeft ? 1 : -1;
    const legPivot = new THREE.Group();
    legPivot.name = isLeft ? 'Leg_L_Pivot' : 'Leg_R_Pivot';
    legPivot.position.set(sx * (0.095 * bulk), -0.05, 0);

    const thigh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.068 * bulk, 0.28 * hScale, 8, 16),
      pantsMat,
    );
    thigh.position.y = -0.2 * hScale;
    thigh.castShadow = true;
    legPivot.add(thigh);

    const calf = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.052 * bulk, 0.28 * hScale, 8, 16),
      pantsMat,
    );
    calf.position.y = -0.56 * hScale;
    calf.castShadow = true;
    legPivot.add(calf);

    const shoeUpper = new THREE.Mesh(roundedBox(0.1, 0.08, 0.24, 0.025), shoeMat);
    shoeUpper.name = isLeft ? 'Shoe_Left' : 'Shoe_Right';
    shoeUpper.position.set(0, -0.8 * hScale, 0.045);
    shoeUpper.castShadow = true;
    const midsole = new THREE.Mesh(roundedBox(0.105, 0.032, 0.25, 0.012), soleMat);
    midsole.position.set(0, -0.845 * hScale, 0.045);
    legPivot.add(shoeUpper, midsole);

    pelvisPivot.add(legPivot);
  };

  buildLeg(true);
  buildLeg(false);
  root.add(pelvisPivot);

  if (bp.customParts.length > 0) {
    attachCustomPartsToGroup(root, bp.customParts, 0.2);
  }

  snapGroupBottomToZero(root);

  // Keyframe Animations (`IdleAndWalk`, `RaiseArms`, `TurnHead`)
  const swingF = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.35);
  const swingB = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.35);
  const walkTracks: THREE.KeyframeTrack[] = [
    new THREE.QuaternionKeyframeTrack(
      'Leg_L_Pivot.quaternion',
      [0, 0.45, 0.9, 1.35, 1.8],
      [
        0, 0, 0, 1,
        swingF.x, swingF.y, swingF.z, swingF.w,
        0, 0, 0, 1,
        swingB.x, swingB.y, swingB.z, swingB.w,
        0, 0, 0, 1,
      ],
    ),
    new THREE.QuaternionKeyframeTrack(
      'Leg_R_Pivot.quaternion',
      [0, 0.45, 0.9, 1.35, 1.8],
      [
        0, 0, 0, 1,
        swingB.x, swingB.y, swingB.z, swingB.w,
        0, 0, 0, 1,
        swingF.x, swingF.y, swingF.z, swingF.w,
        0, 0, 0, 1,
      ],
    ),
    new THREE.QuaternionKeyframeTrack(
      'Arm_L_Pivot.quaternion',
      [0, 0.45, 0.9, 1.35, 1.8],
      [
        0, 0, 0, 1,
        swingB.x, swingB.y, swingB.z, swingB.w,
        0, 0, 0, 1,
        swingF.x, swingF.y, swingF.z, swingF.w,
        0, 0, 0, 1,
      ],
    ),
    new THREE.QuaternionKeyframeTrack(
      'Arm_R_Pivot.quaternion',
      [0, 0.45, 0.9, 1.35, 1.8],
      [
        0, 0, 0, 1,
        swingF.x, swingF.y, swingF.z, swingF.w,
        0, 0, 0, 1,
        swingB.x, swingB.y, swingB.z, swingB.w,
        0, 0, 0, 1,
      ],
    ),
  ];

  const raiseL = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 1.45);
  const raiseR = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -1.45);
  const raiseClip = new THREE.AnimationClip('RaiseArms', 0.8, [
    new THREE.QuaternionKeyframeTrack(
      'Arm_L_Pivot.quaternion',
      [0, 0.8],
      [0, 0, 0, 1, raiseL.x, raiseL.y, raiseL.z, raiseL.w],
    ),
    new THREE.QuaternionKeyframeTrack(
      'Arm_R_Pivot.quaternion',
      [0, 0.8],
      [0, 0, 0, 1, raiseR.x, raiseR.y, raiseR.z, raiseR.w],
    ),
  ]);

  const turnL = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.55);
  const headClip = new THREE.AnimationClip('TurnHead', 0.8, [
    new THREE.QuaternionKeyframeTrack(
      'Head_Pivot.quaternion',
      [0, 0.8],
      [0, 0, 0, 1, turnL.x, turnL.y, turnL.z, turnL.w],
    ),
  ]);

  return {
    group: root,
    animations: [
      new THREE.AnimationClip('IdleAndWalk', 1.8, walkTracks),
      raiseClip,
      headClip,
    ],
    blueprint: bp,
  };
}

function buildCustomRig(bp: ForgeBlueprint): RiggedForgeResult {
  const root = new THREE.Group();
  root.name = bp.title || 'Custom_3D_Asset';

  const partsToBuild: ForgePartSpec[] =
    bp.customParts.length > 0
      ? bp.customParts
      : [
          {
            id: 'base_body',
            name: 'Main Body',
            shape: 'rounded_box',
            position: [0, 0.5, 0],
            rotationDeg: [0, 0, 0],
            scale: [
              bp.dimensions.width || 1.4,
              bp.dimensions.height || 1.0,
              bp.dimensions.length || 1.4,
            ],
            material: {
              color: bp.colors.primaryBody,
              metalness: 0.45,
              roughness: 0.3,
            },
            motion: 'none',
          },
        ];

  const clearcoat = bp.styleMode === 'realistic' ? 0.65 : 0.2;
  const hooks = attachCustomPartsToGroup(root, partsToBuild, clearcoat);

  snapGroupBottomToZero(root);

  const animations: THREE.AnimationClip[] = [];
  const spinTracks: THREE.KeyframeTrack[] = [];

  const pushSpin = (nodes: THREE.Object3D[], axis: THREE.Vector3) => {
    const q0 = new THREE.Quaternion();
    const qHalf = new THREE.Quaternion().setFromAxisAngle(axis, Math.PI);
    const qFull = new THREE.Quaternion().setFromAxisAngle(axis, Math.PI * 2);
    for (const node of nodes) {
      spinTracks.push(
        new THREE.QuaternionKeyframeTrack(
          `${node.name}.quaternion`,
          [0, 0.5, 1.0],
          [q0.x, q0.y, q0.z, q0.w, qHalf.x, qHalf.y, qHalf.z, qHalf.w, qFull.x, qFull.y, qFull.z, qFull.w],
        ),
      );
    }
  };

  pushSpin(hooks.spinX, new THREE.Vector3(1, 0, 0));
  pushSpin(hooks.spinY, new THREE.Vector3(0, 1, 0));
  pushSpin(hooks.spinZ, new THREE.Vector3(0, 0, 1));

  if (spinTracks.length > 0) {
    animations.push(new THREE.AnimationClip('SpinWheelsAndFans', 1.0, spinTracks));
  }
  if (hooks.doorPivots.length > 0) {
    const qOpen = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -1.1);
    animations.push(
      new THREE.AnimationClip(
        'OpenDoors',
        0.8,
        hooks.doorPivots.map(
          (d) =>
            new THREE.QuaternionKeyframeTrack(
              `${d.name}.quaternion`,
              [0, 0.8],
              [0, 0, 0, 1, qOpen.x, qOpen.y, qOpen.z, qOpen.w],
            ),
        ),
      ),
    );
  }
  if (hooks.lidPivots.length > 0) {
    const qLid = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.9);
    animations.push(
      new THREE.AnimationClip(
        'OpenBonnet',
        0.8,
        hooks.lidPivots.map(
          (d) =>
            new THREE.QuaternionKeyframeTrack(
              `${d.name}.quaternion`,
              [0, 0.8],
              [0, 0, 0, 1, qLid.x, qLid.y, qLid.z, qLid.w],
            ),
        ),
      ),
    );
  }

  return { group: root, animations, blueprint: bp };
}

export function buildRiggedModelFromBlueprint(bp: ForgeBlueprint): RiggedForgeResult {
  if (bp.category === 'house' || bp.category === 'building') {
    return buildHouseRig(bp);
  }
  if (bp.category === 'human') {
    return buildHumanRig(bp);
  }
  if (bp.category === 'custom') {
    return buildCustomRig(bp);
  }
  return buildCarRig(bp);
}
