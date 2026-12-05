import * as THREE from 'three';
import { ForgeBlueprint } from '../types/forge';

export interface RiggedForgeResult {
  group: THREE.Group;
  animations: THREE.AnimationClip[];
  blueprint: ForgeBlueprint;
}

function makeMat(
  colorHex: string | number,
  metalness: number,
  roughness: number,
  opts?: { emissive?: string | number; emissiveIntensity?: number; transparent?: boolean; opacity?: number },
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    metalness,
    roughness,
    emissive: opts?.emissive !== undefined ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts?.emissiveIntensity ?? 0,
    transparent: opts?.transparent ?? false,
    opacity: opts?.opacity ?? 1,
  });
}

function createExtrudedProfile(
  points: [number, number][],
  widthX: number,
  bevelSize = 0.04,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: widthX,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 8,
  });
  // Rotate so 2D shape lies in Z-Y plane (length along +Z, height along +Y) and extrudes centered on X!
  geo.rotateY(Math.PI / 2);
  geo.translate(-widthX * 0.5, 0, 0);
  geo.computeVertexNormals();
  return geo;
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

  // Main rubber tire cylinder (axis along X)
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 28);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.name = `${name}_Tire`;
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  wheelGroup.add(tireMesh);

  // Sculpted tire tread blocks around circumference ("tire lines")
  const treadCount = 18;
  const treadGeo = new THREE.BoxGeometry(width * 0.84, 0.024, (2 * Math.PI * radius) / (treadCount * 2.1));
  for (let i = 0; i < treadCount; i += 1) {
    const a = (i / treadCount) * Math.PI * 2;
    const lug = new THREE.Mesh(treadGeo, tireMat);
    lug.name = `${name}_Tread`;
    lug.position.set(0, Math.cos(a) * radius, Math.sin(a) * radius);
    lug.rotation.x = a;
    wheelGroup.add(lug);
  }

  // Deep alloy rim barrel
  const rimRadius = radius * 0.67;
  const barrelGeo = new THREE.CylinderGeometry(rimRadius, rimRadius, width * 0.92, 24);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrelMesh = new THREE.Mesh(barrelGeo, rimMat);
  barrelMesh.name = `${name}_RimBarrel`;
  wheelGroup.add(barrelMesh);

  // Slotted Brake Rotor + Painted Caliper
  const rotorGeo = new THREE.CylinderGeometry(rimRadius * 0.78, rimRadius * 0.78, 0.04, 20);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotor = new THREE.Mesh(rotorGeo, rotorMat);
  rotor.name = `${name}_BrakeRotor`;
  rotor.position.x = isLeftSide ? width * 0.14 : -width * 0.14;
  wheelGroup.add(rotor);

  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, rimRadius * 0.44, rimRadius * 0.28),
    caliperMat,
  );
  caliper.name = `${name}_BrakeCaliper`;
  caliper.position.set(isLeftSide ? width * 0.24 : -width * 0.24, rimRadius * 0.34, -rimRadius * 0.35);
  wheelGroup.add(caliper);

  // Forged multi-spoke star pattern on outer face
  const faceX = isLeftSide ? width * 0.43 : -width * 0.43;
  const hubCap = new THREE.Mesh(
    new THREE.CylinderGeometry(rimRadius * 0.24, rimRadius * 0.24, 0.06, 14),
    rimMat,
  );
  hubCap.name = `${name}_HubCap`;
  hubCap.rotation.z = Math.PI / 2;
  hubCap.position.x = faceX;
  wheelGroup.add(hubCap);

  const spokeLen = rimRadius * 0.88;
  const spokeGeo = new THREE.BoxGeometry(0.045, spokeLen, 0.055);
  for (let s = 0; s < spokes; s += 1) {
    const a = (s / spokes) * Math.PI * 2;
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.name = `${name}_Spoke_${s + 1}`;
    spoke.position.set(faceX, Math.cos(a) * (spokeLen * 0.52), Math.sin(a) * (spokeLen * 0.52));
    spoke.rotation.x = a;
    wheelGroup.add(spoke);
  }

  return wheelGroup;
}

function buildEngineFan(name: string, radius: number, bladeMat: THREE.Material, hubMat: THREE.Material): THREE.Group {
  const fan = new THREE.Group();
  fan.name = name;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.26, radius * 0.26, 0.04, 14), hubMat);
  hub.rotation.x = Math.PI / 2;
  fan.add(hub);

  const bladeCount = 7;
  const bladeGeo = new THREE.BoxGeometry(radius * 0.78, radius * 0.22, 0.015);
  for (let i = 0; i < bladeCount; i += 1) {
    const a = (i / bladeCount) * Math.PI * 2;
    const bPivot = new THREE.Group();
    bPivot.rotation.z = a;
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.x = radius * 0.52;
    blade.rotation.x = 0.42;
    bPivot.add(blade);
    fan.add(bPivot);
  }
  return fan;
}

function buildCarRig(bp: ForgeBlueprint): RiggedForgeResult {
  const root = new THREE.Group();
  root.name = bp.title || 'Anime_Widebody_Vehicle';

  const isSuv = bp.vehicleSpec.bodyStyle === 'suv' || bp.category === 'suv';
  const isTruck = bp.vehicleSpec.bodyStyle === 'truck' || bp.category === 'truck';
  const isTwoDoor = bp.vehicleSpec.doorCount === 2 && !isSuv && !isTruck;

  const L = Math.max(4.1, Math.min(5.4, bp.dimensions.length || (isSuv ? 4.88 : 4.65)));
  const W = Math.max(1.9, Math.min(2.38, bp.dimensions.width || (bp.vehicleSpec.hasWidebody ? 2.18 : 2.02)));
  const H = Math.max(1.22, Math.min(2.0, bp.dimensions.height || (isSuv ? 1.74 : 1.34)));
  const wheelRadius = isSuv || isTruck ? 0.41 : 0.36;
  const wheelWidth = 0.31;
  const groundClear = Math.max(0.14, wheelRadius * 0.48);

  const bodyMat = makeMat(bp.colors.primaryBody, 0.55, 0.22);
  const trimMat = makeMat(bp.colors.secondaryTrim, 0.4, 0.48);
  const accentMat = makeMat(bp.colors.accentGlow, 0.2, 0.2, {
    emissive: bp.colors.accentGlow,
    emissiveIntensity: 1.8,
  });
  const tailMat = makeMat('#ef4444', 0.2, 0.2, {
    emissive: '#ef4444',
    emissiveIntensity: 2.1,
  });
  const glassMat = makeMat('#0f172a', 0.85, 0.08, {
    transparent: true,
    opacity: 0.42,
  });
  const leatherMat = makeMat(bp.colors.interiorLeather, 0.15, 0.62);
  const dashMat = makeMat('#151922', 0.25, 0.55);
  const tireMat = makeMat('#0d1016', 0.08, 0.88);
  const rimMat = makeMat(bp.colors.rimMetal, 0.88, 0.2);
  const caliperMat = makeMat(bp.colors.caliper, 0.65, 0.28);
  const rotorMat = makeMat('#94a3b8', 0.85, 0.32);
  const engineMetalMat = makeMat('#cbd5e1', 0.88, 0.24);
  const exhaustGlowMat = makeMat('#38bdf8', 0.7, 0.2, {
    emissive: bp.colors.accentGlow,
    emissiveIntensity: 0.8,
  });

  const frontAxleZ = L * 0.315;
  const rearAxleZ = -L * 0.315;
  const beltY = groundClear + (isSuv ? 0.74 : 0.56);
  const roofY = groundClear + H - wheelRadius * 0.12;
  const floorY = groundClear + 0.08;

  // 1. Chassis Underbody + Wheel Arch Cutouts + Aggressive Splitter & Rear Diffuser
  const chassisGroup = new THREE.Group();
  chassisGroup.name = 'Chassis_Underbody';

  const coreFloor = new THREE.Mesh(
    new THREE.BoxGeometry(W * 0.84, 0.14, L * 0.9),
    trimMat,
  );
  coreFloor.name = 'FloorPan';
  coreFloor.position.set(0, floorY, 0);
  coreFloor.castShadow = true;
  chassisGroup.add(coreFloor);

  // Side skirts between front & rear wheel wells (leaving crisp wheel arches clear!)
  const skirtLen = Math.max(1.2, frontAxleZ - rearAxleZ - wheelRadius * 2.35);
  for (const sx of [-1, 1]) {
    const sideSkirt = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.16, skirtLen),
      trimMat,
    );
    sideSkirt.name = sx < 0 ? 'SideSkirt_Right' : 'SideSkirt_Left';
    sideSkirt.position.set(sx * (W * 0.49), floorY + 0.06, 0);
    sideSkirt.castShadow = true;
    chassisGroup.add(sideSkirt);
  }

  // Widebody Front & Rear Fender Arches (open around tires)
  const flareW = bp.vehicleSpec.hasWidebody ? 0.22 : 0.13;
  for (const az of [frontAxleZ, rearAxleZ]) {
    for (const sx of [-1, 1]) {
      const archPivot = new THREE.Group();
      archPivot.name = `FenderArch_${az > 0 ? 'Front' : 'Rear'}_${sx > 0 ? 'L' : 'R'}`;
      archPivot.position.set(sx * (W * 0.47), wheelRadius, az);

      // Top arch brow + front/rear flare pillars
      const archTop = new THREE.Mesh(
        new THREE.BoxGeometry(flareW, 0.14, wheelRadius * 2.25),
        bodyMat,
      );
      archTop.position.y = wheelRadius + 0.12;
      archTop.castShadow = true;

      const lipTrim = new THREE.Mesh(
        new THREE.BoxGeometry(flareW + 0.03, 0.06, wheelRadius * 2.28),
        trimMat,
      );
      lipTrim.position.y = wheelRadius + 0.04;

      const archFront = new THREE.Mesh(
        new THREE.BoxGeometry(flareW, wheelRadius * 0.9, 0.16),
        bodyMat,
      );
      archFront.position.set(0, wheelRadius * 0.35, wheelRadius * 1.08);
      archFront.rotation.x = -0.25;

      const archBack = new THREE.Mesh(
        new THREE.BoxGeometry(flareW, wheelRadius * 0.9, 0.16),
        bodyMat,
      );
      archBack.position.set(0, wheelRadius * 0.35, -wheelRadius * 1.08);
      archBack.rotation.x = 0.25;

      archPivot.add(archTop, lipTrim, archFront, archBack);
      chassisGroup.add(archPivot);
    }
  }

  // Aggressive Front Bumper + Deep Splitter + Panamericana/Wide Grille + Slash DRLs
  const frontZ = L * 0.47;
  const frontBumper = new THREE.Mesh(
    new THREE.BoxGeometry(W * 0.96, beltY - floorY, 0.34),
    bodyMat,
  );
  frontBumper.name = 'FrontBumper';
  frontBumper.position.set(0, floorY + (beltY - floorY) * 0.5, frontZ);
  frontBumper.castShadow = true;
  chassisGroup.add(frontBumper);

  const frontSplitter = new THREE.Mesh(
    new THREE.BoxGeometry(W * 1.04, 0.06, 0.32),
    trimMat,
  );
  frontSplitter.name = 'FrontAeroSplitter';
  frontSplitter.position.set(0, floorY + 0.01, frontZ + 0.12);
  chassisGroup.add(frontSplitter);

  // Front Grille + Vertical Aggressive Slats
  const grilleW = W * 0.48;
  const grilleH = (beltY - floorY) * 0.58;
  const grilleBack = new THREE.Mesh(
    new THREE.BoxGeometry(grilleW, grilleH, 0.08),
    trimMat,
  );
  grilleBack.name = 'FrontGrille';
  grilleBack.position.set(0, floorY + grilleH * 0.66, frontZ + 0.16);
  chassisGroup.add(grilleBack);

  const slatCount = bp.vehicleSpec.grilleStyle === 'panamericana' ? 11 : 5;
  for (let i = 0; i < slatCount; i += 1) {
    const offset = ((i / (slatCount - 1)) - 0.5) * (grilleW * 0.88);
    const slat = new THREE.Mesh(
      new THREE.BoxGeometry(0.025, grilleH * 0.86, 0.04),
      rimMat,
    );
    slat.name = 'GrilleSlat';
    slat.position.set(offset, grilleBack.position.y, frontZ + 0.19);
    chassisGroup.add(slat);
  }

  // Side Bumper Air Intakes + Aggressive Headlights
  for (const sx of [-1, 1]) {
    const intake = new THREE.Mesh(
      new THREE.BoxGeometry(W * 0.2, grilleH * 0.72, 0.08),
      trimMat,
    );
    intake.name = 'FrontAirIntake';
    intake.position.set(sx * (W * 0.36), floorY + grilleH * 0.54, frontZ + 0.15);
    chassisGroup.add(intake);

    const hlPod = new THREE.Mesh(
      new THREE.BoxGeometry(W * 0.22, 0.12, 0.14),
      dashMat,
    );
    hlPod.name = sx < 0 ? 'Headlight_R' : 'Headlight_L';
    hlPod.position.set(sx * (W * 0.34), beltY - 0.09, frontZ + 0.13);
    hlPod.rotation.y = sx * -0.16;
    chassisGroup.add(hlPod);

    const drl = new THREE.Mesh(
      new THREE.BoxGeometry(W * 0.2, 0.036, 0.05),
      accentMat,
    );
    drl.name = 'Headlight_DRL';
    drl.position.set(sx * (W * 0.34), beltY - 0.06, frontZ + 0.19);
    drl.rotation.y = sx * -0.16;
    drl.rotation.z = sx * -0.12;
    chassisGroup.add(drl);
  }

  // Rear Bumper + Diffuser Fins + Quad Exhausts + Full LED Tail Bar
  const rearZ = -L * 0.47;
  const rearBumper = new THREE.Mesh(
    new THREE.BoxGeometry(W * 0.96, (beltY - floorY) * 0.82, 0.32),
    bodyMat,
  );
  rearBumper.name = 'RearBumper';
  rearBumper.position.set(0, floorY + (beltY - floorY) * 0.41, rearZ);
  rearBumper.castShadow = true;
  chassisGroup.add(rearBumper);

  const diffuser = new THREE.Mesh(
    new THREE.BoxGeometry(W * 0.88, 0.16, 0.2),
    trimMat,
  );
  diffuser.name = 'RearDiffuser';
  diffuser.position.set(0, floorY + 0.06, rearZ - 0.12);
  chassisGroup.add(diffuser);

  for (const fx of [-0.55, -0.28, 0, 0.28, 0.55]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.22), trimMat);
    fin.position.set(fx * (W * 0.5), floorY + 0.05, rearZ - 0.14);
    chassisGroup.add(fin);
  }

  const pipeOffsets =
    bp.vehicleSpec.exhaustStyle === 'center_f1'
      ? [-0.1, 0.1]
      : [-W * 0.38, -W * 0.3, W * 0.3, W * 0.38];
  pipeOffsets.forEach((px, idx) => {
    const tip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.16, 12),
      exhaustGlowMat,
    );
    tip.name = `ExhaustTip_${idx + 1}`;
    tip.rotation.x = Math.PI / 2;
    tip.position.set(px, floorY + 0.08, rearZ - 0.18);
    chassisGroup.add(tip);
  });

  // Cabin Greenhouse Frame (A/B/C Pillars + Roof + Windshield)
  const windshieldBaseZ = frontAxleZ - 0.28;
  const windshieldTopZ = windshieldBaseZ - (isSuv ? 0.62 : 0.76);
  const rearRoofZ = isSuv ? rearAxleZ - 0.18 : rearAxleZ + 0.12;
  const roofW = W * 0.78;

  const roofPanel = new THREE.Mesh(
    new THREE.BoxGeometry(roofW, 0.08, Math.max(1.2, windshieldTopZ - rearRoofZ)),
    bp.vehicleSpec.hasSunroof ? trimMat : bodyMat,
  );
  roofPanel.name = 'RoofPanel';
  roofPanel.position.set(0, roofY, (windshieldTopZ + rearRoofZ) * 0.5);
  roofPanel.castShadow = true;
  chassisGroup.add(roofPanel);

  // Front Windshield (angled cleanly from cowl to roof)
  const wsLen = Math.hypot(windshieldBaseZ - windshieldTopZ, roofY - beltY);
  const wsPitch = Math.atan2(windshieldBaseZ - windshieldTopZ, roofY - beltY);
  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(roofW * 0.96, wsLen, 0.04),
    glassMat,
  );
  windshield.name = 'Windshield';
  windshield.position.set(0, (beltY + roofY) * 0.5, (windshieldBaseZ + windshieldTopZ) * 0.5);
  windshield.rotation.x = -wsPitch;
  chassisGroup.add(windshield);

  // A Pillars + C Pillars + Tail Light Bar
  for (const sx of [-1, 1]) {
    const aPillar = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, wsLen, 0.09),
      trimMat,
    );
    aPillar.position.set(sx * (roofW * 0.5 - 0.03), (beltY + roofY) * 0.5, (windshieldBaseZ + windshieldTopZ) * 0.5);
    aPillar.rotation.x = -wsPitch;
    chassisGroup.add(aPillar);

    const cLen = Math.hypot(rearRoofZ - (rearZ + 0.18), roofY - beltY);
    const cPitch = Math.atan2(rearRoofZ - (rearZ + 0.18), roofY - beltY);
    const cPillar = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, cLen, 0.14),
      bodyMat,
    );
    cPillar.position.set(sx * (roofW * 0.5), (beltY + roofY) * 0.5, (rearRoofZ + rearZ + 0.18) * 0.5);
    cPillar.rotation.x = cPitch;
    chassisGroup.add(cPillar);
  }

  // Aggressive Spoiler (GT Wing or SUV Roof Wing)
  if (bp.vehicleSpec.spoilerStyle !== 'none') {
    const wingY = bp.vehicleSpec.spoilerStyle === 'roof_wing' ? roofY + 0.08 : beltY + 0.34;
    const wingZ = bp.vehicleSpec.spoilerStyle === 'roof_wing' ? rearRoofZ - 0.16 : rearZ + 0.05;
    const wingBlade = new THREE.Mesh(
      new THREE.BoxGeometry(W * 0.9, 0.05, 0.28),
      trimMat,
    );
    wingBlade.name = 'RearSpoilerWing';
    wingBlade.position.set(0, wingY, wingZ);
    wingBlade.rotation.x = 0.14;
    chassisGroup.add(wingBlade);

    for (const sx of [-0.32, 0.32]) {
      const pylon = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.24, 0.16),
        trimMat,
      );
      pylon.position.set(sx * W, wingY - 0.12, wingZ + 0.04);
      chassisGroup.add(pylon);
    }
  }

  root.add(chassisGroup);

  // 2. Complete Interior Cabin (Seats, Steering Wheel, Dashboard, Gauges, Console)
  const interior = new THREE.Group();
  interior.name = 'Interior_Cabin';

  const cabinConsole = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.24, 1.55),
    dashMat,
  );
  cabinConsole.name = 'CenterConsole';
  cabinConsole.position.set(0, floorY + 0.18, 0.1);
  interior.add(cabinConsole);

  const dash = new THREE.Mesh(
    new THREE.BoxGeometry(W * 0.78, 0.28, 0.42),
    dashMat,
  );
  dash.name = 'Dashboard';
  dash.position.set(0, floorY + 0.5, windshieldBaseZ - 0.34);
  interior.add(dash);

  const gaugeScreen = new THREE.Mesh(
    new THREE.BoxGeometry(W * 0.44, 0.12, 0.04),
    accentMat,
  );
  gaugeScreen.name = 'DigitalCockpitDisplay';
  gaugeScreen.position.set(0.18, floorY + 0.62, windshieldBaseZ - 0.48);
  interior.add(gaugeScreen);

  // Driver Steering Wheel
  const steerGroup = new THREE.Group();
  steerGroup.name = 'SteeringWheel';
  steerGroup.position.set(W * 0.22, floorY + 0.58, windshieldBaseZ - 0.62);
  steerGroup.rotation.x = -0.35;
  const steerRim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 10, 20), leatherMat);
  const steerHub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12), dashMat);
  steerHub.rotation.x = Math.PI / 2;
  steerGroup.add(steerRim, steerHub);
  interior.add(steerGroup);

  // Sport Bucket Seats (Front L & R + Rear Bench)
  for (const sx of [-1, 1]) {
    const seat = new THREE.Group();
    seat.name = sx > 0 ? 'DriverSeat' : 'PassengerSeat';
    seat.position.set(sx * (W * 0.22), floorY + 0.14, 0.05);

    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.48), leatherMat);
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.64, 0.12), leatherMat);
    backrest.position.set(0, 0.36, -0.2);
    backrest.rotation.x = -0.18;
    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.1), accentMat);
    headrest.position.set(0, 0.72, -0.27);
    seat.add(cushion, backrest, headrest);
    interior.add(seat);
  }

  if (!isTwoDoor) {
    const rearSeatBase = new THREE.Mesh(new THREE.BoxGeometry(W * 0.7, 0.14, 0.46), leatherMat);
    rearSeatBase.name = 'RearBenchSeat';
    rearSeatBase.position.set(0, floorY + 0.16, -0.78);
    const rearSeatBack = new THREE.Mesh(new THREE.BoxGeometry(W * 0.7, 0.56, 0.12), leatherMat);
    rearSeatBack.position.set(0, floorY + 0.46, -0.98);
    rearSeatBack.rotation.x = -0.16;
    interior.add(rearSeatBase, rearSeatBack);
  }

  root.add(interior);

  // 3. Engine Bay + Twin-Turbo V8 + Spinning Cooling Fans (Visible when Bonnet Opens!)
  const engineBay = new THREE.Group();
  engineBay.name = 'Engine_Bay';
  const engineCenterZ = frontAxleZ + 0.06;

  const bayTub = new THREE.Mesh(
    new THREE.BoxGeometry(W * 0.68, 0.26, 0.92),
    dashMat,
  );
  bayTub.name = 'EngineCompartment';
  bayTub.position.set(0, floorY + 0.2, engineCenterZ);
  engineBay.add(bayTub);

  const engineBlock = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.28, 0.62),
    engineMetalMat,
  );
  engineBlock.name = 'V8_EngineBlock';
  engineBlock.position.set(0, floorY + 0.44, engineCenterZ);
  engineBay.add(engineBlock);

  const engineCover = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.08, 0.54),
    caliperMat,
  );
  engineCover.name = 'EngineCover_TwinTurbo';
  engineCover.position.set(0, floorY + 0.58, engineCenterZ);
  engineBay.add(engineCover);

  for (const sx of [-0.26, 0.26]) {
    const intakePipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.48, 10),
      engineMetalMat,
    );
    intakePipe.rotation.x = Math.PI / 2;
    intakePipe.position.set(sx, floorY + 0.5, engineCenterZ + 0.1);
    engineBay.add(intakePipe);
  }

  // Twin Spinning Radiator Cooling Fans
  const fanL = buildEngineFan('EngineFan_L', 0.17, accentMat, engineMetalMat);
  fanL.position.set(0.2, floorY + 0.42, frontZ - 0.18);
  const fanR = buildEngineFan('EngineFan_R', 0.17, accentMat, engineMetalMat);
  fanR.position.set(-0.2, floorY + 0.42, frontZ - 0.18);
  engineBay.add(fanL, fanR);
  root.add(engineBay);

  // 4. Hinged Bonnet / Hood Pivot (rotates open upward!)
  const bonnetPivot = new THREE.Group();
  bonnetPivot.name = 'BonnetPivot';
  const bonnetHingeZ = windshieldBaseZ - 0.04;
  bonnetPivot.position.set(0, beltY + 0.02, bonnetHingeZ);

  const bonnetLen = Math.max(0.95, frontZ + 0.08 - bonnetHingeZ);
  const bonnetPanel = new THREE.Mesh(
    new THREE.BoxGeometry(W * 0.78, 0.07, bonnetLen),
    bodyMat,
  );
  bonnetPanel.name = 'Bonnet_Hood';
  bonnetPanel.position.set(0, 0, bonnetLen * 0.5);
  bonnetPanel.castShadow = true;
  bonnetPivot.add(bonnetPanel);

  if (bp.vehicleSpec.hasHoodScoop) {
    const powerDome = new THREE.Mesh(
      new THREE.BoxGeometry(W * 0.34, 0.07, bonnetLen * 0.62),
      trimMat,
    );
    powerDome.name = 'HoodPowerScoop';
    powerDome.position.set(0, 0.05, bonnetLen * 0.48);
    bonnetPivot.add(powerDome);
  }
  root.add(bonnetPivot);

  // 5. Hinged Doors (with Window Frames, Door Handles & Interior Door Trim)
  const doorPivots: { group: THREE.Group; isLeft: boolean }[] = [];
  const cabinLen = Math.max(1.2, windshieldBaseZ - rearRoofZ + 0.15);
  const frontDoorLen = isTwoDoor ? cabinLen * 0.78 : cabinLen * 0.48;
  const frontDoorHingeZ = windshieldBaseZ - 0.08;

  const buildDoor = (
    doorName: string,
    hingeZ: number,
    doorLen: number,
    isLeft: boolean,
  ) => {
    const sx = isLeft ? 1 : -1;
    const pivot = new THREE.Group();
    pivot.name = doorName;
    pivot.position.set(sx * (W * 0.47), floorY + 0.08, hingeZ);

    const doorH = beltY - (floorY + 0.08);
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, doorH, doorLen),
      bodyMat,
    );
    panel.name = `${doorName}_OuterPanel`;
    panel.position.set(0, doorH * 0.5, -doorLen * 0.5);
    panel.castShadow = true;
    pivot.add(panel);

    const innerCard = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, doorH * 0.85, doorLen * 0.92),
      leatherMat,
    );
    innerCard.name = `${doorName}_InnerCard`;
    innerCard.position.set(-sx * 0.05, doorH * 0.5, -doorLen * 0.5);
    pivot.add(innerCard);

    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.04, 0.18),
      trimMat,
    );
    handle.name = `${doorName}_Handle`;
    handle.position.set(sx * 0.05, doorH * 0.78, -doorLen * 0.78);
    pivot.add(handle);

    const winH = roofY - beltY - 0.08;
    const windowGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, winH, doorLen * 0.86),
      glassMat,
    );
    windowGlass.name = `${doorName}_WindowGlass`;
    windowGlass.position.set(-sx * 0.04, doorH + winH * 0.48, -doorLen * 0.5);
    pivot.add(windowGlass);

    root.add(pivot);
    doorPivots.push({ group: pivot, isLeft });
  };

  buildDoor('Door_FL_Pivot', frontDoorHingeZ, frontDoorLen, true);
  buildDoor('Door_FR_Pivot', frontDoorHingeZ, frontDoorLen, false);
  if (!isTwoDoor) {
    const rearDoorHingeZ = frontDoorHingeZ - frontDoorLen - 0.05;
    const rearDoorLen = Math.max(0.68, frontDoorLen * 0.82);
    buildDoor('Door_RL_Pivot', rearDoorHingeZ, rearDoorLen, true);
    buildDoor('Door_RR_Pivot', rearDoorHingeZ, rearDoorLen, false);
  }

  // 6. Hinged Boot / Trunk Lid + Tail Light Bar
  const bootPivot = new THREE.Group();
  bootPivot.name = 'BootPivot';
  const bootHingeZ = isSuv ? rearRoofZ : rearAxleZ - 0.1;
  const bootHingeY = isSuv ? roofY - 0.04 : beltY + 0.04;
  bootPivot.position.set(0, bootHingeY, bootHingeZ);

  const bootDepth = Math.max(0.45, Math.abs(bootHingeZ - (rearZ + 0.05)));
  const bootHeight = isSuv ? roofY - beltY + 0.2 : 0.28;
  const bootLid = new THREE.Mesh(
    new THREE.BoxGeometry(W * 0.78, isSuv ? bootHeight : 0.08, bootDepth),
    bodyMat,
  );
  bootLid.name = 'Boot_TrunkLid';
  bootLid.position.set(
    0,
    isSuv ? -bootHeight * 0.48 : -0.02,
    -bootDepth * 0.5,
  );
  bootLid.castShadow = true;
  bootPivot.add(bootLid);

  const tailBar = new THREE.Mesh(
    new THREE.BoxGeometry(W * 0.74, 0.075, 0.06),
    tailMat,
  );
  tailBar.name = 'RearTailLightBar';
  tailBar.position.set(0, isSuv ? -bootHeight * 0.78 : -0.08, -bootDepth - 0.02);
  bootPivot.add(tailBar);
  root.add(bootPivot);

  // 7. Four Clean Detailed Wheels (`Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR`)
  const wheelTrackX = W * 0.47 - wheelWidth * 0.32;
  const wheels: { name: string; x: number; z: number; left: boolean }[] = [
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

  // Ground bottom strictly at Y=0
  const spinClipTracks: THREE.KeyframeTrack[] = [];
  const q0 = new THREE.Quaternion();
  const qHalf = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  const qFull = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI * 2);

  for (const wg of wheelGroups) {
    spinClipTracks.push(
      new THREE.QuaternionKeyframeTrack(
        `${wg.name}.quaternion`,
        [0, 0.6, 1.2],
        [
          q0.x, q0.y, q0.z, q0.w,
          qHalf.x, qHalf.y, qHalf.z, qHalf.w,
          qFull.x, qFull.y, qFull.z, qFull.w,
        ],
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
        [
          f0.x, f0.y, f0.z, f0.w,
          fHalf.x, fHalf.y, fHalf.z, fHalf.w,
          fFull.x, fFull.y, fFull.z, fFull.w,
        ],
      ),
    );
  }

  const doorTracks: THREE.KeyframeTrack[] = doorPivots.map((d) => {
    const qClosed = new THREE.Quaternion();
    const qOpen = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      d.isLeft ? -1.02 : 1.02,
    );
    return new THREE.QuaternionKeyframeTrack(
      `${d.group.name}.quaternion`,
      [0, 0.8],
      [qClosed.x, qClosed.y, qClosed.z, qClosed.w, qOpen.x, qOpen.y, qOpen.z, qOpen.w],
    );
  });

  const qBonnetOpen = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.88);
  const bonnetTrack = new THREE.QuaternionKeyframeTrack(
    'BonnetPivot.quaternion',
    [0, 0.8],
    [0, 0, 0, 1, qBonnetOpen.x, qBonnetOpen.y, qBonnetOpen.z, qBonnetOpen.w],
  );

  const qBootOpen = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.02);
  const bootTrack = new THREE.QuaternionKeyframeTrack(
    'BootPivot.quaternion',
    [0, 0.8],
    [0, 0, 0, 1, qBootOpen.x, qBootOpen.y, qBootOpen.z, qBootOpen.w],
  );

  const animations: THREE.AnimationClip[] = [
    new THREE.AnimationClip('SpinWheelsAndFans', 1.2, spinClipTracks),
    new THREE.AnimationClip('OpenDoors', 0.8, doorTracks),
    new THREE.AnimationClip('OpenBonnet', 0.8, [bonnetTrack]),
    new THREE.AnimationClip('OpenBoot', 0.8, [bootTrack]),
  ];

  // Suppress unused variable warning while keeping profile generator ready for future cuts
  void createExtrudedProfile;

  return { group: root, animations, blueprint: bp };
}

function buildHouseRig(bp: ForgeBlueprint): RiggedForgeResult {
  const root = new THREE.Group();
  root.name = bp.title || 'Anime_Modern_Villa';

  const W = Math.max(5.5, Math.min(11, bp.dimensions.width || 7.6));
  const D = Math.max(5.0, Math.min(10, bp.dimensions.length || 6.8));
  const floorH = 2.85;
  const totalFloors = bp.houseSpec.floors === 2 ? 2 : 1;

  const wallMat = makeMat(bp.colors.primaryBody, 0.08, 0.72);
  const trimMat = makeMat(bp.colors.secondaryTrim, 0.35, 0.42);
  const glowMat = makeMat(bp.colors.accentGlow, 0.15, 0.2, {
    emissive: bp.colors.accentGlow,
    emissiveIntensity: 1.5,
  });
  const woodMat = makeMat('#8d6442', 0.1, 0.65);
  const sofaMat = makeMat(bp.colors.interiorLeather, 0.1, 0.75);
  const glassMat = makeMat('#7dd3fc', 0.2, 0.1, { transparent: true, opacity: 0.34 });

  // Ground Slab
  const baseSlab = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 0.2, D + 0.6), trimMat);
  baseSlab.name = 'FoundationSlab';
  baseSlab.position.y = 0.1;
  baseSlab.receiveShadow = true;
  root.add(baseSlab);

  const wallT = 0.22;
  // Back Wall + Side Walls (leaving front open/glassed with doorway so interior shines!)
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(W, floorH * totalFloors, wallT), wallMat);
  backWall.name = 'BackWall';
  backWall.position.set(0, 0.2 + floorH * totalFloors * 0.5, -D * 0.5 + wallT * 0.5);
  backWall.castShadow = true;
  root.add(backWall);

  for (const sx of [-1, 1]) {
    const sideWall = new THREE.Mesh(
      new THREE.BoxGeometry(wallT, floorH * totalFloors, D - wallT * 2),
      wallMat,
    );
    sideWall.name = sx > 0 ? 'LeftWall' : 'RightWall';
    sideWall.position.set(sx * (W * 0.5 - wallT * 0.5), 0.2 + floorH * totalFloors * 0.5, 0);
    sideWall.castShadow = true;
    root.add(sideWall);
  }

  // Front Wall Frames around Doorway + Glass Panoramic Window
  const frontLeftWall = new THREE.Mesh(new THREE.BoxGeometry(W * 0.34, floorH, wallT), wallMat);
  frontLeftWall.position.set(-W * 0.33, 0.2 + floorH * 0.5, D * 0.5 - wallT * 0.5);
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(W * 0.32, floorH * 0.75, 0.06), glassMat);
  frontGlass.name = 'PanoramicWindow';
  frontGlass.position.set(W * 0.3, 0.2 + floorH * 0.55, D * 0.5 - wallT * 0.5);
  root.add(frontLeftWall, frontGlass);

  // Hinged Front Door Pivot (`Door_Main_Pivot`)
  const doorPivot = new THREE.Group();
  doorPivot.name = 'Door_Main_Pivot';
  const doorW = 1.25;
  const doorH = 2.25;
  doorPivot.position.set(-doorW * 0.5, 0.2, D * 0.5 - wallT * 0.5);

  const frontDoor = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.1), woodMat);
  frontDoor.name = 'FrontEntryDoor';
  frontDoor.position.set(doorW * 0.5, doorH * 0.5, 0);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), glowMat);
  knob.position.set(doorW * 0.86, doorH * 0.46, 0.07);
  doorPivot.add(frontDoor, knob);
  root.add(doorPivot);

  // Hinged Garage / Patio Gate (`BootPivot` alias so Open Boot/Gate lifts garage!)
  const garagePivot = new THREE.Group();
  garagePivot.name = 'BootPivot';
  garagePivot.position.set(W * 0.28, 0.2 + floorH * 0.8, D * 0.5 - wallT * 0.2);
  const garageDoor = new THREE.Mesh(new THREE.BoxGeometry(W * 0.34, floorH * 0.72, 0.08), trimMat);
  garageDoor.name = 'GarageRollerDoor';
  garageDoor.position.set(0, -floorH * 0.36, 0);
  garagePivot.add(garageDoor);
  root.add(garagePivot);

  // Complete Interior Furniture (Sofa, Coffee Table, Floor Lamp, Kitchen Counter)
  const interior = new THREE.Group();
  interior.name = 'Interior_Furniture';

  const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.45, 1.0), sofaMat);
  sofaBase.name = 'LivingRoom_Sofa';
  sofaBase.position.set(-W * 0.16, 0.42, -D * 0.18);
  const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.55, 0.22), sofaMat);
  sofaBack.position.set(-W * 0.16, 0.75, -D * 0.18 - 0.38);
  interior.add(sofaBase, sofaBack);

  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.8), woodMat);
  tableTop.name = 'Coffee_Table';
  tableTop.position.set(-W * 0.16, 0.62, D * 0.05);
  interior.add(tableTop);

  const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.08, 1.85, 10), trimMat);
  lampStem.position.set(-W * 0.38, 1.12, -D * 0.24);
  const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 0.35, 14), glowMat);
  lampShade.name = 'Glowing_FloorLamp';
  lampShade.position.set(-W * 0.38, 2.08, -D * 0.24);
  interior.add(lampStem, lampShade);

  // Spinning Interior Ceiling Fan (`CeilingFan`)
  const ceilingFan = new THREE.Group();
  ceilingFan.name = 'EngineFan_L'; // shares continuous fan spin track!
  ceilingFan.position.set(0, 0.2 + floorH - 0.25, 0);
  ceilingFan.rotation.x = Math.PI / 2;
  const fanFan = buildEngineFan('CeilingFanBlades', 0.9, woodMat, trimMat);
  ceilingFan.add(fanFan);
  interior.add(ceilingFan);

  if (totalFloors === 2) {
    const midFloor = new THREE.Mesh(new THREE.BoxGeometry(W - 0.4, 0.16, D - 0.4), trimMat);
    midFloor.name = 'SecondFloor_Deck';
    midFloor.position.set(0, 0.2 + floorH, 0);
    interior.add(midFloor);

    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.42, 2.2), sofaMat);
    bed.name = 'Upstairs_Bed';
    bed.position.set(-W * 0.18, 0.2 + floorH + 0.3, -D * 0.16);
    interior.add(bed);
  }
  root.add(interior);

  // Liftable / Hinged Roof (`BonnetPivot` alias so Open Bonnet lifts the roof to inspect interior!)
  const roofPivot = new THREE.Group();
  roofPivot.name = 'BonnetPivot';
  const roofBaseY = 0.2 + floorH * totalFloors;
  roofPivot.position.set(0, roofBaseY, -D * 0.5);

  const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(W + 0.7, 0.24, D + 0.7), trimMat);
  roofMesh.name = 'Roof_Cap';
  roofMesh.position.set(0, 0.12, D * 0.5);
  roofMesh.castShadow = true;
  roofPivot.add(roofMesh);
  root.add(roofPivot);

  // Keyframe Animations
  const f0 = new THREE.Quaternion();
  const fHalf = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI);
  const fFull = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * 2);
  const fanTrack = new THREE.QuaternionKeyframeTrack(
    'EngineFan_L.quaternion',
    [0, 0.5, 1.0],
    [f0.x, f0.y, f0.z, f0.w, fHalf.x, fHalf.y, fHalf.z, fHalf.w, fFull.x, fFull.y, fFull.z, fFull.w],
  );

  const qDoorOpen = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -1.35);
  const doorTrack = new THREE.QuaternionKeyframeTrack(
    'Door_Main_Pivot.quaternion',
    [0, 0.8],
    [0, 0, 0, 1, qDoorOpen.x, qDoorOpen.y, qDoorOpen.z, qDoorOpen.w],
  );

  const qRoofOpen = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.68);
  const roofTrack = new THREE.QuaternionKeyframeTrack(
    'BonnetPivot.quaternion',
    [0, 0.8],
    [0, 0, 0, 1, qRoofOpen.x, qRoofOpen.y, qRoofOpen.z, qRoofOpen.w],
  );

  const qGarageOpen = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.35);
  const garageTrack = new THREE.QuaternionKeyframeTrack(
    'BootPivot.quaternion',
    [0, 0.8],
    [0, 0, 0, 1, qGarageOpen.x, qGarageOpen.y, qGarageOpen.z, qGarageOpen.w],
  );

  return {
    group: root,
    animations: [
      new THREE.AnimationClip('SpinWheelsAndFans', 1.0, [fanTrack]),
      new THREE.AnimationClip('OpenDoors', 0.8, [doorTrack]),
      new THREE.AnimationClip('OpenBonnet', 0.8, [roofTrack]),
      new THREE.AnimationClip('OpenBoot', 0.8, [garageTrack]),
    ],
    blueprint: bp,
  };
}

export function buildRiggedModelFromBlueprint(bp: ForgeBlueprint): RiggedForgeResult {
  if (bp.category === 'house' || bp.category === 'building') {
    return buildHouseRig(bp);
  }
  return buildCarRig(bp);
}
