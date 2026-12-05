import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {
  CameraPreset,
  CameraTrackMode,
  EditorMode,
  EnvironmentSettings,
  PrimitiveType,
  SceneObjectRecord,
  ScreenLabelProjection,
  SkyPreset,
  TransformTool,
  UploadedAssetFormat,
} from '../types/scene';
import { SceneSoundEngine } from '../audio/soundEngine';
import {
  buildRealisticAssetGroup,
  createProceduralTexturePack,
  ProceduralTexturePack,
} from './realisticBuilders';

// Pre-allocated math helpers outside render loop (zero per-frame GC)
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _box = new THREE.Box3();
const _meshBox = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _downRay = new THREE.Raycaster();
const _downDir = new THREE.Vector3(0, -1, 0);
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  hero: { pos: [11, 6.5, 13], target: [0, 0.8, 0] },
  top: { pos: [0.01, 28, 0.01], target: [0, 0, 0] },
  front: { pos: [0.01, 3, 15], target: [0, 0.8, 0] },
  side: { pos: [16, 3, 0.01], target: [0, 0.8, 0] },
  rear: { pos: [0.01, 3.2, -15], target: [0, 0.8, 0] },
};

export interface DriveTouchInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  brake: boolean;
  boost: boolean;
  steerAngle: number;
}

export interface EngineCallbacks {
  onSelectObject?: (id: string | null) => void;
  onObjectTransformChanged?: (
    id: string,
    position: [number, number, number],
    rotation: [number, number, number],
    scale: [number, number, number],
  ) => void;
  onLabelsUpdated?: (labels: ScreenLabelProjection[]) => void;
  onSpeedUpdated?: (kmh: number) => void;
  onZoomUpdated?: (percent: number) => void;
  onCameraOrientation?: (quat: [number, number, number, number]) => void;
  onScriptError?: (id: string, message: string) => void;
  onContextLost?: (lost: boolean) => void;
}

type CompiledScriptFn = (
  obj: {
    position: { x: number; y: number; z: number };
    rotationDeg: { x: number; y: number; z: number };
  },
  dt: number,
  t: number,
  speed: number,
  radius: number,
  startPos: { x: number; y: number; z: number },
  targetPos: { x: number; y: number; z: number } | null,
  mathObj: Math,
) => void;

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createFloorTileTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#141923';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 510, 510);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.04)';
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
    for (let i = 0; i < 1600; i += 1) {
      const x = (i * 97) % 512;
      const y = (i * 223) % 512;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(90, 90);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createRoadAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1d222c';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2800; i += 1) {
      const x = (i * 73) % 512;
      const y = (i * 197) % 512;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
    ctx.fillRect(22, 0, 10, 512);
    ctx.fillRect(480, 0, 10, 512);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.85)';
    for (let y = 16; y < 512; y += 96) {
      ctx.fillRect(251, y, 10, 52);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createCheckerTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cell = 16;
    for (let y = 0; y < 64; y += cell) {
      for (let x = 0; x < 256; x += cell) {
        const even = (x / cell + y / cell) % 2 === 0;
        ctx.fillStyle = even ? '#f8fafc' : '#0f172a';
        ctx.fillRect(x, y, cell, cell);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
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

function round3(n: number): number {
  return Math.round(n * 100) / 100;
}

const _vTmp = new THREE.Vector3();
const _instMat = new THREE.Matrix4();
const _worldMat = new THREE.Matrix4();

function isMeshIgnorableForGroundBounds(mesh: THREE.Mesh): boolean {
  if (!mesh.visible) return true;
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const allInvisible = mats.every(
    (m) => !m || m.visible === false || (m.transparent && m.opacity <= 0.08),
  );
  return allInvisible;
}

// Compute tight world/local bounding box from ACTUAL visible mesh vertices (never inflated rotated AABBs or shadow-catcher empties)
function computeMeshBounds(root: THREE.Object3D, outBox: THREE.Box3): THREE.Box3 {
  root.updateMatrixWorld(true);
  outBox.makeEmpty();
  let foundVertex = false;

  root.traverse((child) => {
    if (child.userData?.isEditorHelper || !child.visible) return;
    if ((child as THREE.InstancedMesh).isInstancedMesh) {
      const inst = child as THREE.InstancedMesh;
      if (isMeshIgnorableForGroundBounds(inst)) return;
      if (!inst.geometry.boundingBox) inst.geometry.computeBoundingBox();
      if (!inst.geometry.boundingBox) return;
      for (let i = 0; i < inst.count; i += 1) {
        inst.getMatrixAt(i, _instMat);
        _worldMat.multiplyMatrices(inst.matrixWorld, _instMat);
        _meshBox.copy(inst.geometry.boundingBox).applyMatrix4(_worldMat);
        if (Number.isFinite(_meshBox.min.y) && Number.isFinite(_meshBox.max.y)) {
          outBox.union(_meshBox);
          foundVertex = true;
        }
      }
      return;
    }

    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      if (isMeshIgnorableForGroundBounds(mesh)) return;
      const posAttr = mesh.geometry?.getAttribute('position');
      if (posAttr && posAttr.count > 0) {
        const step = posAttr.count > 4000 ? Math.floor(posAttr.count / 4000) : 1;
        for (let i = 0; i < posAttr.count; i += step) {
          _vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
          if (Number.isFinite(_vTmp.x) && Number.isFinite(_vTmp.y) && Number.isFinite(_vTmp.z)) {
            outBox.expandByPoint(_vTmp);
            foundVertex = true;
          }
        }
        // Always include last vertex for completeness
        if (step > 1) {
          _vTmp.fromBufferAttribute(posAttr, posAttr.count - 1).applyMatrix4(mesh.matrixWorld);
          if (Number.isFinite(_vTmp.y)) outBox.expandByPoint(_vTmp);
        }
      }
    }
  });

  if (!foundVertex) {
    outBox.setFromObject(root);
  }
  return outBox;
}

export class UnitySceneEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private orbitControls: OrbitControls;
  private transformControls: TransformControls;
  public soundEngine = new SceneSoundEngine();

  private keyLight!: THREE.DirectionalLight;
  private fillLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private softbox: THREE.RectAreaLight | null = null;
  private groundMesh!: THREE.Mesh;
  private groundMat!: THREE.MeshStandardMaterial;
  private gridHelper!: THREE.GridHelper;
  private selectionBoxHelper: THREE.BoxHelper | null = null;

  private gltfLoader: GLTFLoader;
  private dracoLoader: DRACOLoader;
  private objLoader: OBJLoader;
  private fbxLoader: FBXLoader;
  private stlLoader: STLLoader;

  private objectMap = new Map<string, THREE.Object3D>();
  private recordMap = new Map<string, SceneObjectRecord>();
  private helperMeshes: THREE.Object3D[] = [];
  private originalMaterials = new Map<
    string,
    Map<THREE.Mesh, THREE.Material | THREE.Material[]>
  >();

  private selectedId: string | null = null;
  private currentTool: TransformTool = 'move';
  private editorMode: EditorMode = 'edit';
  private snapToGrid = false;
  private gridSize = 0.5;
  private floorLock = true;

  // Live scripts, sound & camera tracking
  private compiledScripts = new Map<string, CompiledScriptFn>();
  private scriptStartTransforms = new Map<
    string,
    { pos: THREE.Vector3; rot: THREE.Euler }
  >();
  private lastFramePositions = new Map<string, THREE.Vector3>();
  private playElapsed = 0;
  private trackingTargetId: string | null = null;
  private trackingMode: CameraTrackMode = 'off';

  // Play mode driving state (ONLY active when a drivable vehicle exists!)
  private keysPressed = new Set<string>();
  private touchDrive: DriveTouchInput = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    brake: false,
    boost: false,
    steerAngle: 0,
  };
  private driveVehicleId: string | null = null;
  private driveVelocity = 0;
  private driveSavedTransforms = new Map<
    string,
    { pos: THREE.Vector3; rot: THREE.Euler; scale: THREE.Vector3 }
  >();
  private savedEditCameraPos = new THREE.Vector3();
  private savedEditCameraTarget = new THREE.Vector3();

  private pointerDownPos = { x: 0, y: 0 };
  private cameraTransitioning = false;
  private clock = new THREE.Clock();
  private frameId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private disposed = false;

  private resizeObserver: ResizeObserver;
  private floorTex: THREE.CanvasTexture;
  private roadTex: THREE.CanvasTexture;
  private checkerTex: THREE.CanvasTexture;
  private texPack: ProceduralTexturePack;

  constructor(container: HTMLElement, callbacks: EngineCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d1017);
    this.scene.fog = new THREE.FogExp2(0x0d1017, 0.0032);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 1.35;
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.floorTex = createFloorTileTexture(maxAniso);
    this.roadTex = createRoadAsphaltTexture(maxAniso);
    this.checkerTex = createCheckerTexture(maxAniso);
    this.floorTex.userData.sharedTex = true;
    this.roadTex.userData.sharedTex = true;
    this.checkerTex.userData.sharedTex = true;
    this.texPack = createProceduralTexturePack(maxAniso);

    // 5mm near plane + 0.002 minDistance allows face-to-face and inside-cabin inspection
    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.005, 1600);
    this.camera.position.set(...CAMERA_PRESETS.hero.pos);

    this.orbitControls = new OrbitControls(this.camera, canvas);
    this.orbitControls.target.set(...CAMERA_PRESETS.hero.target);
    this.orbitControls.enableDamping = !this.isSoftwareGl;
    this.orbitControls.dampingFactor = 0.07;
    this.orbitControls.minDistance = 0.002;
    this.orbitControls.maxDistance = 650;
    this.orbitControls.zoomSpeed = 1.65;
    this.orbitControls.maxPolarAngle = Math.PI / 2 - 0.01;

    this.orbitControls.addEventListener('start', () => {
      this.cameraTransitioning = false;
    });
    this.orbitControls.addEventListener('change', () => {
      if (this.camera.position.y < 0.03) {
        this.camera.position.y = 0.03;
      }
      this.emitCameraMetrics();
      this.emitProjectedLabels();
      this.requestRender();
    });

    this.transformControls = new TransformControls(this.camera, canvas);
    this.transformControls.setSize(0.85);
    this.scene.add(this.transformControls.getHelper());

    this.transformControls.addEventListener('dragging-changed', (event) => {
      this.orbitControls.enabled = !(event as { value: boolean }).value;
    });

    this.transformControls.addEventListener('objectChange', () => {
      if (!this.selectedId) return;
      const obj = this.objectMap.get(this.selectedId);
      const rec = this.recordMap.get(this.selectedId);
      if (!obj || !rec) return;

      // Enforce Floor Lock so dragged/scaled/rotated models NEVER sink below the solid floor Y=0
      if (this.floorLock && rec.kind !== 'light') {
        this.clampObjectAboveFloor(obj);
      } else if (this.floorLock && obj.position.y < 0) {
        obj.position.y = 0;
      }

      if (this.selectionBoxHelper) {
        this.selectionBoxHelper.update();
      }
      this.callbacks.onObjectTransformChanged?.(
        this.selectedId,
        [round3(obj.position.x), round3(obj.position.y), round3(obj.position.z)],
        [
          round3(THREE.MathUtils.radToDeg(obj.rotation.x)),
          round3(THREE.MathUtils.radToDeg(obj.rotation.y)),
          round3(THREE.MathUtils.radToDeg(obj.rotation.z)),
        ],
        [round3(obj.scale.x), round3(obj.scale.y), round3(obj.scale.z)],
      );
      this.emitProjectedLabels();
      this.requestRender();
    });

    this.setupLighting();
    this.setupGroundAndGrid();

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
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.requestRender();
  }

  private setupLighting(): void {
    const ambient = new THREE.AmbientLight(0xffffff, 0.55);
    this.scene.add(ambient);

    this.hemiLight = new THREE.HemisphereLight(0xe2e8f0, 0x334155, 0.95);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff7ed, 2.3);
    this.keyLight.position.set(24, 40, 20);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 150;
    const d = 50;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0x93c5fd, 0.85);
    this.fillLight.position.set(-20, 14, -14);
    this.scene.add(this.fillLight);

    if (!this.isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      this.softbox = new THREE.RectAreaLight(0xffffff, 2.0, 14, 5);
      this.softbox.position.set(0, 12, 0);
      this.softbox.lookAt(0, 0, 0);
      this.scene.add(this.softbox);
    }
  }

  private setupGroundAndGrid(): void {
    // Solid floor slab whose TOP surface sits at exact Y = 0.000
    const groundGeo = new THREE.CylinderGeometry(420, 420, 0.4, 72);
    this.groundMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.floorTex,
      roughness: 0.86,
      metalness: 0.08,
    });
    this.groundMesh = new THREE.Mesh(groundGeo, this.groundMat);
    this.groundMesh.position.y = -0.2;
    this.groundMesh.receiveShadow = true;
    this.scene.add(this.groundMesh);

    this.gridHelper = new THREE.GridHelper(280, 280, 0x3b4861, 0x1e2533);
    this.gridHelper.position.y = 0.003;
    const mats = Array.isArray(this.gridHelper.material)
      ? this.gridHelper.material
      : [this.gridHelper.material];
    mats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.45;
    });
    this.scene.add(this.gridHelper);
  }

  // Ensures the bottom-most visible mesh vertex of `obj` never goes below floor Y = 0
  private clampObjectAboveFloor(obj: THREE.Object3D): boolean {
    computeMeshBounds(obj, _box);
    if (Number.isFinite(_box.min.y) && _box.min.y < 0) {
      obj.position.y += -_box.min.y;
      obj.updateMatrixWorld(true);
      return true;
    }
    return false;
  }

  // Raycast downward onto low road/track surfaces (or static surfaces only when explicitly stacking on top)
  public snapObjectToSurface(
    id: string,
    stackOnStatic = false,
  ): [number, number, number] | null {
    const obj = this.objectMap.get(id);
    if (!obj) return null;

    obj.updateMatrixWorld(true);
    computeMeshBounds(obj, _box);
    const centerX = (_box.min.x + _box.max.x) * 0.5;
    const centerZ = (_box.min.z + _box.max.z) * 0.5;

    let surfaceY = 0;
    const candidateSurfaces: THREE.Object3D[] = [];
    this.objectMap.forEach((other, otherId) => {
      if (otherId === id || !other.visible) return;
      const otherRec = this.recordMap.get(otherId);
      if (!otherRec || otherRec.kind === 'light') return;
      if (otherRec.role === 'track' || (stackOnStatic && otherRec.role === 'static')) {
        candidateSurfaces.push(other);
      }
    });

    if (candidateSurfaces.length > 0) {
      _downRay.set(new THREE.Vector3(centerX, 240, centerZ), _downDir);
      const hits = _downRay.intersectObjects(candidateSurfaces, true);
      if (hits.length > 0) {
        const hitY = Math.max(0, hits[0].point.y);
        if (stackOnStatic || hitY <= 1.6) {
          surfaceY = hitY;
        }
      }
    }

    computeMeshBounds(obj, _box);
    if (Number.isFinite(_box.min.y)) {
      obj.position.y += surfaceY - _box.min.y;
      obj.updateMatrixWorld(true);
    } else {
      obj.position.y = surfaceY;
    }

    if (this.selectionBoxHelper) this.selectionBoxHelper.update();
    this.emitProjectedLabels();
    this.requestRender();
    return [round3(obj.position.x), round3(obj.position.y), round3(obj.position.z)];
  }

  public snapObjectToGround(id: string): [number, number, number] | null {
    return this.snapObjectToSurface(id, false);
  }

  public rotateObjectByDeg(
    id: string,
    deltaYawDeg: number,
  ): { position: [number, number, number]; rotation: [number, number, number] } | null {
    const obj = this.objectMap.get(id);
    if (!obj) return null;
    const nextYawDeg = Math.round(
      ((THREE.MathUtils.radToDeg(obj.rotation.y) + deltaYawDeg) % 360 + 360) % 360,
    );
    obj.rotation.y = THREE.MathUtils.degToRad(nextYawDeg);
    if (this.floorLock) {
      this.snapObjectToSurface(id, false);
    }
    if (this.selectionBoxHelper) this.selectionBoxHelper.update();
    this.emitProjectedLabels();
    this.requestRender();
    return {
      position: [round3(obj.position.x), round3(obj.position.y), round3(obj.position.z)],
      rotation: [
        round3(THREE.MathUtils.radToDeg(obj.rotation.x)),
        round3(THREE.MathUtils.radToDeg(obj.rotation.y)),
        round3(THREE.MathUtils.radToDeg(obj.rotation.z)),
      ],
    };
  }

  public setObjectFacingDeg(
    id: string,
    yawDeg: number,
  ): { position: [number, number, number]; rotation: [number, number, number] } | null {
    const obj = this.objectMap.get(id);
    if (!obj) return null;
    obj.rotation.y = THREE.MathUtils.degToRad(yawDeg);
    if (this.floorLock) {
      this.snapObjectToSurface(id, false);
    }
    if (this.selectionBoxHelper) this.selectionBoxHelper.update();
    this.emitProjectedLabels();
    this.requestRender();
    return {
      position: [round3(obj.position.x), round3(obj.position.y), round3(obj.position.z)],
      rotation: [
        round3(THREE.MathUtils.radToDeg(obj.rotation.x)),
        round3(THREE.MathUtils.radToDeg(obj.rotation.y)),
        round3(THREE.MathUtils.radToDeg(obj.rotation.z)),
      ],
    };
  }

  public levelObjectFlat(
    id: string,
  ): { position: [number, number, number]; rotation: [number, number, number] } | null {
    const obj = this.objectMap.get(id);
    if (!obj) return null;
    obj.rotation.x = 0;
    obj.rotation.z = 0;
    this.snapObjectToSurface(id, false);
    if (this.selectionBoxHelper) this.selectionBoxHelper.update();
    this.emitProjectedLabels();
    this.requestRender();
    return {
      position: [round3(obj.position.x), round3(obj.position.y), round3(obj.position.z)],
      rotation: [0, round3(THREE.MathUtils.radToDeg(obj.rotation.y)), 0],
    };
  }

  public captureScreenshot(): { mimeType: string; data: string; previewUrl: string } {
    this.renderer.render(this.scene, this.camera);
    const previewUrl = this.renderer.domElement.toDataURL('image/png');
    const data = previewUrl.replace(/^data:image\/\w+;base64,/, '');
    return { mimeType: 'image/png', data, previewUrl };
  }

  private emitCameraMetrics(): void {
    if (this.callbacks.onZoomUpdated) {
      const dist = Math.max(this.camera.position.distanceTo(this.orbitControls.target), 0.15);
      // Hero distance (~18.2m) = 100%
      const pct = Math.round(THREE.MathUtils.clamp((18.2 / dist) * 100, 15, 2500));
      this.callbacks.onZoomUpdated(pct);
    }
    if (this.callbacks.onCameraOrientation) {
      const q = this.camera.quaternion;
      this.callbacks.onCameraOrientation([q.x, q.y, q.z, q.w]);
    }
  }

  public zoomBy(factor: number, moveTargetInside = false): void {
    _vec3A.copy(this.camera.position).sub(this.orbitControls.target);
    const dist = _vec3A.length();

    // When already very close and zooming in, advance both camera & target forward so user can glide INSIDE cars/buildings
    if ((factor < 1 && dist < 1.1) || moveTargetInside) {
      const forward = _vec3B
        .copy(this.orbitControls.target)
        .sub(this.camera.position)
        .normalize();
      const step = Math.max(0.35, dist * 0.55);
      _camGoalPos.copy(this.camera.position).addScaledVector(forward, step);
      _camGoalTarget.copy(this.orbitControls.target).addScaledVector(forward, step);
      if (_camGoalPos.y < 0.08) _camGoalPos.y = 0.08;
      if (_camGoalTarget.y < 0.08) _camGoalTarget.y = 0.08;
      this.cameraTransitioning = true;
      this.startLoop();
      return;
    }

    const nextDist = THREE.MathUtils.clamp(
      dist * factor,
      this.orbitControls.minDistance,
      this.orbitControls.maxDistance,
    );
    _vec3A.normalize().multiplyScalar(nextDist);
    _camGoalTarget.copy(this.orbitControls.target);
    _camGoalPos.copy(this.orbitControls.target).add(_vec3A);
    this.cameraTransitioning = true;
    this.startLoop();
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
        _camGoalTarget.y + dist * 0.42,
        _camGoalTarget.z + dist * 0.7,
      );
    }
    this.cameraTransitioning = true;
    this.startLoop();
  }

  public clearAllObjects(): void {
    this.soundEngine.stopAll();
    this.trackingTargetId = null;
    this.trackingMode = 'off';
    this.transformControls.detach();
    this.clearSelectionBox();
    for (const id of Array.from(this.objectMap.keys())) {
      const obj = this.objectMap.get(id);
      if (obj) {
        this.scene.remove(obj);
        disposeObject(obj);
      }
    }
    this.objectMap.clear();
    this.recordMap.clear();
    this.originalMaterials.clear();
    this.compiledScripts.clear();
    this.helperMeshes = [];
    this.selectedId = null;
    this.emitProjectedLabels();
    this.requestRender();
  }

  public getGroundPointFromClientXY(clientX: number, clientY: number): [number, number, number] {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);

    const targets = Array.from(this.objectMap.values()).filter((o) => o.visible);
    if (targets.length > 0) {
      const hits = _raycaster.intersectObjects(targets, true);
      if (hits.length > 0 && hits[0].point.y >= 0) {
        return [
          round3(THREE.MathUtils.clamp(hits[0].point.x, -120, 120)),
          round3(hits[0].point.y),
          round3(THREE.MathUtils.clamp(hits[0].point.z, -120, 120)),
        ];
      }
    }

    const hit = new THREE.Vector3();
    const ok = _raycaster.ray.intersectPlane(_groundPlane, hit);
    if (!ok) return [0, 0, 0];
    return [
      round3(THREE.MathUtils.clamp(hit.x, -120, 120)),
      0,
      round3(THREE.MathUtils.clamp(hit.z, -120, 120)),
    ];
  }

  public async addOrUpdateUploadedAsset(
    record: SceneObjectRecord,
    buffer: ArrayBuffer,
    format: UploadedAssetFormat,
    mimeType = 'image/png',
  ): Promise<[number, number, number]> {
    let rawModel: THREE.Object3D;

    if (format === 'glb' || format === 'gltf') {
      const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
        this.gltfLoader.parse(
          buffer.slice(0),
          '',
          (res) => resolve(res),
          (err) => reject(err instanceof Error ? err : new Error('Invalid GLB/GLTF file')),
        );
      });
      rawModel = gltf.scene;
    } else if (format === 'obj') {
      const text = new TextDecoder().decode(buffer);
      rawModel = this.objLoader.parse(text);
    } else if (format === 'fbx') {
      rawModel = this.fbxLoader.parse(buffer.slice(0), '');
    } else if (format === 'stl') {
      const geo = this.stlLoader.parse(buffer.slice(0));
      geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(record.color || '#cbd5e1'),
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
      tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();

      const img = tex.image as { width?: number; height?: number };
      const aspect = img?.width && img?.height ? img.width / img.height : 1.5;
      const height = 4;
      const width = height * aspect;
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshStandardMaterial({
          map: tex,
          side: THREE.DoubleSide,
          roughness: 0.65,
          metalness: 0.05,
        }),
      );
      plane.position.y = height / 2;
      rawModel = plane;
    }

    // Remove embedded cameras/lights inside imported scenes that could offset bounds
    const toStrip: THREE.Object3D[] = [];
    rawModel.traverse((child) => {
      if ((child as THREE.Camera).isCamera) {
        toStrip.push(child);
      }
    });
    toStrip.forEach((c) => c.parent?.remove(c));

    // Measure actual visible-vertex bounds, normalize tiny/giant scales, and anchor bottom-center strictly at local (0, 0, 0)
    rawModel.updateMatrixWorld(true);
    computeMeshBounds(rawModel, _box);
    _box.getSize(_size);
    const maxDim = Math.max(_size.x, _size.y, _size.z, 0.001);

    if (maxDim < 0.8) {
      rawModel.scale.multiplyScalar(4.4 / maxDim);
    } else if (maxDim > 140) {
      rawModel.scale.multiplyScalar(80 / maxDim);
    }
    rawModel.updateMatrixWorld(true);

    const pivot = new THREE.Group();
    pivot.add(rawModel);

    computeMeshBounds(pivot, _box);
    _box.getCenter(_center);
    rawModel.position.x -= _center.x;
    rawModel.position.z -= _center.z;
    rawModel.position.y -= _box.min.y;
    rawModel.updateMatrixWorld(true);

    // Second precision pass ensures tires/feet/base sit at local Y = 0.000
    computeMeshBounds(pivot, _box);
    if (Number.isFinite(_box.min.y) && Math.abs(_box.min.y) > 0.0005) {
      rawModel.position.y -= _box.min.y;
      rawModel.updateMatrixWorld(true);
    }
    computeMeshBounds(pivot, _box);
    _box.getSize(_size);

    const wrapper = new THREE.Group();
    wrapper.name = record.name;
    wrapper.userData.objectId = record.id;
    wrapper.add(pivot);

    const meshOrigMats = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    wrapper.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = !this.isSoftwareGl && record.castShadow;
        mesh.receiveShadow = true;

        // Preserve vibrant original PBR colors, textures & sRGB maps on GLB/GLTF/OBJ/FBX models
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (!m) continue;
          const std = m as THREE.MeshStandardMaterial;
          if (std.map) {
            std.map.colorSpace = THREE.SRGBColorSpace;
            std.map.needsUpdate = true;
          }
          if (std.emissiveMap) {
            std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
            std.emissiveMap.needsUpdate = true;
          }
          if ('envMapIntensity' in std) {
            std.envMapIntensity = Math.max(std.envMapIntensity ?? 1, 1.35);
          }
          m.needsUpdate = true;
        }

        meshOrigMats.set(mesh, mesh.material);
      }
    });
    this.originalMaterials.set(record.id, meshOrigMats);

    this.mountObject(record, wrapper);
    return [round3(_size.x), round3(_size.y), round3(_size.z)];
  }

  public addOrUpdatePrimitiveObject(record: SceneObjectRecord): [number, number, number] {
    const existing = this.objectMap.get(record.id);
    if (existing) {
      this.applyRecordTransformAndAppearance(existing, record);
      computeMeshBounds(existing, _box);
      _box.getSize(_size);
      return [round3(_size.x), round3(_size.y), round3(_size.z)];
    }

    const group = this.buildPrimitiveGroup(record);
    group.name = record.name;
    group.userData.objectId = record.id;
    this.mountObject(record, group);

    computeMeshBounds(group, _box);
    _box.getSize(_size);
    return [round3(_size.x), round3(_size.y), round3(_size.z)];
  }

  private buildPrimitiveGroup(record: SceneObjectRecord): THREE.Group {
    const realistic = buildRealisticAssetGroup(
      record,
      this.texPack,
      this.isSoftwareGl,
      this.roadTex,
      this.checkerTex,
    );
    if (realistic) {
      computeMeshBounds(realistic, _box);
      if (Number.isFinite(_box.min.y) && Math.abs(_box.min.y) > 0.001) {
        realistic.children.forEach((c) => {
          c.position.y -= _box.min.y;
        });
      }
      return realistic;
    }

    const group = new THREE.Group();
    const pType: PrimitiveType = record.primitiveType ?? 'cube';
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(record.color),
      metalness: record.metalness,
      roughness: record.roughness,
    });

    if (false && pType === 'car') {
      // Complete GT Sport Coupe grounded cleanly with tire bottoms at Y = 0
      const darkTrim = new THREE.MeshStandardMaterial({
        color: 0x111827,
        roughness: 0.7,
        metalness: 0.2,
      });
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.12,
        metalness: 0.85,
      });
      const rimMat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        metalness: 0.88,
        roughness: 0.22,
      });
      const tireMat = new THREE.MeshStandardMaterial({
        color: 0x090b10,
        roughness: 0.9,
        metalness: 0.05,
      });

      const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.56, 4.38), mat);
      chassis.position.set(0, 0.54, 0);
      chassis.castShadow = !this.isSoftwareGl;
      chassis.receiveShadow = true;
      chassis.userData.paintPart = true;
      group.add(chassis);

      const hoodSlope = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.22, 1.55), mat);
      hoodSlope.position.set(0, 0.78, 1.15);
      hoodSlope.rotation.x = 0.09;
      hoodSlope.castShadow = !this.isSoftwareGl;
      hoodSlope.userData.paintPart = true;
      group.add(hoodSlope);

      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.52, 1.95), glassMat);
      cabin.position.set(0, 1.04, -0.15);
      cabin.castShadow = !this.isSoftwareGl;
      group.add(cabin);

      const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 1.45), mat);
      roofCap.position.set(0, 1.31, -0.2);
      roofCap.userData.paintPart = true;
      group.add(roofCap);

      const wingStandL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.22), darkTrim);
      wingStandL.position.set(-0.62, 0.94, -1.96);
      const wingStandR = wingStandL.clone();
      wingStandR.position.x = 0.62;
      const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.07, 0.36), darkTrim);
      spoiler.position.set(0, 1.08, -2.02);
      spoiler.rotation.x = -0.1;
      group.add(wingStandL, wingStandR, spoiler);

      const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.09, 0.45), darkTrim);
      splitter.position.set(0, 0.24, 2.08);
      group.add(splitter);

      const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
      for (const sx of [-0.68, 0.68]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.08), headlightMat);
        hl.position.set(sx, 0.58, 2.18);
        group.add(hl);
      }
      const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.1, 0.06), tailMat);
      tailBar.position.set(0, 0.66, -2.18);
      group.add(tailBar);

      const wheelRadius = 0.35;
      const wheelGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.28, 24);
      wheelGeo.rotateZ(Math.PI / 2);
      const rimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.29, 14);
      rimGeo.rotateZ(Math.PI / 2);
      const wheelCoords: [number, number][] = [
        [-0.92, 1.38],
        [0.92, 1.38],
        [-0.92, -1.36],
        [0.92, -1.36],
      ];
      for (const [wx, wz] of wheelCoords) {
        const tire = new THREE.Mesh(wheelGeo, tireMat);
        tire.position.set(wx, wheelRadius, wz);
        tire.castShadow = !this.isSoftwareGl;
        const rim = new THREE.Mesh(rimGeo, rimMat);
        rim.position.copy(tire.position);
        group.add(tire, rim);
      }
    } else if (pType === 'robot') {
      const darkJoint = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.7,
        roughness: 0.35,
      });
      const visorMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      for (const sx of [-0.32, 0.32]) {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.56), darkJoint);
        foot.position.set(sx, 0.09, 0.05);
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.78, 0.28), mat);
        leg.position.set(sx, 0.57, 0);
        leg.userData.paintPart = true;
        group.add(foot, leg);
      }
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.92, 0.56), mat);
      torso.position.set(0, 1.42, 0);
      torso.castShadow = !this.isSoftwareGl;
      torso.userData.paintPart = true;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.48, 0.52), mat);
      head.position.set(0, 2.16, 0);
      head.userData.paintPart = true;
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.08), visorMat);
      visor.position.set(0, 2.18, 0.25);
      for (const sx of [-0.66, 0.66]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.85, 0.24), darkJoint);
        arm.position.set(sx, 1.4, 0);
        group.add(arm);
      }
      group.add(torso, head, visor);
    } else if (pType === 'drone') {
      const frameMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.65,
        roughness: 0.3,
      });
      const rotorMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.72,
      });
      for (const sx of [-0.38, 0.38]) {
        const skid = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.1), frameMat);
        skid.position.set(sx, 0.03, 0);
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.06), frameMat);
        strut.position.set(sx, 0.16, 0);
        group.add(skid, strut);
      }
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.24, 0.95), mat);
      body.position.set(0, 0.36, 0);
      body.userData.paintPart = true;
      group.add(body);
      for (const [ax, az] of [
        [-0.75, 0.75],
        [0.75, 0.75],
        [-0.75, -0.75],
        [0.75, -0.75],
      ]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.95), frameMat);
        arm.position.set(ax * 0.5, 0.38, az * 0.5);
        arm.lookAt(ax, 0.38, az);
        const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.02, 20), rotorMat);
        rotor.position.set(ax, 0.45, az);
        group.add(arm, rotor);
      }
    } else if (pType === 'cube') {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 1.6), mat);
      mesh.position.y = 0.8;
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = true;
      mesh.userData.paintPart = true;
      group.add(mesh);
    } else if (pType === 'sphere') {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.9, 32, 24), mat);
      mesh.position.y = 0.9;
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = true;
      mesh.userData.paintPart = true;
      group.add(mesh);
    } else if (pType === 'cylinder') {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.8, 28), mat);
      mesh.position.y = 0.9;
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = true;
      mesh.userData.paintPart = true;
      group.add(mesh);
    } else if (pType === 'cone') {
      const rubberBase = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.06, 0.55),
        new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9 }),
      );
      rubberBase.position.y = 0.03;
      rubberBase.castShadow = !this.isSoftwareGl;
      group.add(rubberBase);

      const coneMesh = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.72, 20), mat);
      coneMesh.position.y = 0.42;
      coneMesh.castShadow = !this.isSoftwareGl;
      coneMesh.userData.paintPart = true;
      group.add(coneMesh);

      const stripe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.15, 0.16, 20),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }),
      );
      stripe.position.y = 0.46;
      group.add(stripe);
    } else if (pType === 'ramp') {
      const shape = new THREE.Shape();
      shape.moveTo(-2.7, 0);
      shape.lineTo(2.7, 0);
      shape.lineTo(2.7, 1.35);
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 3.8,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.04,
        bevelSegments: 2,
      });
      geo.center();
      geo.rotateY(-Math.PI / 2);
      const rampMesh = new THREE.Mesh(geo, mat);
      _box.setFromObject(rampMesh);
      rampMesh.position.y -= _box.min.y;
      rampMesh.castShadow = !this.isSoftwareGl;
      rampMesh.receiveShadow = true;
      rampMesh.userData.paintPart = true;
      group.add(rampMesh);
    } else if (pType === 'road') {
      const roadMat = new THREE.MeshStandardMaterial({
        map: this.roadTex,
        roughness: 0.85,
        metalness: 0.08,
      });
      const slab = new THREE.Mesh(new THREE.BoxGeometry(8, 0.08, 22), roadMat);
      slab.position.y = 0.04;
      slab.receiveShadow = true;
      group.add(slab);

      const curbMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 });
      for (const sx of [-4.15, 4.15]) {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 22), curbMat);
        curb.position.set(sx, 0.07, 0);
        curb.receiveShadow = true;
        group.add(curb);
      }
    } else if (pType === 'road_curve') {
      const roadMat = new THREE.MeshStandardMaterial({
        color: 0x1d222c,
        roughness: 0.85,
        metalness: 0.08,
      });
      const arcShape = new THREE.Shape();
      arcShape.absarc(0, 0, 14, 0, Math.PI / 2, false);
      arcShape.absarc(0, 0, 6, Math.PI / 2, 0, true);
      const arcGeo = new THREE.ExtrudeGeometry(arcShape, {
        depth: 0.08,
        bevelEnabled: false,
        curveSegments: 24,
      });
      arcGeo.rotateX(-Math.PI / 2);
      const turnMesh = new THREE.Mesh(arcGeo, roadMat);
      turnMesh.position.set(-10, 0, 10);
      turnMesh.receiveShadow = true;
      group.add(turnMesh);
    } else if (pType === 'gate') {
      const pillarMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.75,
        roughness: 0.28,
      });
      for (const sx of [-3.6, 3.6]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.6, 0.45), pillarMat);
        pillar.position.set(sx, 1.8, 0);
        pillar.castShadow = !this.isSoftwareGl;
        pillar.receiveShadow = true;
        group.add(pillar);
      }
      const header = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.65, 0.5), mat);
      header.position.set(0, 3.45, 0);
      header.castShadow = !this.isSoftwareGl;
      header.userData.paintPart = true;
      group.add(header);

      const banner = new THREE.Mesh(
        new THREE.BoxGeometry(6.8, 0.48, 0.54),
        new THREE.MeshStandardMaterial({ map: this.checkerTex, roughness: 0.45 }),
      );
      banner.position.set(0, 3.45, 0);
      group.add(banner);
    } else if (pType === 'tree') {
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.3, 1.6, 10),
        new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 }),
      );
      trunk.position.y = 0.8;
      trunk.castShadow = !this.isSoftwareGl;
      group.add(trunk);

      for (let tier = 0; tier < 3; tier += 1) {
        const foliage = new THREE.Mesh(
          new THREE.ConeGeometry(1.4 - tier * 0.32, 1.8, 10),
          mat,
        );
        foliage.position.y = 2.0 + tier * 1.05;
        foliage.castShadow = !this.isSoftwareGl;
        foliage.userData.paintPart = true;
        group.add(foliage);
      }
    } else if (pType === 'building') {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(6, 12, 6), mat);
      tower.position.y = 6;
      tower.castShadow = !this.isSoftwareGl;
      tower.receiveShadow = true;
      tower.userData.paintPart = true;
      group.add(tower);

      const winMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.35,
        roughness: 0.15,
      });
      for (let floor = 1.6; floor <= 10.6; floor += 2.2) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(6.08, 0.75, 6.08), winMat);
        band.position.y = floor;
        group.add(band);
      }
    } else if (pType === 'street_lamp') {
      const poleMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.8,
        roughness: 0.3,
      });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.25, 12), poleMat);
      base.position.y = 0.125;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 4.8, 12), poleMat);
      pole.position.y = 2.52;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.09, 0.1), poleMat);
      arm.position.set(0.55, 4.9, 0);
      const lampBulb = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.08, 0.26),
        new THREE.MeshBasicMaterial({ color: 0xfef3c7 }),
      );
      lampBulb.position.set(1.0, 4.84, 0);
      const spot = new THREE.PointLight(0xfde68a, 14, 18, 1.6);
      spot.position.set(1.0, 4.6, 0);
      group.add(base, pole, arm, lampBulb, spot);
    } else if (pType === 'point_light') {
      const pt = new THREE.PointLight(new THREE.Color(record.color), 16, 28, 1.5);
      pt.position.set(0, 2.5, 0);
      group.add(pt);

      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 16, 12),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(record.color) }),
      );
      bulb.position.set(0, 2.5, 0);
      bulb.userData.isEditorHelper = true;
      this.helperMeshes.push(bulb);
      group.add(bulb);
    }

    // Guarantee exact grounded local min.y === 0
    computeMeshBounds(group, _box);
    if (Number.isFinite(_box.min.y) && Math.abs(_box.min.y) > 0.001) {
      group.children.forEach((c) => {
        c.position.y -= _box.min.y;
      });
    }
    return group;
  }

  private compileScriptForRecord(record: SceneObjectRecord): void {
    this.compiledScripts.delete(record.id);
    if (
      record.script?.enabled &&
      record.script.preset === 'custom_code' &&
      record.script.scriptCode?.trim()
    ) {
      try {
        const fn = new Function(
          'obj',
          'dt',
          't',
          'speed',
          'radius',
          'startPos',
          'targetPos',
          'Math',
          record.script.scriptCode,
        ) as CompiledScriptFn;
        this.compiledScripts.set(record.id, fn);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Script syntax error';
        this.callbacks.onScriptError?.(record.id, msg);
      }
    }
  }

  private mountObject(record: SceneObjectRecord, obj: THREE.Object3D): void {
    const existing = this.objectMap.get(record.id);
    if (existing) {
      if (this.transformControls.object === existing) {
        this.transformControls.detach();
      }
      this.scene.remove(existing);
      disposeObject(existing);
    }

    this.objectMap.set(record.id, obj);
    this.recordMap.set(record.id, record);
    this.compileScriptForRecord(record);
    this.scene.add(obj);
    this.applyRecordTransformAndAppearance(obj, record);

    if (this.selectedId === record.id) {
      this.selectObject(record.id);
    }
    this.emitProjectedLabels();
    this.requestRender();
  }

  public syncObjectRecord(record: SceneObjectRecord): void {
    this.recordMap.set(record.id, record);
    this.compileScriptForRecord(record);
    const obj = this.objectMap.get(record.id);
    if (!obj) return;
    this.applyRecordTransformAndAppearance(obj, record);
    if (this.selectedId === record.id && this.selectionBoxHelper) {
      this.selectionBoxHelper.update();
    }
    this.emitProjectedLabels();
    this.requestRender();
  }

  private applyRecordTransformAndAppearance(
    obj: THREE.Object3D,
    record: SceneObjectRecord,
  ): void {
    obj.name = record.name;
    obj.visible = record.visible;
    obj.position.set(...record.position);
    obj.rotation.set(
      THREE.MathUtils.degToRad(record.rotation[0]),
      THREE.MathUtils.degToRad(record.rotation[1]),
      THREE.MathUtils.degToRad(record.rotation[2]),
    );
    obj.scale.set(...record.scale);

    // Prevent scaling/rotating/manual Y from pushing any object below the solid floor Y=0
    if (this.floorLock && record.kind !== 'light') {
      this.clampObjectAboveFloor(obj);
    }

    if (record.kind === 'glb') {
      const origMap = this.originalMaterials.get(record.id);
      obj.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          mesh.castShadow = !this.isSoftwareGl && record.castShadow;
          if (record.useOriginalMaterial && origMap?.has(mesh)) {
            mesh.material = origMap.get(mesh)!;
          } else if (!record.useOriginalMaterial) {
            mesh.material = new THREE.MeshStandardMaterial({
              color: new THREE.Color(record.color),
              metalness: record.metalness,
              roughness: record.roughness,
            });
          }
        }
      });
    } else if (record.kind === 'light') {
      obj.traverse((child) => {
        if ((child as THREE.PointLight).isPointLight) {
          (child as THREE.PointLight).color.set(record.color);
        }
        if ((child as THREE.Mesh).isMesh && child.userData.isEditorHelper) {
          ((child as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(record.color);
        }
      });
    } else if (record.primitiveType !== 'road' && record.primitiveType !== 'road_curve') {
      obj.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          mesh.castShadow = !this.isSoftwareGl && record.castShadow;
          if (mesh.userData.paintPart) {
            const m = mesh.material;
            if (m instanceof THREE.MeshStandardMaterial && !m.map) {
              m.color.set(record.color);
              m.metalness = record.metalness;
              m.roughness = record.roughness;
            }
          }
        }
      });
    }
  }

  public removeObject(id: string): void {
    const obj = this.objectMap.get(id);
    if (!obj) return;

    this.soundEngine.stopVoice(id);
    this.compiledScripts.delete(id);
    if (this.trackingTargetId === id) {
      this.trackingTargetId = null;
      this.trackingMode = 'off';
    }
    if (this.transformControls.object === obj) {
      this.transformControls.detach();
    }
    if (this.selectedId === id) {
      this.selectedId = null;
      this.clearSelectionBox();
    }
    this.scene.remove(obj);
    disposeObject(obj);
    this.objectMap.delete(id);
    this.recordMap.delete(id);
    this.originalMaterials.delete(id);
    this.emitProjectedLabels();
    this.requestRender();
  }

  public selectObject(id: string | null): void {
    this.selectedId = id;
    this.clearSelectionBox();

    if (!id || this.editorMode === 'play') {
      this.transformControls.detach();
      this.requestRender();
      return;
    }

    const obj = this.objectMap.get(id);
    if (!obj) {
      this.transformControls.detach();
      this.requestRender();
      return;
    }

    if (this.currentTool !== 'hand') {
      this.transformControls.attach(obj);
    } else {
      this.transformControls.detach();
    }

    this.selectionBoxHelper = new THREE.BoxHelper(obj, 0xf59e0b);
    this.scene.add(this.selectionBoxHelper);
    this.requestRender();
  }

  private clearSelectionBox(): void {
    if (this.selectionBoxHelper) {
      this.scene.remove(this.selectionBoxHelper);
      this.selectionBoxHelper.dispose();
      this.selectionBoxHelper = null;
    }
  }

  public setTransformTool(tool: TransformTool): void {
    this.currentTool = tool;
    if (tool === 'hand' || this.editorMode === 'play') {
      this.transformControls.detach();
    } else {
      const modeMap: Record<'move' | 'rotate' | 'scale', 'translate' | 'rotate' | 'scale'> = {
        move: 'translate',
        rotate: 'rotate',
        scale: 'scale',
      };
      this.transformControls.setMode(modeMap[tool]);
      if (this.selectedId) {
        const obj = this.objectMap.get(this.selectedId);
        if (obj) this.transformControls.attach(obj);
      }
    }
    this.requestRender();
  }

  public setEnvironment(env: EnvironmentSettings): void {
    this.gridHelper.visible = env.showGrid && this.editorMode === 'edit';
    this.snapToGrid = env.snapToGrid;
    this.gridSize = env.gridSize;
    this.floorLock = env.floorLock !== false;
    this.transformControls.setTranslationSnap(this.snapToGrid ? this.gridSize : null);
    this.transformControls.setRotationSnap(
      this.snapToGrid ? THREE.MathUtils.degToRad(15) : null,
    );

    this.keyLight.intensity = env.sunIntensity;
    this.applySkyPreset(env.skyPreset);
    this.requestRender();
  }

  private applySkyPreset(preset: SkyPreset): void {
    if (preset === 'studio') {
      this.scene.background = new THREE.Color(0x0d1017);
      this.scene.fog = new THREE.FogExp2(0x0d1017, 0.004);
      this.keyLight.color.setHex(0xfff5e8);
      this.fillLight.color.setHex(0x93c5fd);
      this.fillLight.intensity = 0.85;
      this.hemiLight.color.setHex(0xdbeafe);
      this.hemiLight.groundColor.setHex(0x1e293b);
      this.hemiLight.intensity = 0.8;
      this.groundMat.color.setHex(0xffffff);
    } else if (preset === 'daylight') {
      this.scene.background = new THREE.Color(0x6e9bc5);
      this.scene.fog = new THREE.FogExp2(0x88b0d3, 0.003);
      this.keyLight.color.setHex(0xfffbeb);
      this.fillLight.color.setHex(0xbae6fd);
      this.fillLight.intensity = 0.9;
      this.hemiLight.color.setHex(0xe0f2fe);
      this.hemiLight.groundColor.setHex(0x3f4e3a);
      this.hemiLight.intensity = 1.0;
      this.groundMat.color.setHex(0xb8c4d0);
    } else if (preset === 'sunset') {
      this.scene.background = new THREE.Color(0x241620);
      this.scene.fog = new THREE.FogExp2(0x2d1b24, 0.0045);
      this.keyLight.color.setHex(0xff9e5e);
      this.fillLight.color.setHex(0x818cf8);
      this.fillLight.intensity = 0.85;
      this.hemiLight.color.setHex(0xfdba74);
      this.hemiLight.groundColor.setHex(0x1f1624);
      this.hemiLight.intensity = 0.72;
      this.groundMat.color.setHex(0xc4b0bd);
    } else {
      this.scene.background = new THREE.Color(0x05070c);
      this.scene.fog = new THREE.FogExp2(0x05070c, 0.006);
      this.keyLight.color.setHex(0x93c5fd);
      this.fillLight.color.setHex(0x38bdf8);
      this.fillLight.intensity = 0.5;
      this.hemiLight.color.setHex(0x1e293b);
      this.hemiLight.groundColor.setHex(0x090d16);
      this.hemiLight.intensity = 0.45;
      this.groundMat.color.setHex(0x7c8aa3);
    }
  }

  public setCameraPreset(preset: CameraPreset): void {
    const cfg = CAMERA_PRESETS[preset];
    _camGoalPos.set(...cfg.pos);
    _camGoalTarget.set(...cfg.target);
    this.cameraTransitioning = true;
    this.startLoop();
  }

  public focusObject(id: string): void {
    const obj = this.objectMap.get(id);
    if (!obj) return;
    computeMeshBounds(obj, _box);
    _box.getCenter(_center);
    _box.getSize(_size);
    const radius = Math.max(_size.length() * 0.75, 2.2);
    _camGoalTarget.copy(_center);
    _camGoalPos.set(_center.x + radius * 1.1, _center.y + radius * 0.6, _center.z + radius * 1.2);
    this.cameraTransitioning = true;
    this.startLoop();
  }

  public setCameraTracking(targetId: string | null, mode: CameraTrackMode): void {
    this.trackingTargetId = targetId;
    this.trackingMode = targetId ? mode : 'off';
    if (this.trackingTargetId && this.trackingMode !== 'off') {
      this.orbitControls.enabled = this.trackingMode === 'orbit' || this.editorMode === 'edit';
      this.startLoop();
    } else if (this.editorMode === 'edit') {
      this.orbitControls.enabled = true;
    }
  }

  public getObjectBounds(
    id: string,
  ): { center: [number, number, number]; size: [number, number, number] } | null {
    const obj = this.objectMap.get(id);
    if (!obj) return null;
    computeMeshBounds(obj, _box);
    _box.getCenter(_center);
    _box.getSize(_size);
    return {
      center: [round3(_center.x), round3(_center.y), round3(_center.z)],
      size: [round3(_size.x), round3(_size.y), round3(_size.z)],
    };
  }

  private hasActiveScripts(): boolean {
    for (const rec of this.recordMap.values()) {
      if (rec.script?.enabled && (rec.script.preset !== 'none' || rec.script.soundProfile !== 'none')) {
        return true;
      }
    }
    return false;
  }

  public setMode(mode: EditorMode, drivableTargetId?: string | null): void {
    if (this.editorMode === mode) {
      if (mode === 'play') {
        this.driveVehicleId = this.resolveDrivableId(drivableTargetId);
      }
      return;
    }
    this.editorMode = mode;

    if (mode === 'play') {
      this.soundEngine.unlock();
      this.playElapsed = 0;
      this.driveSavedTransforms.clear();
      this.scriptStartTransforms.clear();
      this.lastFramePositions.clear();

      this.objectMap.forEach((obj, id) => {
        this.driveSavedTransforms.set(id, {
          pos: obj.position.clone(),
          rot: obj.rotation.clone(),
          scale: obj.scale.clone(),
        });
        this.scriptStartTransforms.set(id, {
          pos: obj.position.clone(),
          rot: obj.rotation.clone(),
        });
        this.lastFramePositions.set(id, obj.position.clone());
      });
      this.savedEditCameraPos.copy(this.camera.position);
      this.savedEditCameraTarget.copy(this.orbitControls.target);

      this.transformControls.detach();
      this.clearSelectionBox();
      this.helperMeshes.forEach((h) => {
        h.visible = false;
      });

      this.driveVehicleId = this.resolveDrivableId(drivableTargetId);
      this.driveVelocity = 0;
      this.callbacks.onSpeedUpdated?.(0);

      const hasScripts = this.hasActiveScripts();
      this.orbitControls.enabled =
        !this.driveVehicleId || this.trackingMode === 'orbit';
      this.emitProjectedLabels();

      if (this.driveVehicleId || hasScripts || (this.trackingTargetId && this.trackingMode !== 'off')) {
        this.startLoop();
      } else {
        this.requestRender();
      }
    } else {
      this.soundEngine.stopAll();
      this.driveSavedTransforms.forEach((saved, id) => {
        const obj = this.objectMap.get(id);
        if (obj) {
          obj.position.copy(saved.pos);
          obj.rotation.copy(saved.rot);
          obj.scale.copy(saved.scale);
        }
      });
      this.driveSavedTransforms.clear();
      this.scriptStartTransforms.clear();
      this.driveVehicleId = null;
      this.driveVelocity = 0;
      this.callbacks.onSpeedUpdated?.(0);

      this.camera.position.copy(this.savedEditCameraPos);
      this.orbitControls.target.copy(this.savedEditCameraTarget);
      this.orbitControls.enabled = true;
      this.helperMeshes.forEach((h) => {
        h.visible = true;
      });

      if (this.selectedId) {
        this.selectObject(this.selectedId);
      }
      this.emitProjectedLabels();
      this.requestRender();
    }
  }

  private resolveDrivableId(preferredId?: string | null): string | null {
    if (preferredId) {
      const rec = this.recordMap.get(preferredId);
      if (rec && rec.role === 'drivable' && this.objectMap.has(preferredId)) {
        return preferredId;
      }
    }
    for (const [id, rec] of this.recordMap.entries()) {
      if (rec.role === 'drivable' && this.objectMap.has(id)) {
        return id;
      }
    }
    return null;
  }

  public setTouchDriveInput(input: Partial<DriveTouchInput>): void {
    this.touchDrive = { ...this.touchDrive, ...input };
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.editorMode === 'play') return;
    if (this.transformControls.dragging) return;
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 6) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    _ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);

    const targets = Array.from(this.objectMap.values()).filter((o) => o.visible);
    const hits = _raycaster.intersectObjects(targets, true);
    if (hits.length === 0) {
      this.selectObject(null);
      this.callbacks.onSelectObject?.(null);
      return;
    }

    let curr: THREE.Object3D | null = hits[0].object;
    while (curr && !curr.userData.objectId) {
      curr = curr.parent;
    }
    const hitId = (curr?.userData.objectId as string | undefined) ?? null;
    this.selectObject(hitId);
    this.callbacks.onSelectObject?.(hitId);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.keysPressed.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysPressed.delete(e.code);
  };

  private handleResize(): void {
    if (this.disposed) return;
    if (this.container.clientWidth === 0 || this.container.clientHeight === 0) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.emitProjectedLabels();
    this.requestRender();
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.callbacks.onContextLost?.(true);
  };

  private handleContextRestored = (): void => {
    this.callbacks.onContextLost?.(false);
    this.requestRender();
  };

  private emitProjectedLabels(): void {
    if (!this.callbacks.onLabelsUpdated) return;
    if (this.editorMode === 'play') {
      this.callbacks.onLabelsUpdated([]);
      return;
    }
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;

    const projections: ScreenLabelProjection[] = [];
    this.recordMap.forEach((rec, id) => {
      if (rec.kind !== 'glb' || rec.fileNumber === undefined || !rec.visible) return;
      const obj = this.objectMap.get(id);
      if (!obj) return;
      computeMeshBounds(obj, _box);
      _vec3A.set(
        (_box.min.x + _box.max.x) * 0.5,
        _box.max.y + 0.5,
        (_box.min.z + _box.max.z) * 0.5,
      );
      _vec3A.project(this.camera);
      const visible = _vec3A.z > -1 && _vec3A.z < 1;
      projections.push({
        id,
        fileNumber: rec.fileNumber,
        name: rec.name,
        x: ((_vec3A.x + 1) * 0.5) * width,
        y: ((-_vec3A.y + 1) * 0.5) * height,
        visible,
      });
    });
    this.callbacks.onLabelsUpdated(projections);
  }

  private updateScripts(delta: number): void {
    this.playElapsed += delta;

    this.recordMap.forEach((rec, id) => {
      if (!rec.script?.enabled || !rec.visible) return;
      // Don't fight manual driving on the active drivable vehicle unless preset !== 'none'
      const obj = this.objectMap.get(id);
      if (!obj) return;

      const start = this.scriptStartTransforms.get(id) ?? {
        pos: obj.position.clone(),
        rot: obj.rotation.clone(),
      };
      const speed = rec.script.speed || 6;
      const radius = rec.script.radius || 8;
      const preset = rec.script.preset;

      if (preset === 'circle_orbit') {
        const ang = (this.playElapsed * speed) / Math.max(radius, 1);
        const cx = start.pos.x + Math.cos(ang) * radius - radius;
        const cz = start.pos.z + Math.sin(ang) * radius;
        obj.position.set(cx, Math.max(0, start.pos.y), cz);
        obj.rotation.y = -ang;
      } else if (preset === 'patrol_loop') {
        const halfLen = Math.max(radius, 2);
        const phase = this.playElapsed * (speed / halfLen);
        const offset = Math.sin(phase) * halfLen;
        const dir = Math.cos(phase) >= 0 ? 0 : Math.PI;
        obj.position.z = start.pos.z + offset;
        obj.rotation.y = start.rot.y + dir;
      } else if (preset === 'hover_bob') {
        obj.position.y = Math.max(0.25, start.pos.y + 0.8 + Math.sin(this.playElapsed * speed * 0.5) * 0.45);
        obj.rotation.y = start.rot.y + this.playElapsed * 0.4;
      } else if (preset === 'turntable') {
        obj.rotation.y = start.rot.y + this.playElapsed * speed * 0.25;
      } else if (preset === 'follow_target') {
        let targetObj: THREE.Object3D | undefined;
        if (rec.script.followFileNumber !== undefined) {
          for (const [otherId, otherRec] of this.recordMap.entries()) {
            if (otherRec.fileNumber === rec.script.followFileNumber) {
              targetObj = this.objectMap.get(otherId);
              break;
            }
          }
        }
        if (targetObj && targetObj !== obj) {
          _vec3A.copy(targetObj.position).sub(obj.position);
          _vec3A.y = 0;
          const dist = _vec3A.length();
          if (dist > 3.5) {
            _vec3A.normalize();
            obj.position.addScaledVector(_vec3A, Math.min(speed * delta, dist - 3.2));
            obj.rotation.y = Math.atan2(_vec3A.x, _vec3A.z);
          }
        }
      } else if (preset === 'custom_code') {
        const fn = this.compiledScripts.get(id);
        if (fn) {
          let targetPos: { x: number; y: number; z: number } | null = null;
          if (rec.script.followFileNumber !== undefined) {
            for (const [otherId, otherRec] of this.recordMap.entries()) {
              if (otherRec.fileNumber === rec.script.followFileNumber) {
                const tObj = this.objectMap.get(otherId);
                if (tObj) targetPos = { x: tObj.position.x, y: tObj.position.y, z: tObj.position.z };
                break;
              }
            }
          }
          const stateProxy = {
            position: { x: obj.position.x, y: obj.position.y, z: obj.position.z },
            rotationDeg: {
              x: THREE.MathUtils.radToDeg(obj.rotation.x),
              y: THREE.MathUtils.radToDeg(obj.rotation.y),
              z: THREE.MathUtils.radToDeg(obj.rotation.z),
            },
          };
          try {
            fn(
              stateProxy,
              delta,
              this.playElapsed,
              speed,
              radius,
              { x: start.pos.x, y: start.pos.y, z: start.pos.z },
              targetPos,
              Math,
            );
            if (Number.isFinite(stateProxy.position.x)) obj.position.x = stateProxy.position.x;
            if (Number.isFinite(stateProxy.position.y)) obj.position.y = Math.max(0, stateProxy.position.y);
            if (Number.isFinite(stateProxy.position.z)) obj.position.z = stateProxy.position.z;
            if (Number.isFinite(stateProxy.rotationDeg.x)) {
              obj.rotation.x = THREE.MathUtils.degToRad(stateProxy.rotationDeg.x);
            }
            if (Number.isFinite(stateProxy.rotationDeg.y)) {
              obj.rotation.y = THREE.MathUtils.degToRad(stateProxy.rotationDeg.y);
            }
            if (Number.isFinite(stateProxy.rotationDeg.z)) {
              obj.rotation.z = THREE.MathUtils.degToRad(stateProxy.rotationDeg.z);
            }
          } catch (err) {
            rec.script.enabled = false;
            this.callbacks.onScriptError?.(
              id,
              err instanceof Error ? err.message : 'Script runtime error',
            );
          }
        }
      }

      if (this.floorLock) {
        this.clampObjectAboveFloor(obj);
      }

      const prevPos = this.lastFramePositions.get(id) ?? obj.position;
      const movedSpeed = obj.position.distanceTo(prevPos) / Math.max(delta, 0.001);
      this.lastFramePositions.set(id, obj.position.clone());

      if (rec.script.soundProfile && rec.script.soundProfile !== 'none' && id !== this.driveVehicleId) {
        this.soundEngine.updateVoice(id, rec.script.soundProfile, movedSpeed, true);
      }
    });
  }

  private updatePlayPhysics(delta: number): void {
    if (!this.driveVehicleId) return;
    const car = this.objectMap.get(this.driveVehicleId);
    if (!car) return;

    const accel =
      this.keysPressed.has('KeyW') ||
      this.keysPressed.has('ArrowUp') ||
      this.touchDrive.forward;
    const reverse =
      this.keysPressed.has('KeyS') ||
      this.keysPressed.has('ArrowDown') ||
      this.touchDrive.backward;
    const left =
      this.keysPressed.has('KeyA') ||
      this.keysPressed.has('ArrowLeft') ||
      this.touchDrive.left;
    const right =
      this.keysPressed.has('KeyD') ||
      this.keysPressed.has('ArrowRight') ||
      this.touchDrive.right;
    const brake = this.keysPressed.has('Space') || this.touchDrive.brake;
    const boost = this.keysPressed.has('ShiftLeft') || this.touchDrive.boost;

    const maxSpeed = boost ? 44 : 30;
    const accelForce = boost ? 28 : 17;

    if (accel) {
      this.driveVelocity = Math.min(this.driveVelocity + accelForce * delta, maxSpeed);
    } else if (reverse) {
      this.driveVelocity = Math.max(this.driveVelocity - 14 * delta, -11);
    } else {
      this.driveVelocity *= Math.exp(-2.2 * delta);
      if (Math.abs(this.driveVelocity) < 0.05) this.driveVelocity = 0;
    }

    if (brake) {
      this.driveVelocity *= Math.exp(-8 * delta);
    }

    if (Math.abs(this.driveVelocity) > 0.2) {
      const steerInput =
        this.touchDrive.steerAngle !== 0
          ? -this.touchDrive.steerAngle
          : (left ? 1 : 0) - (right ? 1 : 0);
      const speedFactor = Math.min(Math.abs(this.driveVelocity) / 6, 1);
      const sign = this.driveVelocity >= 0 ? 1 : -1;
      car.rotation.y += steerInput * 2.15 * speedFactor * sign * delta;
    }

    _vec3A.set(Math.sin(car.rotation.y), 0, Math.cos(car.rotation.y));
    car.position.addScaledVector(_vec3A, this.driveVelocity * delta);
    if (this.floorLock) {
      this.clampObjectAboveFloor(car);
    }

    const carRec = this.recordMap.get(this.driveVehicleId);
    const activeSound =
      carRec?.script?.soundProfile && carRec.script.soundProfile !== 'none'
        ? carRec.script.soundProfile
        : 'sports_engine';
    this.soundEngine.updateVoice(this.driveVehicleId, activeSound, Math.abs(this.driveVelocity), true);

    this.callbacks.onSpeedUpdated?.(Math.round(Math.abs(this.driveVelocity) * 3.6));
  }

  private updateTrackedCamera(delta: number): void {
    const activeTargetId =
      this.trackingTargetId && this.trackingMode !== 'off'
        ? this.trackingTargetId
        : this.driveVehicleId;

    if (!activeTargetId) return;
    const targetObj = this.objectMap.get(activeTargetId);
    if (!targetObj) return;

    const mode: CameraTrackMode =
      this.trackingTargetId && this.trackingMode !== 'off'
        ? this.trackingMode
        : 'chase';

    if (mode === 'orbit') {
      _vec3B.copy(targetObj.position);
      _vec3B.y += 1.0;
      this.orbitControls.target.x = THREE.MathUtils.damp(this.orbitControls.target.x, _vec3B.x, 8, delta);
      this.orbitControls.target.y = THREE.MathUtils.damp(this.orbitControls.target.y, _vec3B.y, 8, delta);
      this.orbitControls.target.z = THREE.MathUtils.damp(this.orbitControls.target.z, _vec3B.z, 8, delta);
      this.orbitControls.update();
      return;
    }

    _vec3A.set(Math.sin(targetObj.rotation.y), 0, Math.cos(targetObj.rotation.y));
    if (mode === 'side') {
      _vec3B.set(targetObj.position.x + 10, targetObj.position.y + 3.2, targetObj.position.z + 2);
    } else if (mode === 'top') {
      _vec3B.set(targetObj.position.x, targetObj.position.y + 18, targetObj.position.z + 2);
    } else {
      // chase cam
      _vec3B.copy(targetObj.position).addScaledVector(_vec3A, -8.2);
      _vec3B.y = targetObj.position.y + 3.2;
    }

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _vec3B.x, 6.5, delta);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _vec3B.y, 6.5, delta);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _vec3B.z, 6.5, delta);

    _vec3B.copy(targetObj.position);
    _vec3B.y += 1.05;
    this.camera.lookAt(_vec3B);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    if (this.disposed) return;
    this.clock.getDelta();
    this.tick();
  }

  private tick = (): void => {
    if (this.disposed) return;
    const delta = Math.min(this.clock.getDelta(), 0.1);
    let keepLooping = false;

    if (this.editorMode === 'play') {
      const hasDrive = Boolean(this.driveVehicleId);
      const hasScripts = this.hasActiveScripts();
      const hasTrack = Boolean(this.trackingTargetId && this.trackingMode !== 'off');

      if (hasDrive) {
        this.updatePlayPhysics(delta);
        keepLooping = true;
      }
      if (hasScripts) {
        this.updateScripts(delta);
        keepLooping = true;
      }
      if (hasDrive || hasTrack) {
        this.updateTrackedCamera(delta);
        keepLooping = true;
      }
    } else if (this.trackingTargetId && this.trackingMode !== 'off') {
      this.updateTrackedCamera(delta);
      keepLooping = true;
    } else if (this.cameraTransitioning) {
      const lambda = 7;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camGoalPos.x, lambda, delta);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camGoalPos.y, lambda, delta);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camGoalPos.z, lambda, delta);
      this.orbitControls.target.x = THREE.MathUtils.damp(
        this.orbitControls.target.x,
        _camGoalTarget.x,
        lambda,
        delta,
      );
      this.orbitControls.target.y = THREE.MathUtils.damp(
        this.orbitControls.target.y,
        _camGoalTarget.y,
        lambda,
        delta,
      );
      this.orbitControls.target.z = THREE.MathUtils.damp(
        this.orbitControls.target.z,
        _camGoalTarget.z,
        lambda,
        delta,
      );

      if (
        this.camera.position.distanceTo(_camGoalPos) < 0.01 &&
        this.orbitControls.target.distanceTo(_camGoalTarget) < 0.01
      ) {
        this.camera.position.copy(_camGoalPos);
        this.orbitControls.target.copy(_camGoalTarget);
        this.cameraTransitioning = false;
      } else {
        keepLooping = true;
      }
      this.orbitControls.update();
      this.emitCameraMetrics();
      this.emitProjectedLabels();
    } else {
      this.orbitControls.update();
    }

    this.renderer.render(this.scene, this.camera);

    if (keepLooping) {
      if (this.isSoftwareGl) {
        this.afterDraw(this.tick);
      } else {
        this.frameId = requestAnimationFrame(this.tick);
      }
    }
  };

  public requestRender(): void {
    if (this.disposed) return;
    if (
      (this.editorMode === 'play' && (this.driveVehicleId || this.hasActiveScripts())) ||
      this.cameraTransitioning ||
      (this.trackingTargetId && this.trackingMode !== 'off')
    ) {
      return;
    }
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      if (this.disposed) return;
      this.renderDirty = false;
      this.orbitControls.update();
      this.renderer.render(this.scene, this.camera);
      const done = () => {
        this.renderBusy = false;
        if (this.renderDirty && !this.disposed) {
          this.requestRender();
        }
      };
      if (this.isSoftwareGl) {
        this.afterDraw(done);
      } else {
        done();
      }
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.soundEngine.dispose();

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('pointerup', this.handlePointerUp);
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);

    this.transformControls.dispose();
    this.orbitControls.dispose();
    this.dracoLoader.dispose();
    this.floorTex.dispose();
    this.roadTex.dispose();
    this.checkerTex.dispose();
    this.texPack.leafTex.dispose();
    this.texPack.palmFrondTex.dispose();
    this.texPack.barkTex.dispose();
    this.texPack.woodTex.dispose();
    this.texPack.fabricTex.dispose();
    this.texPack.marbleTex.dispose();
    this.texPack.stoneTex.dispose();
    disposeObject(this.scene);
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
