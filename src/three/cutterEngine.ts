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
  CropBounds,
  DEFAULT_CROP_BOUNDS,
  ExportModelFormat,
  clipGeometryToCropBox,
  exportSceneGroupToBlob,
  isFullCropBounds,
} from './meshCutter';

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
    if (!child.visible || child.userData?.isCutterHelper) return;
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
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        for (const key of Object.keys(m)) {
          const val = (m as unknown as Record<string, unknown>)[key];
          if (val && typeof val === 'object' && 'isTexture' in val) {
            (val as THREE.Texture).dispose();
          }
        }
        m.dispose();
      }
    }
  });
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
      // Keep bottom from sinking far under the workbench floor unless intentionally nudged,
      // while allowing free upward/sideways dragging to stack and join parts!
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
    const width = Math.max(this.container.clientWidth || 1, 2);
    const height = Math.max(this.container.clientHeight || 1, 2);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.requestRender();
  }

  private requestRender(): void {
    if (this.disposed || this.rafId !== null) return;
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = null;
      if (this.disposed) return;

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

      this.orbitControls.update();
      this.renderer.render(this.scene, this.camera);

      if (this.cameraTransitioning) {
        this.requestRender();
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
      if ((h.object as THREE.Mesh).isMesh && h.object.visible) {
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

  public async addUploadedFile(
    fileName: string,
    buffer: ArrayBuffer,
    format: UploadedAssetFormat,
    mimeType = 'image/png',
  ): Promise<CutterFileSummary> {
    if (this.files.size >= MAX_CUTTER_FILES) {
      throw new Error(`Maximum of ${MAX_CUTTER_FILES} files reached in workshop.`);
    }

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

    // Strip embedded cameras or lights
    const stripList: THREE.Object3D[] = [];
    rawModel.traverse((c) => {
      if ((c as THREE.Camera).isCamera || (c as THREE.Light).isLight) {
        stripList.push(c);
      }
    });
    stripList.forEach((c) => c.parent?.remove(c));

    // Normalize scale & center bottom at root local (0, 0, 0)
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

    const pivot = new THREE.Group();
    pivot.add(rawModel);
    computeTightVertexBounds(pivot, _tmpBox);
    _tmpBox.getCenter(_tmpCenter);
    rawModel.position.x -= _tmpCenter.x;
    rawModel.position.z -= _tmpCenter.z;
    rawModel.position.y -= _tmpBox.min.y;
    rawModel.updateMatrixWorld(true);

    const root = new THREE.Group();
    const id = `cut-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const fileNumber = this.nextFileNumber;
    this.nextFileNumber += 1;
    const cleanName = fileName.replace(/\.[^.]+$/, '');
    root.name = `#${fileNumber} ${cleanName}`;
    root.add(pivot);

    // Measure original local bounding box before positioning in scene
    root.updateMatrixWorld(true);
    const origBox = computeTightVertexBounds(root, new THREE.Box3()).clone();
    origBox.getSize(_tmpSize);

    // Position side-by-side cleanly if other files already exist so user can immediately drag near/onto them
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

    // Index all meshes and cache original uncropped geometries & root-local transforms
    root.updateMatrixWorld(true);
    const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const meshes: MeshEntry[] = [];
    let partIdx = 1;

    root.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        // Clone material(s) so per-part highlight never mutates shared material references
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
    };

    this.scene.add(root);
    this.files.set(id, record);
    this.fileOrder.push(id);

    this.selectFile(id);
    this.focusFile(id);
    this.emitFiles();

    return this.buildSummary(record);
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
    };
  }

  private emitFiles(): void {
    const list = this.fileOrder
      .map((id) => this.files.get(id))
      .filter((r): r is CutterFileRecord => Boolean(r))
      .map((r) => this.buildSummary(r));
    this.callbacks.onFilesChanged?.(list);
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

    // Position the slice preview box directly in world coordinates matching rec.root transform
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
        continue;
      }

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
    if (!rec) return;
    if (rec.hiddenPartIds.has(partId)) return;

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

  public setFileTransform(
    fileId: string,
    patch: {
      position?: [number, number, number];
      rotationDeg?: [number, number, number];
      scale?: [number, number, number];
    },
  ): void {
    const rec = this.files.get(fileId);
    if (!rec) return;
    if (patch.position) {
      rec.root.position.set(patch.position[0], patch.position[1], patch.position[2]);
    }
    if (patch.rotationDeg) {
      rec.root.rotation.set(
        THREE.MathUtils.degToRad(patch.rotationDeg[0]),
        THREE.MathUtils.degToRad(patch.rotationDeg[1]),
        THREE.MathUtils.degToRad(patch.rotationDeg[2]),
      );
    }
    if (patch.scale) {
      rec.root.scale.set(
        Math.max(0.02, patch.scale[0]),
        Math.max(0.02, patch.scale[1]),
        Math.max(0.02, patch.scale[2]),
      );
    }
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

    // Recenter combined bottom-center cleanly at (0, 0, 0) in exported file
    const center = combinedBox.getCenter(new THREE.Vector3());
    const offset = new THREE.Vector3(-center.x, -combinedBox.min.y, -center.z);
    exportGroup.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        (child as THREE.Mesh).geometry.translate(offset.x, offset.y, offset.z);
      }
    });

    const blob = await exportSceneGroupToBlob(exportGroup, format);
    tempGeos.forEach((g) => g.dispose());

    const safeBase = (options?.baseName || (targetIds.length > 1 ? 'joined-model' : 'cut-model'))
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
