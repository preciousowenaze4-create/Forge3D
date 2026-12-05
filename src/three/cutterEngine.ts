import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { UploadedAssetFormat } from '../types/scene';
import {
  CompressionLevel,
  CropBounds,
  DEFAULT_CROP_BOUNDS,
  ExportModelFormat,
  clipGeometryToCropBox,
  compressBufferGeometry,
  exportSceneGroupToBlob,
  isFullCropBounds,
} from './meshCutter';
import {
  applyAnimeLook,
  rebuildAnimeOutlineForMesh,
  stripAnimeOutlines,
} from './animeShader';
import { RiggedForgeResult } from './riggedForgeBuilder';
import { applyPhotoProjectionIfUntextured } from './photoColorProjector';
import type { ForgeBlueprint } from '../types/forge';

export const MAX_CUTTER_FILES = 20;

export type CutterTool = 'hand' | 'move' | 'rotate' | 'scale';

export interface CutterSubPart {
  partId: string;
  name: string;
  visible: boolean;
  triangleCount: number;
}

export interface CutterFileSummary {
  id: string;
  fileNumber: number;
  name: string;
  fileName: string;
  format: UploadedAssetFormat;
  saved: boolean;
  visible: boolean;
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  boxSize: [number, number, number];
  cropBounds: CropBounds;
  parts: CutterSubPart[];
  canUndo: boolean;
  canReset: boolean;
  hasHiddenParts: boolean;
  isCropped: boolean;
  animeStyle: boolean;
  hasRigControls: boolean;
  rigKind: 'vehicle' | 'house' | 'human' | 'custom';
  spinActive: boolean;
  doorsOpen: boolean;
  bonnetOpen: boolean;
  bootOpen: boolean;
  clipCount: number;
}

export interface CutterCallbacks {
  onFilesChanged?: (files: CutterFileSummary[]) => void;
  onSelectionChanged?: (fileId: string | null, partId: string | null) => void;
  onZoomUpdated?: (pct: number) => void;
  onCameraOrientation?: (quat: [number, number, number, number]) => void;
  onNotice?: (msg: string) => void;
}

interface MeshEntry {
  partId: string;
  name: string;
  mesh: THREE.Mesh;
  origGeo: THREE.BufferGeometry;
  meshToRoot: THREE.Matrix4;
  origTriangleCount: number;
  baseEmissive: { color: number; intensity: number }[];
}

interface UndoEntry {
  cropBounds: CropBounds;
  hiddenPartIds: string[];
}

interface RigRuntimePivots {
  wheels: THREE.Object3D[];
  fans: THREE.Object3D[];
  customSpins: { obj: THREE.Object3D; axis: 'x' | 'y' | 'z' }[];
  leftDoors: THREE.Object3D[];
  rightDoors: THREE.Object3D[];
  bonnet: THREE.Object3D | null;
  boot: THREE.Object3D | null;
  humanArms: { left: THREE.Object3D | null; right: THREE.Object3D | null };
  humanLegs: { left: THREE.Object3D | null; right: THREE.Object3D | null };
  humanHead: THREE.Object3D | null;
  walkPhase: number;
  doorBlend: number;
  bonnetBlend: number;
  bootBlend: number;
}

interface CutterFileRecord {
  id: string;
  fileNumber: number;
  name: string;
  fileName: string;
  format: UploadedAssetFormat;
  saved: boolean;
  visible: boolean;
  root: THREE.Group;
  origBox: THREE.Box3;
  meshes: MeshEntry[];
  cropBounds: CropBounds;
  hiddenPartIds: Set<string>;
  undoStack: UndoEntry[];
  animeStyle: boolean;
  animations: THREE.AnimationClip[];
  mixer: THREE.AnimationMixer | null;
  rig: RigRuntimePivots;
  rigKind: 'vehicle' | 'house' | 'human' | 'custom';
  spinActive: boolean;
  doorsOpen: boolean;
  bonnetOpen: boolean;
  bootOpen: boolean;
  hasRigControls: boolean;
}

const _tmpBox = new THREE.Box3();
const _tmpSize = new THREE.Vector3();
const _tmpCenter = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function createWorkshopFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0c121b';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.10)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 510, 510);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
    ctx.lineWidth = 1;
    for (let i = 128; i < 512; i += 128) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(70, 70);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function computeTightVertexBounds(root: THREE.Object3D, outBox: THREE.Box3): THREE.Box3 {
  root.updateMatrixWorld(true);
  outBox.makeEmpty();
  let hasVerts = false;
  const v = new THREE.Vector3();

  root.traverse((child) => {
    if (!child.visible || child.userData?.isCutterHelper || child.userData?.isAnimeOutline) return;
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      const pos = mesh.geometry?.getAttribute('position');
      if (!pos || pos.count === 0) return;
      const step = Math.max(1, Math.floor(pos.count / 1500));
      for (let i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        if (Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)) {
          outBox.expandByPoint(v);
          hasVerts = true;
        }
      }
    }
  });

  if (!hasVerts) {
    outBox.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));
  }
  return outBox;
}

function disposeThreeObject(root: THREE.Object3D): void {
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh || (child as THREE.LineSegments).isLineSegments) {
      const obj = child as THREE.Mesh;
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        for (const key of Object.keys(m)) {
          const val = (m as unknown as Record<string, unknown>)[key];
          if (val && typeof val === 'object' && 'isTexture' in val) {
            const tex = val as THREE.Texture;
            if (!tex.userData?.sharedTex) {
              tex.dispose();
            }
          }
        }
        m.dispose();
      }
    }
  });
}

function detectRigPivots(root: THREE.Object3D): {
  rig: RigRuntimePivots;
  rigKind: 'vehicle' | 'house' | 'human' | 'custom';
} {
  const wheels: THREE.Object3D[] = [];
  const fans: THREE.Object3D[] = [];
  const customSpins: { obj: THREE.Object3D; axis: 'x' | 'y' | 'z' }[] = [];
  const leftDoors: THREE.Object3D[] = [];
  const rightDoors: THREE.Object3D[] = [];
  let bonnet: THREE.Object3D | null = null;
  let boot: THREE.Object3D | null = null;
  let armL: THREE.Object3D | null = null;
  let armR: THREE.Object3D | null = null;
  let legL: THREE.Object3D | null = null;
  let legR: THREE.Object3D | null = null;
  let headPivot: THREE.Object3D | null = null;
  let hasCeilingFan = false;

  root.traverse((obj) => {
    const n = obj.name || '';
    if (/^Wheel_(FL|FR|RL|RR)$/i.test(n)) {
      wheels.push(obj);
    } else if (/^EngineFan_(L|R)$/i.test(n) || n === 'CeilingFanBlades') {
      fans.push(obj);
      if (n === 'CeilingFanBlades') hasCeilingFan = true;
    } else if (n === 'Door_FL_Pivot' || n === 'Door_RL_Pivot' || n === 'Door_Main_Pivot') {
      leftDoors.push(obj);
    } else if (n === 'Door_FR_Pivot' || n === 'Door_RR_Pivot') {
      rightDoors.push(obj);
    } else if (n === 'BonnetPivot') {
      bonnet = obj;
    } else if (n === 'BootPivot') {
      boot = obj;
    } else if (n === 'Arm_L_Pivot') {
      armL = obj;
    } else if (n === 'Arm_R_Pivot') {
      armR = obj;
    } else if (n === 'Leg_L_Pivot') {
      legL = obj;
    } else if (n === 'Leg_R_Pivot') {
      legR = obj;
    } else if (n === 'Head_Pivot') {
      headPivot = obj;
    }

    const spinAxis = obj.userData?.customSpinAxis as 'x' | 'y' | 'z' | undefined;
    if (spinAxis === 'x' || spinAxis === 'y' || spinAxis === 'z') {
      customSpins.push({ obj, axis: spinAxis });
    }
  });

  const rigKind: 'vehicle' | 'house' | 'human' | 'custom' =
    armL || legL
      ? 'human'
      : wheels.length > 0
        ? 'vehicle'
        : hasCeilingFan || root.getObjectByName('FoundationSlab')
          ? 'house'
          : 'custom';

  return {
    rigKind,
    rig: {
      wheels,
      fans,
      customSpins,
      leftDoors,
      rightDoors,
      bonnet,
      boot,
      humanArms: { left: armL, right: armR },
      humanLegs: { left: legL, right: legR },
      humanHead: headPivot,
      walkPhase: 0,
      doorBlend: 0,
      bonnetBlend: 0,
      bootBlend: 0,
    },
  };
}

export class MeshCutterEngine {
  private container: HTMLElement;
  private callbacks: CutterCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private orbitControls: OrbitControls;
  private transformControls: TransformControls;
  private resizeObserver: ResizeObserver;

  private dracoLoader: DRACOLoader;
  private gltfLoader: GLTFLoader;
  private objLoader: OBJLoader;
  private fbxLoader: FBXLoader;
  private stlLoader: STLLoader;

  private floorTex: THREE.CanvasTexture;
  private files = new Map<string, CutterFileRecord>();
  private fileOrder: string[] = [];
  private nextFileNumber = 1;

  private selectedFileId: string | null = null;
  private selectedPartId: string | null = null;
  private currentTool: CutterTool = 'move';
  private tapPartMode = false;

  private selectionHelper: THREE.BoxHelper | null = null;
  private cropPreviewGroup: THREE.Group;
  private cropBoxFill: THREE.Mesh;
  private cropBoxEdges: THREE.LineSegments;

  private cameraTransitioning = false;
  private rafId: number | null = null;
  private lastTickMs = 0;
  private pointerDownPos = { x: 0, y: 0 };
  private disposed = false;

  constructor(container: HTMLElement, callbacks: CutterCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    const width = Math.max(container.clientWidth || 640, 2);
    const height = Math.max(container.clientHeight || 480, 2);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090d12);
    this.scene.fog = new THREE.FogExp2(0x090d12, 0.004);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 1.3;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.005, 1000);
    this.camera.position.set(8.5, 5.2, 9.5);

    this.orbitControls = new OrbitControls(this.camera, canvas);
    this.orbitControls.target.set(0, 0.8, 0);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.minDistance = 0.05;
    this.orbitControls.maxDistance = 420;
    this.orbitControls.maxPolarAngle = Math.PI / 2 - 0.01;

    this.orbitControls.addEventListener('start', () => {
      this.cameraTransitioning = false;
    });
    this.orbitControls.addEventListener('change', () => {
      if (this.camera.position.y < 0.04) this.camera.position.y = 0.04;
      this.emitCameraMetrics();
      this.requestRender();
    });

    this.transformControls = new TransformControls(this.camera, canvas);
    this.transformControls.setSize(0.9);
    const helper = this.transformControls.getHelper();
    helper.traverse((c) => {
      c.userData.isCutterHelper = true;
    });
    this.scene.add(helper);

    this.transformControls.addEventListener('dragging-changed', (ev) => {
      this.orbitControls.enabled = !(ev as { value: boolean }).value;
    });

    this.transformControls.addEventListener('objectChange', () => {
      if (!this.selectedFileId) return;
      const rec = this.files.get(this.selectedFileId);
      if (!rec) return;
      if (this.selectionHelper) this.selectionHelper.update();
      this.emitFiles();
      this.requestRender();
    });

    // Lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.55);
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 0.9);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfffbeb, 2.2);
    key.position.set(16, 28, 16);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const d = 32;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0005;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rim.position.set(-16, 12, -14);
    this.scene.add(rim);

    // Workbench floor & cyan/slate grid
    this.floorTex = createWorkshopFloorTexture(this.renderer.capabilities.getMaxAnisotropy());
    const floorGeo = new THREE.CylinderGeometry(300, 300, 0.3, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.floorTex,
      roughness: 0.88,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.y = -0.15;
    floor.receiveShadow = true;
    floor.userData.isCutterHelper = true;
    this.scene.add(floor);

    const grid = new THREE.GridHelper(180, 180, 0x22d3ee, 0x162233);
    grid.position.y = 0.003;
    grid.userData.isCutterHelper = true;
    const gmats = Array.isArray(grid.material) ? grid.material : [grid.material];
    gmats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.32;
    });
    this.scene.add(grid);

    // Live Crop / Slice Preview Wireframe Box
    this.cropPreviewGroup = new THREE.Group();
    this.cropPreviewGroup.visible = false;
    this.cropPreviewGroup.userData.isCutterHelper = true;

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    this.cropBoxFill = new THREE.Mesh(
      unitBox,
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.cropBoxFill.userData.isCutterHelper = true;

    const edgesGeo = new THREE.EdgesGeometry(unitBox);
    this.cropBoxEdges = new THREE.LineSegments(
      edgesGeo,
      new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.95,
      }),
    );
    this.cropBoxEdges.userData.isCutterHelper = true;

    this.cropPreviewGroup.add(this.cropBoxFill, this.cropBoxEdges);
    this.scene.add(this.cropPreviewGroup);

    // Loaders
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
    this.dracoLoader.preload();

    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);

    this.objLoader = new OBJLoader();
    this.fbxLoader = new FBXLoader();
    this.stlLoader = new STLLoader();

    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointerup', this.handlePointerUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.emitCameraMetrics();
    this.requestRender();
  }

  private handleResize(): void {
    if (this.disposed) return;
    if (this.container.clientWidth === 0 || this.container.clientHeight === 0) return;
    const width = Math.max(this.container.clientWidth, 2);
    const height = Math.max(this.container.clientHeight, 2);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.requestRender();
  }

  private stepAnimations(dt: number): boolean {
    let keepTicking = false;
    const lerpSpeed = Math.min(1, dt * 6.5);

    this.files.forEach((rec) => {
      if (!rec.visible) return;

      if (rec.spinActive) {
        if (rec.rig.wheels.length > 0 || rec.rig.fans.length > 0 || rec.rig.customSpins.length > 0) {
          keepTicking = true;
          for (const w of rec.rig.wheels) {
            w.rotation.x += dt * 7.5;
          }
          for (const f of rec.rig.fans) {
            f.rotation.z += dt * 16;
          }
          for (const sp of rec.rig.customSpins) {
            sp.obj.rotation[sp.axis] += dt * 6.0;
          }
        }
        if (rec.rigKind === 'human' && (rec.rig.humanLegs.left || rec.rig.humanArms.left)) {
          keepTicking = true;
          rec.rig.walkPhase += dt * 4.2;
          const swing = Math.sin(rec.rig.walkPhase) * 0.42;
          if (rec.rig.humanLegs.left) rec.rig.humanLegs.left.rotation.x = swing;
          if (rec.rig.humanLegs.right) rec.rig.humanLegs.right.rotation.x = -swing;
          if (!rec.doorsOpen) {
            if (rec.rig.humanArms.left) rec.rig.humanArms.left.rotation.x = -swing * 0.75;
            if (rec.rig.humanArms.right) rec.rig.humanArms.right.rotation.x = swing * 0.75;
          }
        }
        if (rec.mixer) {
          keepTicking = true;
          rec.mixer.update(dt);
        }
      } else if (rec.rigKind === 'human' && rec.rig.walkPhase !== 0) {
        rec.rig.walkPhase = 0;
        if (rec.rig.humanLegs.left) rec.rig.humanLegs.left.rotation.x = 0;
        if (rec.rig.humanLegs.right) rec.rig.humanLegs.right.rotation.x = 0;
        if (!rec.doorsOpen) {
          if (rec.rig.humanArms.left) rec.rig.humanArms.left.rotation.x = 0;
          if (rec.rig.humanArms.right) rec.rig.humanArms.right.rotation.x = 0;
        }
      }

      const targetDoor = rec.doorsOpen ? 1 : 0;
      if (Math.abs(rec.rig.doorBlend - targetDoor) > 0.004) {
        rec.rig.doorBlend += (targetDoor - rec.rig.doorBlend) * lerpSpeed;
        keepTicking = true;
        for (const d of rec.rig.leftDoors) {
          d.rotation.y = -rec.rig.doorBlend * 1.05;
        }
        for (const d of rec.rig.rightDoors) {
          d.rotation.y = rec.rig.doorBlend * 1.05;
        }
        if (rec.rigKind === 'human') {
          if (rec.rig.humanArms.left) {
            rec.rig.humanArms.left.rotation.z = rec.rig.doorBlend * 1.4;
          }
          if (rec.rig.humanArms.right) {
            rec.rig.humanArms.right.rotation.z = -rec.rig.doorBlend * 1.4;
          }
        }
      }

      const targetBonnet = rec.bonnetOpen ? 1 : 0;
      if (Math.abs(rec.rig.bonnetBlend - targetBonnet) > 0.004) {
        rec.rig.bonnetBlend += (targetBonnet - rec.rig.bonnetBlend) * lerpSpeed;
        keepTicking = true;
        if (rec.rig.bonnet) {
          rec.rig.bonnet.rotation.x = -rec.rig.bonnetBlend * 0.88;
        }
      }

      if (rec.rigKind === 'human' && rec.rig.humanHead) {
        const headGoal = rec.bonnetOpen ? 0.52 : 0;
        if (Math.abs(rec.rig.humanHead.rotation.y - headGoal) > 0.005) {
          rec.rig.humanHead.rotation.y += (headGoal - rec.rig.humanHead.rotation.y) * lerpSpeed;
          keepTicking = true;
        }
      }

      const targetBoot = rec.bootOpen ? 1 : 0;
      if (rec.rig.boot && Math.abs(rec.rig.bootBlend - targetBoot) > 0.004) {
        rec.rig.bootBlend += (targetBoot - rec.rig.bootBlend) * lerpSpeed;
        keepTicking = true;
        rec.rig.boot.rotation.x = rec.rig.bootBlend * 1.02;
      }
    });

    return keepTicking;
  }

  private requestRender(): void {
    if (this.disposed || this.rafId !== null) return;
    this.rafId = window.requestAnimationFrame((nowMs) => {
      this.rafId = null;
      if (this.disposed) return;

      const dt = this.lastTickMs > 0 ? Math.min(0.05, Math.max(0.001, (nowMs - this.lastTickMs) / 1000)) : 0.016;
      this.lastTickMs = nowMs;

      if (this.cameraTransitioning) {
        this.camera.position.lerp(_camGoalPos, 0.16);
        this.orbitControls.target.lerp(_camGoalTarget, 0.16);
        if (
          this.camera.position.distanceTo(_camGoalPos) < 0.03 &&
          this.orbitControls.target.distanceTo(_camGoalTarget) < 0.03
        ) {
          this.camera.position.copy(_camGoalPos);
          this.orbitControls.target.copy(_camGoalTarget);
          this.cameraTransitioning = false;
        }
      }

      const animating = this.stepAnimations(dt);

      this.orbitControls.update();
      this.renderer.render(this.scene, this.camera);

      if (this.cameraTransitioning || animating) {
        this.requestRender();
      } else {
        this.lastTickMs = 0;
      }
    });
  }

  private emitCameraMetrics(): void {
    if (this.callbacks.onZoomUpdated) {
      const dist = Math.max(this.camera.position.distanceTo(this.orbitControls.target), 0.1);
      const pct = Math.round(THREE.MathUtils.clamp((12.5 / dist) * 100, 15, 2500));
      this.callbacks.onZoomUpdated(pct);
    }
    if (this.callbacks.onCameraOrientation) {
      const q = this.camera.quaternion;
      this.callbacks.onCameraOrientation([q.x, q.y, q.z, q.w]);
    }
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 6) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    _ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);

    const roots = this.fileOrder
      .map((id) => this.files.get(id))
      .filter((r): r is CutterFileRecord => Boolean(r && r.visible))
      .map((r) => r.root);

    if (roots.length === 0) return;

    const hits = _raycaster.intersectObjects(roots, true);
    if (hits.length === 0) return;

    let hitMesh: THREE.Mesh | null = null;
    for (const h of hits) {
      if (
        (h.object as THREE.Mesh).isMesh &&
        h.object.visible &&
        !h.object.userData?.isAnimeOutline
      ) {
        hitMesh = h.object as THREE.Mesh;
        break;
      }
    }
    if (!hitMesh) return;

    const fileId = hitMesh.userData?.cutterFileId as string | undefined;
    const partId = hitMesh.userData?.cutterPartId as string | undefined;
    if (!fileId) return;

    if (this.tapPartMode) {
      this.selectPart(fileId, partId ?? null);
    } else {
      this.selectFile(fileId);
    }
  };

  public getFileCount(): number {
    return this.files.size;
  }

  private mountModelIntoWorkbench(
    rawModel: THREE.Object3D,
    cleanName: string,
    fileName: string,
    format: UploadedAssetFormat,
    animations: THREE.AnimationClip[],
    animeStyle: boolean,
    skipNormalization = false,
  ): CutterFileSummary {
    // Strip embedded cameras or lights
    const stripList: THREE.Object3D[] = [];
    rawModel.traverse((c) => {
      if ((c as THREE.Camera).isCamera || (c as THREE.Light).isLight) {
        stripList.push(c);
      }
    });
    stripList.forEach((c) => c.parent?.remove(c));

    if (!skipNormalization) {
      rawModel.updateMatrixWorld(true);
      computeTightVertexBounds(rawModel, _tmpBox);
      _tmpBox.getSize(_tmpSize);
      const maxDim = Math.max(_tmpSize.x, _tmpSize.y, _tmpSize.z, 0.001);
      if (maxDim < 0.6) {
        rawModel.scale.multiplyScalar(3.6 / maxDim);
      } else if (maxDim > 80) {
        rawModel.scale.multiplyScalar(40 / maxDim);
      }
      rawModel.updateMatrixWorld(true);
    }

    const pivot = new THREE.Group();
    pivot.add(rawModel);
    computeTightVertexBounds(pivot, _tmpBox);
    _tmpBox.getCenter(_tmpCenter);
    rawModel.position.x -= _centerOffset(_tmpCenter.x);
    rawModel.position.z -= _centerOffset(_tmpCenter.z);
    rawModel.position.y -= _tmpBox.min.y;
    rawModel.updateMatrixWorld(true);

    const root = new THREE.Group();
    const id = `cut-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const fileNumber = this.nextFileNumber;
    this.nextFileNumber += 1;
    root.name = `#${fileNumber} ${cleanName}`;
    root.add(pivot);

    root.updateMatrixWorld(true);
    const origBox = computeTightVertexBounds(root, new THREE.Box3()).clone();
    origBox.getSize(_tmpSize);

    if (this.fileOrder.length > 0) {
      const lastId = this.fileOrder[this.fileOrder.length - 1];
      const lastRec = this.files.get(lastId);
      if (lastRec) {
        const lastWidth = lastRec.origBox.getSize(new THREE.Vector3()).x * lastRec.root.scale.x;
        const newWidth = _tmpSize.x;
        root.position.set(
          round2(lastRec.root.position.x + lastWidth * 0.55 + newWidth * 0.55 + 0.6),
          0,
          round2(lastRec.root.position.z),
        );
      }
    }

    root.updateMatrixWorld(true);
    const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const meshes: MeshEntry[] = [];
    let partIdx = 1;

    root.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const clonedMats = rawMats.map((m) => {
          const cloned = m ? m.clone() : new THREE.MeshStandardMaterial({ color: 0x94a3b8 });
          const std = cloned as THREE.MeshStandardMaterial;
          if (std.map) {
            std.map.colorSpace = THREE.SRGBColorSpace;
            std.map.needsUpdate = true;
          }
          if ('envMapIntensity' in std) {
            std.envMapIntensity = Math.max(std.envMapIntensity ?? 1, 1.3);
          }
          return cloned;
        });
        mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0];

        const baseEmissive = clonedMats.map((m) => {
          const std = m as THREE.MeshStandardMaterial;
          return {
            color: std.emissive ? std.emissive.getHex() : 0x000000,
            intensity: typeof std.emissiveIntensity === 'number' ? std.emissiveIntensity : 0,
          };
        });

        const partId = `${id}-p${partIdx}`;
        const partName = mesh.name?.trim() || `Part ${partIdx}`;
        partIdx += 1;

        mesh.userData.cutterFileId = id;
        mesh.userData.cutterPartId = partId;

        const meshToRoot = new THREE.Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld);
        const origGeo = mesh.geometry.clone();
        const posAttr = origGeo.getAttribute('position');
        const idxAttr = origGeo.getIndex();
        const triCount = idxAttr
          ? Math.floor(idxAttr.count / 3)
          : posAttr
            ? Math.floor(posAttr.count / 3)
            : 0;

        meshes.push({
          partId,
          name: partName,
          mesh,
          origGeo,
          meshToRoot,
          origTriangleCount: triCount,
          baseEmissive,
        });
      }
    });

    const detected = detectRigPivots(root);
    const rig = detected.rig;
    const rigKind = detected.rigKind;
    const hasCustomJoints =
      rig.wheels.length > 0 ||
      rig.fans.length > 0 ||
      rig.customSpins.length > 0 ||
      rig.leftDoors.length > 0 ||
      rig.rightDoors.length > 0 ||
      Boolean(rig.bonnet) ||
      Boolean(rig.boot) ||
      Boolean(rig.humanArms.left) ||
      Boolean(rig.humanLegs.left);

    let mixer: THREE.AnimationMixer | null = null;
    const nonRigClips = animations.filter(
      (c) =>
        !['SpinWheelsAndFans', 'OpenDoors', 'OpenBonnet', 'OpenBoot', 'IdleAndWalk', 'RaiseArms', 'TurnHead'].includes(
          c.name,
        ),
    );
    if (nonRigClips.length > 0) {
      mixer = new THREE.AnimationMixer(rawModel);
      for (const clip of nonRigClips) {
        mixer.clipAction(clip).play();
      }
    }

    if (animeStyle) {
      applyAnimeLook(root, true);
    }

    const record: CutterFileRecord = {
      id,
      fileNumber,
      name: cleanName,
      fileName,
      format,
      saved: false,
      visible: true,
      root,
      origBox,
      meshes,
      cropBounds: { ...DEFAULT_CROP_BOUNDS },
      hiddenPartIds: new Set<string>(),
      undoStack: [],
      animeStyle,
      animations,
      mixer,
      rig,
      rigKind,
      spinActive: rigKind !== 'human' && (hasCustomJoints || nonRigClips.length > 0),
      doorsOpen: false,
      bonnetOpen: false,
      bootOpen: false,
      hasRigControls: hasCustomJoints || nonRigClips.length > 0,
    };

    this.scene.add(root);
    this.files.set(id, record);
    this.fileOrder.push(id);

    this.selectFile(id);
    this.focusFile(id);
    this.emitFiles();
    this.requestRender();

    return this.buildSummary(record);
  }

  public addRiggedForgeResult(
    result: RiggedForgeResult,
    animeStyle: boolean,
  ): CutterFileSummary {
    if (this.files.size >= MAX_CUTTER_FILES) {
      throw new Error(`Maximum of ${MAX_CUTTER_FILES} files reached in workshop.`);
    }
    const cleanName = result.blueprint.title || 'Forged_3D_Model';
    const fileName = `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.glb`;
    return this.mountModelIntoWorkbench(
      result.group,
      cleanName,
      fileName,
      'glb',
      result.animations,
      animeStyle,
      true,
    );
  }

  public replaceWithRiggedForgeResult(
    fileId: string,
    result: RiggedForgeResult,
    animeStyle: boolean,
  ): CutterFileSummary {
    const oldRec = this.files.get(fileId);
    if (!oldRec) {
      return this.addRiggedForgeResult(result, animeStyle);
    }
    const prevPos = oldRec.root.position.clone();
    const prevRot = oldRec.root.rotation.clone();
    const prevScale = oldRec.root.scale.clone();

    this.removeFile(fileId);
    const summary = this.addRiggedForgeResult(result, animeStyle);
    const nextRec = this.files.get(summary.id);
    if (nextRec) {
      nextRec.root.position.copy(prevPos);
      nextRec.root.rotation.copy(prevRot);
      nextRec.root.scale.copy(prevScale);
      nextRec.root.updateMatrixWorld(true);
      this.refreshSelectionHelper();
      this.focusFile(nextRec.id);
      this.emitFiles();
      this.requestRender();
      return this.buildSummary(nextRec);
    }
    return summary;
  }

  public async addUploadedFile(
    fileName: string,
    buffer: ArrayBuffer,
    format: UploadedAssetFormat,
    mimeType = 'image/png',
    animeStyle = false,
    photoOptions?: { photoPreviewUrl?: string; blueprint?: ForgeBlueprint | null },
  ): Promise<CutterFileSummary> {
    if (this.files.size >= MAX_CUTTER_FILES) {
      throw new Error(`Maximum of ${MAX_CUTTER_FILES} files reached in workshop.`);
    }

    let rawModel: THREE.Object3D;
    let animations: THREE.AnimationClip[] = [];

    if (format === 'glb' || format === 'gltf') {
      const gltf = await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>(
        (resolve, reject) => {
          this.gltfLoader.parse(
            buffer.slice(0),
            '',
            (res) => resolve({ scene: res.scene, animations: res.animations ?? [] }),
            (err) => reject(err instanceof Error ? err : new Error('Invalid GLB/GLTF file')),
          );
        },
      );
      rawModel = gltf.scene;
      animations = gltf.animations;
      if (photoOptions?.photoPreviewUrl) {
        await applyPhotoProjectionIfUntextured(
          rawModel,
          photoOptions.photoPreviewUrl,
          photoOptions.blueprint,
        );
      }
    } else if (format === 'obj') {
      const text = new TextDecoder().decode(buffer);
      rawModel = this.objLoader.parse(text);
    } else if (format === 'fbx') {
      const fbx = this.fbxLoader.parse(buffer.slice(0), '');
      rawModel = fbx;
      animations = fbx.animations ?? [];
    } else if (format === 'stl') {
      const geo = this.stlLoader.parse(buffer.slice(0));
      geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        metalness: 0.35,
        roughness: 0.4,
      });
      rawModel = new THREE.Mesh(geo, mat);
    } else {
      const blob = new Blob([buffer], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const tex = await new Promise<THREE.Texture>((resolve, reject) => {
        new THREE.TextureLoader().load(url, resolve, undefined, reject);
      });
      URL.revokeObjectURL(url);
      tex.colorSpace = THREE.SRGBColorSpace;
      const img = tex.image as { width?: number; height?: number };
      const aspect = img?.width && img?.height ? img.width / img.height : 1.4;
      const h = 3.2;
      rawModel = new THREE.Mesh(
        new THREE.PlaneGeometry(h * aspect, h),
        new THREE.MeshStandardMaterial({
          map: tex,
          side: THREE.DoubleSide,
          roughness: 0.65,
          metalness: 0.05,
        }),
      );
    }

    const cleanName = fileName.replace(/\.[^.]+$/, '');
    return this.mountModelIntoWorkbench(
      rawModel,
      cleanName,
      fileName,
      format,
      animations,
      animeStyle,
      false,
    );
  }

  private buildSummary(rec: CutterFileRecord): CutterFileSummary {
    const size = new THREE.Vector3();
    rec.origBox.getSize(size);
    return {
      id: rec.id,
      fileNumber: rec.fileNumber,
      name: rec.name,
      fileName: rec.fileName,
      format: rec.format,
      saved: rec.saved,
      visible: rec.visible,
      position: [round2(rec.root.position.x), round2(rec.root.position.y), round2(rec.root.position.z)],
      rotationDeg: [
        round2(THREE.MathUtils.radToDeg(rec.root.rotation.x)),
        round2(THREE.MathUtils.radToDeg(rec.root.rotation.y)),
        round2(THREE.MathUtils.radToDeg(rec.root.rotation.z)),
      ],
      scale: [round2(rec.root.scale.x), round2(rec.root.scale.y), round2(rec.root.scale.z)],
      boxSize: [
        round2(size.x * rec.root.scale.x),
        round2(size.y * rec.root.scale.y),
        round2(size.z * rec.root.scale.z),
      ],
      cropBounds: { ...rec.cropBounds },
      parts: rec.meshes.map((m) => ({
        partId: m.partId,
        name: m.name,
        visible: !rec.hiddenPartIds.has(m.partId) && m.mesh.visible,
        triangleCount: m.origTriangleCount,
      })),
      canUndo: rec.undoStack.length > 0,
      canReset: !isFullCropBounds(rec.cropBounds) || rec.hiddenPartIds.size > 0,
      hasHiddenParts: rec.hiddenPartIds.size > 0,
      isCropped: !isFullCropBounds(rec.cropBounds),
      animeStyle: rec.animeStyle,
      hasRigControls: rec.hasRigControls,
      rigKind: rec.rigKind,
      spinActive: rec.spinActive,
      doorsOpen: rec.doorsOpen,
      bonnetOpen: rec.bonnetOpen,
      bootOpen: rec.bootOpen,
      clipCount: rec.animations.length,
    };
  }

  private emitFiles(): void {
    const list = this.fileOrder
      .map((id) => this.files.get(id))
      .filter((r): r is CutterFileRecord => Boolean(r))
      .map((r) => this.buildSummary(r));
    this.callbacks.onFilesChanged?.(list);
  }

  public setAnimeStyle(fileId: string, enabled: boolean): void {
    const rec = this.files.get(fileId);
    if (!rec) return;
    rec.animeStyle = enabled;
    applyAnimeLook(rec.root, enabled);
    this.emitFiles();
    this.requestRender();
  }

  public setRigAnimationState(
    fileId: string,
    patch: {
      spinActive?: boolean;
      doorsOpen?: boolean;
      bonnetOpen?: boolean;
      bootOpen?: boolean;
    },
  ): void {
    const rec = this.files.get(fileId);
    if (!rec) return;
    if (patch.spinActive !== undefined) rec.spinActive = patch.spinActive;
    if (patch.doorsOpen !== undefined) rec.doorsOpen = patch.doorsOpen;
    if (patch.bonnetOpen !== undefined) rec.bonnetOpen = patch.bonnetOpen;
    if (patch.bootOpen !== undefined) rec.bootOpen = patch.bootOpen;
    this.emitFiles();
    this.requestRender();
  }

  public updatePartMaterial(
    fileId: string,
    partId: string,
    patch: { color?: string; metalness?: number; roughness?: number; emissiveIntensity?: number },
  ): void {
    const rec = this.files.get(fileId);
    if (!rec) return;
    const entry = rec.meshes.find((m) => m.partId === partId);
    if (!entry) return;
    const mats = Array.isArray(entry.mesh.material) ? entry.mesh.material : [entry.mesh.material];
    mats.forEach((m, idx) => {
      const std = m as THREE.MeshStandardMaterial;
      if (!std) return;
      if (patch.color && std.color) {
        std.color.set(patch.color);
      }
      if (patch.metalness !== undefined && 'metalness' in std) {
        std.metalness = patch.metalness;
      }
      if (patch.roughness !== undefined && 'roughness' in std) {
        std.roughness = patch.roughness;
      }
      if (patch.emissiveIntensity !== undefined && std.emissive) {
        if (patch.emissiveIntensity > 0 && patch.color) {
          std.emissive.set(patch.color);
        } else if (patch.emissiveIntensity === 0) {
          std.emissive.setHex(0x000000);
        }
        std.emissiveIntensity = patch.emissiveIntensity;
        entry.baseEmissive[idx] = {
          color: std.emissive.getHex(),
          intensity: patch.emissiveIntensity,
        };
      }
      std.needsUpdate = true;
    });
    this.requestRender();
  }

  public nudgeSubPartPosition(
    fileId: string,
    partId: string,
    dx: number,
    dy: number,
    dz: number,
  ): void {
    const rec = this.files.get(fileId);
    if (!rec) return;
    const entry = rec.meshes.find((m) => m.partId === partId);
    if (!entry) return;
    entry.mesh.position.x = round2(entry.mesh.position.x + dx);
    entry.mesh.position.y = round2(entry.mesh.position.y + dy);
    entry.mesh.position.z = round2(entry.mesh.position.z + dz);
    entry.mesh.updateMatrixWorld(true);
    this.refreshSelectionHelper();
    this.requestRender();
  }

  private clearAllPartHighlights(): void {
    this.files.forEach((rec) => {
      for (const entry of rec.meshes) {
        const mats = Array.isArray(entry.mesh.material)
          ? entry.mesh.material
          : [entry.mesh.material];
        mats.forEach((m, idx) => {
          const std = m as THREE.MeshStandardMaterial;
          const orig = entry.baseEmissive[idx];
          if (std && std.emissive && orig) {
            std.emissive.setHex(orig.color);
            std.emissiveIntensity = orig.intensity;
          }
        });
      }
    });
  }

  private highlightPart(rec: CutterFileRecord, partId: string | null): void {
    this.clearAllPartHighlights();
    if (!partId) return;
    const entry = rec.meshes.find((m) => m.partId === partId);
    if (!entry) return;
    const mats = Array.isArray(entry.mesh.material)
      ? entry.mesh.material
      : [entry.mesh.material];
    mats.forEach((m) => {
      const std = m as THREE.MeshStandardMaterial;
      if (std && std.emissive) {
        std.emissive.setHex(0xf43f5e);
        std.emissiveIntensity = 0.65;
      }
    });
  }

  private refreshSelectionHelper(): void {
    if (this.selectionHelper) {
      this.scene.remove(this.selectionHelper);
      this.selectionHelper.dispose();
      this.selectionHelper = null;
    }
    if (!this.selectedFileId) return;
    const rec = this.files.get(this.selectedFileId);
    if (!rec || !rec.visible) return;
    this.selectionHelper = new THREE.BoxHelper(rec.root, 0x22d3ee);
    this.selectionHelper.userData.isCutterHelper = true;
    this.scene.add(this.selectionHelper);
  }

  public selectFile(fileId: string | null): void {
    this.selectedFileId = fileId;
    this.selectedPartId = null;
    this.clearAllPartHighlights();

    if (!fileId || !this.files.has(fileId)) {
      this.transformControls.detach();
      this.cropPreviewGroup.visible = false;
      this.refreshSelectionHelper();
      this.callbacks.onSelectionChanged?.(null, null);
      this.requestRender();
      return;
    }

    const rec = this.files.get(fileId)!;
    if (this.currentTool !== 'hand' && !this.tapPartMode && rec.visible) {
      this.transformControls.attach(rec.root);
    } else {
      this.transformControls.detach();
    }
    this.refreshSelectionHelper();
    this.previewCropBox(fileId, rec.cropBounds);
    this.callbacks.onSelectionChanged?.(fileId, null);
    this.requestRender();
  }

  public selectPart(fileId: string, partId: string | null): void {
    if (this.selectedFileId !== fileId) {
      this.selectFile(fileId);
    }
    const rec = this.files.get(fileId);
    if (!rec) return;
    this.selectedPartId = partId;
    this.highlightPart(rec, partId);
    this.callbacks.onSelectionChanged?.(fileId, partId);
    this.requestRender();
  }

  public setTapPartMode(enabled: boolean): void {
    this.tapPartMode = enabled;
    if (enabled) {
      this.transformControls.detach();
    } else if (this.selectedFileId && this.currentTool !== 'hand') {
      const rec = this.files.get(this.selectedFileId);
      if (rec && rec.visible) this.transformControls.attach(rec.root);
      this.clearAllPartHighlights();
      this.selectedPartId = null;
      this.callbacks.onSelectionChanged?.(this.selectedFileId, null);
    }
    this.requestRender();
  }

  public setGizmoTool(tool: CutterTool): void {
    this.currentTool = tool;
    if (tool === 'hand' || this.tapPartMode) {
      this.transformControls.detach();
    } else {
      const modeMap: Record<'move' | 'rotate' | 'scale', 'translate' | 'rotate' | 'scale'> = {
        move: 'translate',
        rotate: 'rotate',
        scale: 'scale',
      };
      this.transformControls.setMode(modeMap[tool]);
      if (this.selectedFileId) {
        const rec = this.files.get(this.selectedFileId);
        if (rec && rec.visible) {
          this.transformControls.attach(rec.root);
        }
      }
    }
    this.requestRender();
  }

  public previewCropBox(fileId: string, bounds: CropBounds): void {
    const rec = this.files.get(fileId);
    if (!rec || !rec.visible || isFullCropBounds(bounds)) {
      this.cropPreviewGroup.visible = false;
      this.requestRender();
      return;
    }

    const box = rec.origBox;
    const minX = THREE.MathUtils.lerp(box.min.x, box.max.x, bounds.minX);
    const maxX = THREE.MathUtils.lerp(box.min.x, box.max.x, bounds.maxX);
    const minY = THREE.MathUtils.lerp(box.min.y, box.max.y, bounds.minY);
    const maxY = THREE.MathUtils.lerp(box.min.y, box.max.y, bounds.maxY);
    const minZ = THREE.MathUtils.lerp(box.min.z, box.max.z, bounds.minZ);
    const maxZ = THREE.MathUtils.lerp(box.min.z, box.max.z, bounds.maxZ);

    const sx = Math.max(0.02, maxX - minX);
    const sy = Math.max(0.02, maxY - minY);
    const sz = Math.max(0.02, maxZ - minZ);
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;

    this.cropPreviewGroup.visible = true;
    this.cropPreviewGroup.position.copy(rec.root.position);
    this.cropPreviewGroup.quaternion.copy(rec.root.quaternion);
    this.cropPreviewGroup.scale.copy(rec.root.scale);

    this.cropBoxFill.position.set(cx, cy, cz);
    this.cropBoxFill.scale.set(sx, sy, sz);
    this.cropBoxEdges.position.set(cx, cy, cz);
    this.cropBoxEdges.scale.set(sx, sy, sz);
    this.requestRender();
  }

  private rebuildMeshesForState(rec: CutterFileRecord): void {
    stripAnimeOutlines(rec.root);

    for (const entry of rec.meshes) {
      const isHidden = rec.hiddenPartIds.has(entry.partId);
      if (isHidden) {
        entry.mesh.visible = false;
        continue;
      }

      if (isFullCropBounds(rec.cropBounds)) {
        if (entry.mesh.geometry !== entry.origGeo) {
          entry.mesh.geometry.dispose();
        }
        entry.mesh.geometry = entry.origGeo.clone();
        entry.mesh.visible = true;
      } else {
        const clipped = clipGeometryToCropBox(
          entry.origGeo,
          entry.meshToRoot,
          rec.origBox,
          rec.cropBounds,
        );
        if (entry.mesh.geometry !== entry.origGeo) {
          entry.mesh.geometry.dispose();
        }
        if (clipped) {
          entry.mesh.geometry = clipped;
          entry.mesh.visible = true;
        } else {
          entry.mesh.geometry = new THREE.BufferGeometry();
          entry.mesh.visible = false;
        }
      }

      if (rec.animeStyle && entry.mesh.visible) {
        rebuildAnimeOutlineForMesh(entry.mesh);
      }
    }

    if (this.selectionHelper && this.selectedFileId === rec.id) {
      this.selectionHelper.update();
    }
    this.previewCropBox(rec.id, rec.cropBounds);
    this.emitFiles();
    this.requestRender();
  }

  public applyCrop(fileId: string, bounds: CropBounds): void {
    const rec = this.files.get(fileId);
    if (!rec) return;

    rec.undoStack.push({
      cropBounds: { ...rec.cropBounds },
      hiddenPartIds: Array.from(rec.hiddenPartIds),
    });
    rec.cropBounds = { ...bounds };
    this.rebuildMeshesForState(rec);
  }

  public removeSubPart(fileId: string, partId: string): void {
    const rec = this.files.get(fileId);
    if (!rec || rec.hiddenPartIds.has(partId)) return;

    rec.undoStack.push({
      cropBounds: { ...rec.cropBounds },
      hiddenPartIds: Array.from(rec.hiddenPartIds),
    });
    rec.hiddenPartIds.add(partId);
    if (this.selectedPartId === partId) {
      this.selectedPartId = null;
      this.clearAllPartHighlights();
      this.callbacks.onSelectionChanged?.(fileId, null);
    }
    this.rebuildMeshesForState(rec);
  }

  public restoreSubPart(fileId: string, partId: string): void {
    const rec = this.files.get(fileId);
    if (!rec || !rec.hiddenPartIds.has(partId)) return;

    rec.undoStack.push({
      cropBounds: { ...rec.cropBounds },
      hiddenPartIds: Array.from(rec.hiddenPartIds),
    });
    rec.hiddenPartIds.delete(partId);
    this.rebuildMeshesForState(rec);
  }

  public undoFileEdit(fileId: string): void {
    const rec = this.files.get(fileId);
    if (!rec || rec.undoStack.length === 0) return;
    const prev = rec.undoStack.pop()!;
    rec.cropBounds = { ...prev.cropBounds };
    rec.hiddenPartIds = new Set(prev.hiddenPartIds);
    this.rebuildMeshesForState(rec);
  }

  public resetFileCuts(fileId: string): void {
    const rec = this.files.get(fileId);
    if (!rec) return;
    if (isFullCropBounds(rec.cropBounds) && rec.hiddenPartIds.size === 0) return;

    rec.undoStack.push({
      cropBounds: { ...rec.cropBounds },
      hiddenPartIds: Array.from(rec.hiddenPartIds),
    });
    rec.cropBounds = { ...DEFAULT_CROP_BOUNDS };
    rec.hiddenPartIds.clear();
    this.rebuildMeshesForState(rec);
  }

  public compressFile(fileId: string, level: CompressionLevel): { before: number; after: number } | null {
    const rec = this.files.get(fileId);
    if (!rec) return null;

    let before = 0;
    let after = 0;
    stripAnimeOutlines(rec.root);

    for (const entry of rec.meshes) {
      if (!entry.mesh.visible || rec.hiddenPartIds.has(entry.partId)) continue;
      const curPos = entry.mesh.geometry.getAttribute('position');
      const curIdx = entry.mesh.geometry.getIndex();
      const curTris = curIdx
        ? Math.floor(curIdx.count / 3)
        : curPos
          ? Math.floor(curPos.count / 3)
          : 0;
      before += curTris;

      const compressed = compressBufferGeometry(entry.mesh.geometry, level);
      if (entry.mesh.geometry !== entry.origGeo) {
        entry.mesh.geometry.dispose();
      }
      entry.mesh.geometry = compressed;
      const newPos = compressed.getAttribute('position');
      const newIdx = compressed.getIndex();
      const newTris = newIdx
        ? Math.floor(newIdx.count / 3)
        : newPos
          ? Math.floor(newPos.count / 3)
          : 0;
      after += newTris;
      entry.origTriangleCount = newTris;

      if (rec.animeStyle) {
        rebuildAnimeOutlineForMesh(entry.mesh);
      }
    }

    this.emitFiles();
    this.requestRender();
    return { before, after };
  }

  public toggleSaveFile(fileId: string, saved?: boolean): void {
    const rec = this.files.get(fileId);
    if (!rec) return;
    rec.saved = saved !== undefined ? saved : !rec.saved;
    this.emitFiles();
  }

  public toggleVisibleFile(fileId: string): void {
    const rec = this.files.get(fileId);
    if (!rec) return;
    rec.visible = !rec.visible;
    rec.root.visible = rec.visible;
    if (!rec.visible && this.selectedFileId === fileId) {
      this.transformControls.detach();
      this.cropPreviewGroup.visible = false;
    } else if (rec.visible && this.selectedFileId === fileId && this.currentTool !== 'hand' && !this.tapPartMode) {
      this.transformControls.attach(rec.root);
    }
    this.refreshSelectionHelper();
    this.emitFiles();
    this.requestRender();
  }

  public nudgeFilePosition(fileId: string, dx: number, dy: number, dz: number): void {
    const rec = this.files.get(fileId);
    if (!rec) return;
    rec.root.position.x = round2(rec.root.position.x + dx);
    rec.root.position.y = round2(rec.root.position.y + dy);
    rec.root.position.z = round2(rec.root.position.z + dz);
    rec.root.updateMatrixWorld(true);
    this.refreshSelectionHelper();
    this.previewCropBox(fileId, rec.cropBounds);
    this.emitFiles();
    this.requestRender();
  }

  public rotateFile90(fileId: string): void {
    const rec = this.files.get(fileId);
    if (!rec) return;
    const nextYaw = Math.round(((THREE.MathUtils.radToDeg(rec.root.rotation.y) + 90) % 360 + 360) % 360);
    rec.root.rotation.y = THREE.MathUtils.degToRad(nextYaw);
    rec.root.updateMatrixWorld(true);
    this.refreshSelectionHelper();
    this.previewCropBox(fileId, rec.cropBounds);
    this.emitFiles();
    this.requestRender();
  }

  public snapFileToFloor(fileId: string): void {
    const rec = this.files.get(fileId);
    if (!rec) return;
    rec.root.updateMatrixWorld(true);
    computeTightVertexBounds(rec.root, _tmpBox);
    if (Number.isFinite(_tmpBox.min.y)) {
      rec.root.position.y = round2(rec.root.position.y - _tmpBox.min.y);
    } else {
      rec.root.position.y = 0;
    }
    rec.root.updateMatrixWorld(true);
    this.refreshSelectionHelper();
    this.previewCropBox(fileId, rec.cropBounds);
    this.emitFiles();
    this.requestRender();
  }

  public snapFileNextTo(fileId: string, anchorId: string): void {
    const rec = this.files.get(fileId);
    const anchor = this.files.get(anchorId);
    if (!rec || !anchor || fileId === anchorId) return;
    rec.root.updateMatrixWorld(true);
    anchor.root.updateMatrixWorld(true);
    const recBox = computeTightVertexBounds(rec.root, new THREE.Box3());
    const ancBox = computeTightVertexBounds(anchor.root, new THREE.Box3());
    const recSize = recBox.getSize(new THREE.Vector3());
    const ancCenter = ancBox.getCenter(new THREE.Vector3());
    rec.root.position.set(
      round2(ancBox.max.x + recSize.x * 0.5),
      round2(anchor.root.position.y),
      round2(ancCenter.z),
    );
    rec.root.updateMatrixWorld(true);
    this.refreshSelectionHelper();
    this.previewCropBox(fileId, rec.cropBounds);
    this.emitFiles();
    this.requestRender();
  }

  public removeFile(fileId: string): void {
    const rec = this.files.get(fileId);
    if (!rec) return;
    if (this.selectedFileId === fileId) {
      this.transformControls.detach();
      this.selectedFileId = null;
      this.selectedPartId = null;
      this.cropPreviewGroup.visible = false;
    }
    rec.mixer?.stopAllAction();
    this.scene.remove(rec.root);
    for (const entry of rec.meshes) {
      entry.origGeo.dispose();
    }
    disposeThreeObject(rec.root);
    this.files.delete(fileId);
    this.fileOrder = this.fileOrder.filter((id) => id !== fileId);

    if (!this.selectedFileId && this.fileOrder.length > 0) {
      this.selectFile(this.fileOrder[this.fileOrder.length - 1]);
    } else {
      this.refreshSelectionHelper();
      this.callbacks.onSelectionChanged?.(this.selectedFileId, this.selectedPartId);
    }
    this.emitFiles();
    this.requestRender();
  }

  public focusFile(fileId: string): void {
    const rec = this.files.get(fileId);
    if (!rec) return;
    computeTightVertexBounds(rec.root, _tmpBox);
    _tmpBox.getCenter(_tmpCenter);
    _tmpBox.getSize(_tmpSize);
    const radius = Math.max(_tmpSize.x, _tmpSize.y, _tmpSize.z, 2);
    const dist = Math.max(radius * 2.1, 4.2);
    _camGoalTarget.copy(_tmpCenter);
    _camGoalPos.set(_tmpCenter.x + dist * 0.65, _tmpCenter.y + dist * 0.48, _tmpCenter.z + dist * 0.72);
    this.cameraTransitioning = true;
    this.requestRender();
  }

  public setCameraAxisView(axis: 'px' | 'nx' | 'py' | 'pz' | 'nz' | 'iso'): void {
    const dist = Math.max(this.camera.position.distanceTo(this.orbitControls.target), 4);
    _camGoalTarget.copy(this.orbitControls.target);
    if (axis === 'px') {
      _camGoalPos.set(_camGoalTarget.x + dist, _camGoalTarget.y + 0.5, _camGoalTarget.z);
    } else if (axis === 'nx') {
      _camGoalPos.set(_camGoalTarget.x - dist, _camGoalTarget.y + 0.5, _camGoalTarget.z);
    } else if (axis === 'py') {
      _camGoalPos.set(_camGoalTarget.x + 0.01, _camGoalTarget.y + dist, _camGoalTarget.z + 0.01);
    } else if (axis === 'pz') {
      _camGoalPos.set(_camGoalTarget.x, _camGoalTarget.y + 0.5, _camGoalTarget.z + dist);
    } else if (axis === 'nz') {
      _camGoalPos.set(_camGoalTarget.x, _camGoalTarget.y + 0.5, _camGoalTarget.z - dist);
    } else {
      _camGoalPos.set(
        _camGoalTarget.x + dist * 0.62,
        _camGoalTarget.y + dist * 0.44,
        _camGoalTarget.z + dist * 0.72,
      );
    }
    this.cameraTransitioning = true;
    this.requestRender();
  }

  public zoomBy(factor: number): void {
    _tmpVec.copy(this.camera.position).sub(this.orbitControls.target);
    const nextDist = THREE.MathUtils.clamp(
      _tmpVec.length() * factor,
      this.orbitControls.minDistance,
      this.orbitControls.maxDistance,
    );
    _tmpVec.normalize().multiplyScalar(nextDist);
    _camGoalTarget.copy(this.orbitControls.target);
    _camGoalPos.copy(this.orbitControls.target).add(_tmpVec);
    this.cameraTransitioning = true;
    this.requestRender();
  }

  public async exportJoinedModel(
    format: ExportModelFormat,
    options?: { onlyFileId?: string; baseName?: string },
  ): Promise<{ blob: Blob; filename: string; meshCount: number }> {
    const targetIds = options?.onlyFileId
      ? [options.onlyFileId]
      : this.fileOrder.filter((id) => {
          const rec = this.files.get(id);
          return Boolean(rec && rec.visible);
        });

    // If exporting a single rigged model as .glb, preserve hierarchy & AnimationClips!
    if (format === 'glb' && targetIds.length === 1) {
      const rec = this.files.get(targetIds[0]);
      if (rec && rec.visible && rec.animations.length > 0 && isFullCropBounds(rec.cropBounds)) {
        const clonedRoot = rec.root.clone(true);
        stripAnimeOutlines(clonedRoot);
        let meshCount = 0;
        clonedRoot.traverse((c) => {
          if ((c as THREE.Mesh).isMesh && c.visible) meshCount += 1;
        });
        if (meshCount > 0) {
          const blob = await exportSceneGroupToBlob(clonedRoot, 'glb', rec.animations);
          const safeBase =
            (options?.baseName || rec.name || 'rigged-model')
              .replace(/[^a-zA-Z0-9_-]+/g, '-')
              .replace(/^-+|-+$/g, '')
              .toLowerCase() || 'model';
          return {
            blob,
            filename: `${safeBase}.glb`,
            meshCount,
          };
        }
      }
    }

    const exportGroup = new THREE.Group();
    exportGroup.name = options?.baseName || 'Forge3D_Joined_Model';

    const combinedBox = new THREE.Box3();
    let meshCount = 0;
    const tempGeos: THREE.BufferGeometry[] = [];

    for (const id of targetIds) {
      const rec = this.files.get(id);
      if (!rec || !rec.visible) continue;
      rec.root.updateMatrixWorld(true);

      const fileGroup = new THREE.Group();
      fileGroup.name = rec.name;

      for (const entry of rec.meshes) {
        if (!entry.mesh.visible || rec.hiddenPartIds.has(entry.partId)) continue;
        const pos = entry.mesh.geometry.getAttribute('position');
        if (!pos || pos.count < 3) continue;

        const clonedGeo = entry.mesh.geometry.clone();
        clonedGeo.applyMatrix4(entry.mesh.matrixWorld);
        clonedGeo.computeBoundingBox();
        if (clonedGeo.boundingBox) {
          combinedBox.union(clonedGeo.boundingBox);
        }
        tempGeos.push(clonedGeo);

        const bakedMesh = new THREE.Mesh(clonedGeo, entry.mesh.material);
        bakedMesh.name = entry.name;
        fileGroup.add(bakedMesh);
        meshCount += 1;
      }

      if (fileGroup.children.length > 0) {
        exportGroup.add(fileGroup);
      }
    }

    if (meshCount === 0) {
      throw new Error('No visible geometry left to export.');
    }

    const center = combinedBox.getCenter(new THREE.Vector3());
    const offset = new THREE.Vector3(-center.x, -combinedBox.min.y, -center.z);
    exportGroup.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        (child as THREE.Mesh).geometry.translate(offset.x, offset.y, offset.z);
      }
    });

    const blob = await exportSceneGroupToBlob(exportGroup, format);
    tempGeos.forEach((g) => g.dispose());

    const safeBase =
      (options?.baseName || (targetIds.length > 1 ? 'joined-model' : 'cut-model'))
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .toLowerCase() || 'model';

    return {
      blob,
      filename: `${safeBase}.${format}`,
      meshCount,
    };
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.transformControls.dispose();
    this.orbitControls.dispose();

    this.files.forEach((rec) => {
      rec.mixer?.stopAllAction();
      for (const entry of rec.meshes) {
        entry.origGeo.dispose();
      }
      disposeThreeObject(rec.root);
    });
    this.files.clear();
    this.fileOrder = [];
    this.floorTex.dispose();
    this.cropBoxFill.geometry.dispose();
    (this.cropBoxFill.material as THREE.Material).dispose();
    this.cropBoxEdges.geometry.dispose();
    (this.cropBoxEdges.material as THREE.Material).dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}

function _centerOffset(v: number): number {
  return Number.isFinite(v) ? v : 0;
}
