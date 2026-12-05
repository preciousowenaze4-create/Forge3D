import React, { useEffect, useRef, useState, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  Bell,
  Bot,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  History,
  Menu,
  PanelLeft,
  Pencil,
  Plus,
  RotateCw,
  Save,
  Check,
  Upload,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AgentMethod,
  AiModelChoice,
  CameraPreset,
  CameraTrackMode,
  ChatImageAttachment,
  ChatMessage,
  ChatThread,
  EditorMode,
  EnvironmentSettings,
  GameHudConfig,
  GeminiSceneAction,
  LeftSidebarTab,
  PersistedWorkspace,
  PrimitiveType,
  ProjectMeta,
  SceneObjectRecord,
  ScreenLabelProjection,
  ScriptPreset,
  SkyPreset,
  SoundProfile,
  TransformTool,
  UploadedAssetFormat,
} from './types/scene';
import {
  bootstrapActiveProject,
  clearProjectObjects,
  createDefaultEnvironment,
  createDefaultGameHud,
  createDefaultThread,
  createEmptyWorkspace,
  deleteAssetBlob,
  deleteProjectById,
  getAssetBlob,
  listProjects,
  loadProjectWorkspace,
  saveAssetBlob,
  saveProjectWorkspace,
} from './storage/sceneStorage';
import { UnitySceneEngine } from './three/unitySceneEngine';
import { TopToolbar } from './components/TopToolbar';
import { HierarchyPanel } from './components/HierarchyPanel';
import { InspectorPanel } from './components/InspectorPanel';
import { AiArchitectPanel } from './components/AiArchitectPanel';
import { AssetsPanel } from './components/AssetsPanel';
import { ProjectsDrawer } from './components/ProjectsDrawer';
import { CodeEditorPanel } from './components/CodeEditorPanel';
import { AxisGizmoWidget } from './components/AxisGizmoWidget';
import { OfflineIndicator } from './components/PWAInstallButton';
import { AuthGateModal, AuthSession } from './components/AuthGateModal';
import { MeshCutterStudio } from './components/MeshCutterStudio';
import { CatalogAssetItem } from './data/assetCatalog';

const UPLOAD_INPUT_ID = 'forge-direct-upload-input';

const ACCEPTED_EXTENSIONS = new Set([
  'glb',
  'gltf',
  'obj',
  'fbx',
  'stl',
  'png',
  'jpg',
  'jpeg',
  'webp',
]);

function detectFileFormat(fileName: string): UploadedAssetFormat | null {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (!ACCEPTED_EXTENSIONS.has(ext)) return null;
  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp') {
    return 'image';
  }
  return ext as UploadedAssetFormat;
}

function useResponsiveLayout() {
  const [dims, setDims] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  useEffect(() => {
    const onResize = () => {
      setDims({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const isLandscape = dims.w > dims.h;
  const isCompactLandscape = isLandscape && dims.h <= 560;
  const isDesktop = dims.w >= 1024 && !isCompactLandscape;

  return { isLandscape, isCompactLandscape, isDesktop };
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const SteeringWheelControl: React.FC<{
  onSteer: (angleNormalized: number) => void;
}> = ({ onSteer }) => {
  const [deg, setDeg] = useState(0);
  const draggingRef = useRef(false);
  const startXRef = useRef(0);
  const startDegRef = useRef(0);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    startXRef.current = e.clientX;
    startDegRef.current = deg;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const dx = e.clientX - startXRef.current;
    const nextDeg = Math.max(-90, Math.min(90, startDegRef.current + dx * 1.4));
    setDeg(nextDeg);
    onSteer(nextDeg / 90);
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
    setDeg(0);
    onSteer(0);
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{ transform: `rotate(${deg}deg)` }}
      className="w-20 h-20 rounded-full border-4 border-amber-400 bg-[#131822]/90 flex items-center justify-center shadow-xl touch-none cursor-grab active:cursor-grabbing pointer-events-auto"
      title="Drag left/right to steer"
    >
      <div className="w-full h-1.5 bg-slate-400/70 rounded" />
      <div className="absolute w-3.5 h-3.5 rounded-full bg-amber-400" />
    </div>
  );
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<UnitySceneEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { isLandscape, isCompactLandscape, isDesktop } = useResponsiveLayout();

  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [projectId, setProjectId] = useState('proj-starter');
  const [projectName, setProjectName] = useState('Forge3D Starter File');
  const [versionNumber, setVersionNumber] = useState(1);

  const [objects, setObjects] = useState<SceneObjectRecord[]>([]);
  const [nextFileNumber, setNextFileNumber] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [environment, setEnvironment] = useState<EnvironmentSettings>(
    createDefaultEnvironment,
  );
  const [gameHud, setGameHud] = useState<GameHudConfig>(createDefaultGameHud);

  const [chatThreads, setChatThreads] = useState<ChatThread[]>(() => [
    createDefaultThread(1),
  ]);
  const [activeChatId, setActiveChatId] = useState<string>('');
  const [agentMethod, setAgentMethod] = useState<AgentMethod>('agent');
  const [modelChoice, setModelChoice] = useState<AiModelChoice>('hydrogen');
  const [showChatHistory, setShowChatHistory] = useState(false);

  const [mode, setMode] = useState<EditorMode>('edit');
  const [tool, setTool] = useState<TransformTool>('move');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<LeftSidebarTab>('agent');
  const [objectsSubTab, setObjectsSubTab] = useState<'tree' | 'inspector'>('tree');
  const [projectsDrawerOpen, setProjectsDrawerOpen] = useState(false);

  const [isSendingAi, setIsSendingAi] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [muted, setMuted] = useState(false);
  const [trackingTargetId, setTrackingTargetId] = useState<string | null>(null);
  const [trackingMode, setTrackingMode] = useState<CameraTrackMode>('off');

  const [labels, setLabels] = useState<ScreenLabelProjection[]>([]);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [cameraQuat, setCameraQuat] = useState<[number, number, number, number]>([
    0, 0, 0, 1,
  ]);
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const authTokenRef = useRef<string | null>(null);
  authTokenRef.current = authSession?.token ?? null;

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me', {
      credentials: 'include',
      cache: 'no-store',
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json()) as {
          ok?: boolean;
          user?: { id: string; email: string; name: string };
        };
        return data.ok && data.user ? { user: data.user } : null;
      })
      .then((session) => {
        if (active && session) {
          setAuthSession(session);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setAuthChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
      });
    } catch {
      // clear local state regardless
    }
    setAuthSession(null);
  }, []);

  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const projectIdRef = useRef(projectId);
  projectIdRef.current = projectId;
  const projectNameRef = useRef(projectName);
  projectNameRef.current = projectName;
  const versionNumberRef = useRef(versionNumber);
  versionNumberRef.current = versionNumber;
  const objectsRef = useRef(objects);
  objectsRef.current = objects;
  const nextFileNumberRef = useRef(nextFileNumber);
  nextFileNumberRef.current = nextFileNumber;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const environmentRef = useRef(environment);
  environmentRef.current = environment;
  const gameHudRef = useRef(gameHud);
  gameHudRef.current = gameHud;
  const chatThreadsRef = useRef(chatThreads);
  chatThreadsRef.current = chatThreads;
  const activeChatIdRef = useRef(activeChatId);
  activeChatIdRef.current = activeChatId;
  const trackingTargetRef = useRef(trackingTargetId);
  trackingTargetRef.current = trackingTargetId;
  const trackingModeRef = useRef(trackingMode);
  trackingModeRef.current = trackingMode;

  const showToast = useCallback((msg: string, ms = 2600) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((curr) => (curr === msg ? null : curr));
    }, ms);
  }, []);

  const buildCurrentWorkspace = useCallback(
    (overrideVersion?: number): PersistedWorkspace => {
      const threads =
        chatThreadsRef.current.length > 0
          ? chatThreadsRef.current
          : [createDefaultThread(1)];
      const activeId = threads.some((t) => t.id === activeChatIdRef.current)
        ? activeChatIdRef.current
        : threads[0].id;
      return {
        version: 3,
        projectId: projectIdRef.current,
        projectName: projectNameRef.current,
        versionNumber: overrideVersion ?? versionNumberRef.current,
        nextFileNumber: nextFileNumberRef.current,
        objects: objectsRef.current,
        environment: environmentRef.current,
        gameHud: gameHudRef.current,
        chatThreads: threads.map((t) => ({
          ...t,
          messages: t.messages.slice(-40),
        })),
        activeChatId: activeId,
        updatedAt: Date.now(),
      };
    },
    [],
  );

  const hydrateWorkspaceIntoEngine = useCallback(
    async (ws: PersistedWorkspace, isCancelled?: () => boolean) => {
      const engine = engineRef.current;
      if (!engine) return;

      engine.clearAllObjects();
      engine.setMode('edit', null);
      setMode('edit');
      setTrackingTargetId(null);
      setTrackingMode('off');

      const env: EnvironmentSettings = {
        ...createDefaultEnvironment(),
        ...(ws.environment ?? {}),
        floorLock: ws.environment?.floorLock ?? true,
      };
      engine.setEnvironment(env);

      const loadedObjects: SceneObjectRecord[] = [];
      for (const rec of ws.objects ?? []) {
        if (isCancelled?.()) return;
        if (rec.kind === 'glb' && rec.assetId) {
          const blob = await getAssetBlob(rec.assetId);
          if (blob && !isCancelled?.()) {
            const format: UploadedAssetFormat =
              rec.fileFormat ?? blob.fileFormat ?? 'glb';
            const dims = await engine.addOrUpdateUploadedAsset(
              rec,
              blob.buffer,
              format,
              blob.mimeType,
            );
            loadedObjects.push({ ...rec, dimensions: dims });
          }
        } else {
          const dims = engine.addOrUpdatePrimitiveObject(rec);
          loadedObjects.push({ ...rec, dimensions: dims });
        }
      }

      if (isCancelled?.()) return;
      const threads =
        Array.isArray(ws.chatThreads) && ws.chatThreads.length > 0
          ? ws.chatThreads
          : [createDefaultThread(1)];
      const resolvedActiveChat = threads.some((t) => t.id === ws.activeChatId)
        ? ws.activeChatId
        : threads[0].id;

      setProjectId(ws.projectId);
      setProjectName(ws.projectName);
      setVersionNumber(ws.versionNumber ?? 1);
      setNextFileNumber(ws.nextFileNumber ?? 1);
      setObjects(loadedObjects);
      setEnvironment(env);
      setGameHud(ws.gameHud ?? createDefaultGameHud());
      setChatThreads(threads);
      setActiveChatId(resolvedActiveChat);

      if (loadedObjects.length > 0) {
        const first = loadedObjects[0];
        setSelectedId(first.id);
        engine.selectObject(first.id);
        engine.focusObject(first.id);
      } else {
        setSelectedId(null);
        engine.setCameraPreset('hero');
      }
    },
    [],
  );

  const isAuthenticated = Boolean(authSession);

  // Initialize Three.js Engine + Bootstrap Active Project once authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new UnitySceneEngine(mount, {
      onSelectObject: (id) => {
        setSelectedId(id);
      },
      onObjectTransformChanged: (id, position, rotation, scale) => {
        setObjects((prev) =>
          prev.map((o) => (o.id === id ? { ...o, position, rotation, scale } : o)),
        );
      },
      onLabelsUpdated: (nextLabels) => {
        setLabels(nextLabels);
      },
      onSpeedUpdated: (kmh) => {
        setSpeedKmh(kmh);
      },
      onZoomUpdated: (pct) => {
        setZoomPercent(pct);
      },
      onCameraOrientation: (quat) => {
        setCameraQuat(quat);
      },
      onScriptError: (_id, msg) => {
        showToast(`Script error: ${msg}`, 3500);
      },
      onContextLost: (lost) => {
        setContextLost(lost);
      },
    });
    engineRef.current = engine;

    let cancelled = false;
    (async () => {
      try {
        const { workspace, projects: projectList } = await bootstrapActiveProject();
        if (cancelled) return;
        setProjects(projectList);
        await hydrateWorkspaceIntoEngine(workspace, () => cancelled);
        if (!cancelled) {
          setHydrated(true);
        }
      } catch (err) {
        console.error('Failed to bootstrap project:', err);
        setHydrated(true);
      }
    })();

    return () => {
      cancelled = true;
      engine.dispose();
      engineRef.current = null;
      setHydrated(false);
    };
  }, [isAuthenticated, hydrateWorkspaceIntoEngine, showToast]);

  // Keyboard shortcuts Q/W/E/R/F in Edit mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (mode !== 'edit') return;
      const k = e.key.toLowerCase();
      if (k === 'q') {
        setTool('hand');
        engineRef.current?.setTransformTool('hand');
      } else if (k === 'w') {
        setTool('move');
        engineRef.current?.setTransformTool('move');
      } else if (k === 'e') {
        setTool('rotate');
        engineRef.current?.setTransformTool('rotate');
      } else if (k === 'r') {
        setTool('scale');
        engineRef.current?.setTransformTool('scale');
      } else if (k === 'f' && selectedIdRef.current) {
        engineRef.current?.focusObject(selectedIdRef.current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode]);

  // Auto-save debounced to active IndexedDB project slot
  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(async () => {
      const ws = buildCurrentWorkspace();
      await saveProjectWorkspace(ws);
      const updatedList = await listProjects();
      setProjects(updatedList);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    hydrated,
    projectId,
    projectName,
    versionNumber,
    objects,
    environment,
    gameHud,
    nextFileNumber,
    chatThreads,
    activeChatId,
    buildCurrentWorkspace,
  ]);

  const handleSaveNow = useCallback(async () => {
    const nextVer = versionNumberRef.current + 1;
    setVersionNumber(nextVer);
    const ws = buildCurrentWorkspace(nextVer);
    await saveProjectWorkspace(ws);
    const updatedList = await listProjects();
    setProjects(updatedList);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1800);
  }, [buildCurrentWorkspace]);

  const handleCreateProject = useCallback(
    async (name: string) => {
      await saveProjectWorkspace(buildCurrentWorkspace());
      const newId = uid('proj');
      const freshWs = createEmptyWorkspace(newId, name);
      await saveProjectWorkspace(freshWs);
      const list = await listProjects();
      setProjects(list);
      await hydrateWorkspaceIntoEngine(freshWs);
      showToast(`Created project "${name}"`);
    },
    [buildCurrentWorkspace, hydrateWorkspaceIntoEngine, showToast],
  );

  const handleSwitchProject = useCallback(
    async (targetId: string) => {
      if (targetId === projectIdRef.current) return;
      await saveProjectWorkspace(buildCurrentWorkspace());
      const loaded = await loadProjectWorkspace(targetId);
      if (!loaded) return;
      await hydrateWorkspaceIntoEngine(loaded);
      const list = await listProjects();
      setProjects(list);
      showToast(`Opened "${loaded.projectName}"`);
    },
    [buildCurrentWorkspace, hydrateWorkspaceIntoEngine, showToast],
  );

  const handleRenameActiveProject = useCallback((nextName: string) => {
    setProjectName(nextName);
  }, []);

  const handleDeleteProject = useCallback(
    async (targetId: string) => {
      if (projects.length <= 1) return;
      await deleteProjectById(targetId);
      const remaining = await listProjects();
      setProjects(remaining);
      if (targetId === projectIdRef.current && remaining.length > 0) {
        const nextWs = await loadProjectWorkspace(remaining[0].id);
        if (nextWs) {
          await hydrateWorkspaceIntoEngine(nextWs);
        }
      }
    },
    [hydrateWorkspaceIntoEngine, projects.length],
  );

  const handleToolSelect = useCallback((nextTool: TransformTool) => {
    setTool(nextTool);
    engineRef.current?.setTransformTool(nextTool);
  }, []);

  const resolveDriveTargetId = useCallback((): string | null => {
    if (gameHudRef.current.targetObjectId) {
      const byId = objectsRef.current.find((o) => o.id === gameHudRef.current.targetObjectId);
      if (byId) return byId.id;
    }
    if (gameHudRef.current.targetFileNumber !== undefined) {
      const target = objectsRef.current.find(
        (o) => o.fileNumber === gameHudRef.current.targetFileNumber,
      );
      if (target) return target.id;
    }
    const sel = objectsRef.current.find((o) => o.id === selectedIdRef.current);
    if (sel?.role === 'drivable') return sel.id;
    const anyDrivable = objectsRef.current.find((o) => o.role === 'drivable');
    return anyDrivable?.id ?? null;
  }, []);

  const handleSetMode = useCallback(
    (nextMode: EditorMode) => {
      setMode(nextMode);
      if (nextMode === 'play') {
        engineRef.current?.soundEngine.unlock();
        engineRef.current?.setMode('play', resolveDriveTargetId());
      } else {
        engineRef.current?.setMode('edit', null);
      }
    },
    [resolveDriveTargetId],
  );

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const handleTrackObject = useCallback((id: string | null, nextMode: CameraTrackMode) => {
    setTrackingTargetId(id);
    setTrackingMode(id ? nextMode : 'off');
    engineRef.current?.setCameraTracking(id, nextMode);
  }, []);

  const handleSelectObject = useCallback((id: string) => {
    setSelectedId(id);
    engineRef.current?.selectObject(id);
  }, []);

  const handleFocusObject = useCallback((id: string) => {
    setSelectedId(id);
    engineRef.current?.selectObject(id);
    engineRef.current?.focusObject(id);
  }, []);

  const handleUpdateObject = useCallback(
    (id: string, patch: Partial<SceneObjectRecord>) => {
      setObjects((prev) =>
        prev.map((obj) => {
          if (obj.id !== id) return obj;
          const updated = { ...obj, ...patch };
          engineRef.current?.syncObjectRecord(updated);
          return updated;
        }),
      );
    },
    [],
  );

  const handleSnapToGround = useCallback(
    (id: string) => {
      const pos = engineRef.current?.snapObjectToGround(id);
      if (pos) {
        handleUpdateObject(id, { position: pos });
      }
    },
    [handleUpdateObject],
  );

  const handleRotate90 = useCallback(
    (id: string) => {
      const res = engineRef.current?.rotateObjectByDeg(id, 90);
      if (res) {
        handleUpdateObject(id, { position: res.position, rotation: res.rotation });
      }
    },
    [handleUpdateObject],
  );

  const handleSetFacingDeg = useCallback(
    (id: string, yawDeg: number) => {
      const res = engineRef.current?.setObjectFacingDeg(id, yawDeg);
      if (res) {
        handleUpdateObject(id, { position: res.position, rotation: res.rotation });
      }
    },
    [handleUpdateObject],
  );

  const handleLevelFlat = useCallback(
    (id: string) => {
      const res = engineRef.current?.levelObjectFlat(id);
      if (res) {
        handleUpdateObject(id, { position: res.position, rotation: res.rotation });
        showToast('Leveled flat on surface');
      }
    },
    [handleUpdateObject, showToast],
  );

  const handleToggleVisible = useCallback(
    (id: string) => {
      const found = objectsRef.current.find((o) => o.id === id);
      if (!found) return;
      handleUpdateObject(id, { visible: !found.visible });
    },
    [handleUpdateObject],
  );

  const handleDeleteObject = useCallback((id: string) => {
    const target = objectsRef.current.find((o) => o.id === id);
    engineRef.current?.removeObject(id);
    setObjects((prev) => prev.filter((o) => o.id !== id));
    if (selectedIdRef.current === id) {
      setSelectedId(null);
    }
    if (trackingTargetRef.current === id) {
      setTrackingTargetId(null);
      setTrackingMode('off');
    }
    if (target?.assetId) {
      void deleteAssetBlob(target.assetId);
    }
  }, []);

  const handleUpdateEnvironment = useCallback(
    (patch: Partial<EnvironmentSettings>) => {
      setEnvironment((prev) => {
        const next = { ...prev, ...patch };
        engineRef.current?.setEnvironment(next);
        return next;
      });
    },
    [],
  );

  const handleAddPrimitive = useCallback(
    (
      primitiveType: PrimitiveType,
      customProps?: Partial<SceneObjectRecord>,
    ): SceneObjectRecord | null => {
      const engine = engineRef.current;
      if (!engine) return null;

      const countSame =
        objectsRef.current.filter((o) => o.primitiveType === primitiveType).length + 1;
      const labelMap: Partial<Record<PrimitiveType, string>> = {
        car: 'Sport Coupe',
        suv: 'Luxury SUV',
        truck: 'Pickup Truck',
        motorcycle: 'Sport Motorcycle',
        robot: 'Cyber Bot',
        drone: 'Quad Drone',
        oak_tree: 'Oak Tree',
        maple_tree: 'Maple Tree',
        palm_tree: 'Palm Tree',
        cypress_tree: 'Cypress Tree',
        bush: 'Garden Shrub',
        potted_plant: 'Potted Plant',
        tree: 'Woodland Tree',
        rock: 'Natural Rock',
        floor_lamp: 'Floor Lamp',
        desk_lamp: 'Desk Lamp',
        chandelier: 'Chandelier',
        wall_sconce: 'Wall Sconce',
        street_lamp: 'Street Lamp',
        flood_light: 'Flood Light',
        point_light: 'Point Light',
        armchair: 'Armchair',
        dining_chair: 'Dining Chair',
        office_chair: 'Office Chair',
        sofa: 'Modern Sofa',
        coffee_table: 'Coffee Table',
        dining_table: 'Dining Table',
        desk: 'Studio Desk',
        bookshelf: 'Bookshelf',
        bed: 'Platform Bed',
        house: 'Modern House',
        building: 'City Tower',
        garage: 'Garage',
        fountain: 'Stone Fountain',
        bench: 'Park Bench',
        traffic_light: 'Traffic Signal',
        fence: 'Boundary Fence',
        road: 'Road Segment',
        road_curve: 'Curved Turn',
        ramp: 'Jump Ramp',
        gate: 'Finish Gate',
        cone: 'Traffic Cone',
        cube: 'Cube',
        sphere: 'Sphere',
        cylinder: 'Cylinder',
      };
      const defaultColorMap: Partial<Record<PrimitiveType, string>> = {
        car: '#b91c1c',
        suv: '#1e293b',
        truck: '#334155',
        motorcycle: '#d97706',
        robot: '#38bdf8',
        drone: '#94a3b8',
        oak_tree: '#2d5a27',
        maple_tree: '#9f2b1c',
        palm_tree: '#2e6f40',
        cypress_tree: '#385e3c',
        bush: '#2d5a27',
        potted_plant: '#2e6f40',
        tree: '#2d5a27',
        rock: '#64748b',
        floor_lamp: '#4f3320',
        desk_lamp: '#1a1e26',
        chandelier: '#c9a34e',
        wall_sconce: '#c9a34e',
        street_lamp: '#334155',
        flood_light: '#1e293b',
        point_light: '#fde68a',
        armchair: '#7c3f23',
        dining_chair: '#4f3320',
        office_chair: '#1a1e26',
        sofa: '#2c303a',
        coffee_table: '#b58d63',
        dining_table: '#4f3320',
        desk: '#b58d63',
        bookshelf: '#4f3320',
        bed: '#dcd7cc',
        house: '#d6c5ae',
        building: '#334155',
        garage: '#cbd5e1',
        fountain: '#94a3b8',
        bench: '#8d6442',
        traffic_light: '#1e293b',
        fence: '#475569',
        road: '#1e2430',
        road_curve: '#1e2430',
        ramp: '#f59e0b',
        gate: '#f59e0b',
        cone: '#f97316',
        cube: '#64748b',
        sphere: '#38bdf8',
        cylinder: '#94a3b8',
      };

      const isVehicle =
        primitiveType === 'car' ||
        primitiveType === 'suv' ||
        primitiveType === 'truck' ||
        primitiveType === 'motorcycle';

      const offsetIdx = objectsRef.current.length;
      const defaultPos: [number, number, number] = isVehicle
        ? [(offsetIdx % 3) * 3.5, 0, 0]
        : [(offsetIdx % 4) * 3.5 - 5, 0, Math.floor(offsetIdx / 4) * 3.5];

      const defaultRole = isVehicle
        ? 'drivable'
        : primitiveType === 'road' || primitiveType === 'road_curve'
          ? 'track'
          : 'static';

      const defaultScript = isVehicle
        ? {
            enabled: true,
            preset: 'none' as ScriptPreset,
            speed: 6,
            radius: 8,
            soundProfile: 'sports_engine' as SoundProfile,
          }
        : primitiveType === 'drone'
          ? {
              enabled: true,
              preset: 'hover_bob' as ScriptPreset,
              speed: 4,
              radius: 6,
              soundProfile: 'drone_rotor' as SoundProfile,
            }
          : undefined;

      const prettyLabel =
        labelMap[primitiveType] ?? primitiveType.replace(/_/g, ' ');

      const record: SceneObjectRecord = {
        id: uid('prop'),
        name: customProps?.name ?? `${prettyLabel} ${countSame}`,
        kind: primitiveType === 'point_light' ? 'light' : 'primitive',
        primitiveType,
        position: customProps?.position ?? defaultPos,
        rotation: customProps?.rotation ?? [0, 0, 0],
        scale: customProps?.scale ?? [1, 1, 1],
        color: customProps?.color ?? defaultColorMap[primitiveType] ?? '#94a3b8',
        metalness:
          customProps?.metalness ??
          (isVehicle ? 0.65 : primitiveType === 'gate' ? 0.65 : 0.25),
        roughness:
          customProps?.roughness ??
          (isVehicle ? 0.22 : primitiveType === 'road' ? 0.85 : 0.52),
        useOriginalMaterial: false,
        variantConfig: customProps?.variantConfig,
        role: customProps?.role ?? defaultRole,
        visible: true,
        castShadow: primitiveType !== 'road' && primitiveType !== 'road_curve',
        script: customProps?.script ?? defaultScript,
      };

      const dims = engine.addOrUpdatePrimitiveObject(record);
      record.dimensions = dims;

      if (
        record.kind !== 'light' &&
        primitiveType !== 'road' &&
        primitiveType !== 'road_curve'
      ) {
        const landedPos = engine.snapObjectToGround(record.id);
        if (landedPos) record.position = landedPos;
      }

      setObjects((prev) => [...prev, record]);
      setSelectedId(record.id);
      engine.selectObject(record.id);
      engine.focusObject(record.id);
      return record;
    },
    [],
  );

  const handleAddCatalogAsset = useCallback(
    (item: CatalogAssetItem, dropPosition?: [number, number, number]) => {
      const created = handleAddPrimitive(item.primitiveType, {
        name: item.name,
        position: dropPosition ?? undefined,
        scale: item.scale,
        color: item.color,
        metalness: item.metalness,
        roughness: item.roughness,
        role: item.role,
        variantConfig: item.variantConfig,
      });
      if (created) {
        showToast(`Placed ${created.name} cleanly on floor`);
      }
    },
    [handleAddPrimitive, showToast],
  );

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[], dropPosition?: [number, number, number]) => {
      const engine = engineRef.current;
      if (!engine) return;

      const files = Array.from(fileList).filter((f) => detectFileFormat(f.name) !== null);

      if (files.length === 0) {
        showToast(
          'Supported formats: .glb, .gltf, .obj, .fbx, .stl, .png, .jpg, .webp',
          3400,
        );
        return;
      }

      let fileNum = nextFileNumberRef.current;
      let existingFiles = [...objectsRef.current.filter((o) => o.kind === 'glb')];

      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const format = detectFileFormat(file.name);
        if (!format) continue;

        try {
          setStatusNotice(`Loading #${fileNum} ${file.name}…`);
          const buffer = await file.arrayBuffer();
          const assetId = uid('asset');

          await saveAssetBlob({
            assetId,
            fileNumber: fileNum,
            fileName: file.name,
            fileFormat: format,
            mimeType: file.type || undefined,
            buffer,
            createdAt: Date.now(),
          });

          let spawnPos: [number, number, number] = [0, 0, 0];
          if (dropPosition) {
            spawnPos = [
              dropPosition[0] + i * 4,
              Math.max(0, dropPosition[1]),
              dropPosition[2],
            ];
          } else if (existingFiles.length > 0) {
            const last = existingFiles[existingFiles.length - 1];
            const lastWidth = last.dimensions?.[0] ?? 4;
            spawnPos = [
              Number((last.position[0] + lastWidth * 0.55 + 3).toFixed(2)),
              0,
              last.position[2],
            ];
          }

          const record: SceneObjectRecord = {
            id: uid('file'),
            name: file.name.replace(/\.[^.]+$/, ''),
            kind: 'glb',
            fileNumber: fileNum,
            assetId,
            fileName: file.name,
            fileFormat: format,
            position: spawnPos,
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            color: '#e2e8f0',
            metalness: 0.35,
            roughness: 0.35,
            useOriginalMaterial: true,
            role: 'static',
            visible: true,
            castShadow: true,
          };

          const dims = await engine.addOrUpdateUploadedAsset(
            record,
            buffer,
            format,
            file.type || 'image/png',
          );
          record.dimensions = dims;

          // Land uploaded model cleanly on floor Y=0 or low track road (NEVER stack on top of elevated houses/roofs)
          const landedPos = engine.snapObjectToGround(record.id);
          if (landedPos) {
            record.position = landedPos;
          }

          setObjects((prev) => [...prev, record]);
          existingFiles = [...existingFiles, record];
          setSelectedId(record.id);
          engine.selectObject(record.id);
          engine.focusObject(record.id);

          fileNum += 1;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to load file.';
          showToast(`Error loading ${file.name}: ${msg}`, 3600);
          return;
        }
      }

      setNextFileNumber(fileNum);
      showToast('Landed flat on ground — tap Save to lock');
    },
    [showToast],
  );

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void handleUploadFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleViewportDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);
    const groundPos = engineRef.current?.getGroundPointFromClientXY(e.clientX, e.clientY);

    const catalogPayload = e.dataTransfer.getData('application/x-forge3d-asset');
    if (catalogPayload) {
      try {
        const item = JSON.parse(catalogPayload) as CatalogAssetItem;
        if (item && item.primitiveType) {
          handleAddCatalogAsset(item, groundPos);
          return;
        }
      } catch {
        // ignore invalid drag payload
      }
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleUploadFiles(e.dataTransfer.files, groundPos);
    }
  };

  const handleClearScene = useCallback(async () => {
    await clearProjectObjects(projectIdRef.current);
    engineRef.current?.clearAllObjects();
    setObjects([]);
    setNextFileNumber(1);
    setSelectedId(null);
    setTrackingTargetId(null);
    setTrackingMode('off');
    const freshEnv = createDefaultEnvironment();
    setEnvironment(freshEnv);
    engineRef.current?.setEnvironment(freshEnv);
    setGameHud(createDefaultGameHud());
    setMode('edit');
    engineRef.current?.setMode('edit');
    showToast('Cleared scene objects');
  }, [showToast]);

  // Multi-chat thread management
  const activeThread =
    chatThreads.find((t) => t.id === activeChatId) ?? chatThreads[0] ?? createDefaultThread(1);

  const handleCreateThread = useCallback(() => {
    const newThread = createDefaultThread(chatThreadsRef.current.length + 1);
    setChatThreads((prev) => [newThread, ...prev]);
    setActiveChatId(newThread.id);
    setSidebarTab('agent');
    setShowChatHistory(false);
  }, []);

  const handleDeleteThread = useCallback((id: string) => {
    setChatThreads((prev) => {
      if (prev.length <= 1) return prev;
      const filtered = prev.filter((t) => t.id !== id);
      if (activeChatIdRef.current === id && filtered.length > 0) {
        setActiveChatId(filtered[0].id);
      }
      return filtered;
    });
  }, []);

  const executeGeminiActions = useCallback(
    (actions: GeminiSceneAction[]): string[] => {
      const engine = engineRef.current;
      if (!engine || actions.length === 0) return [];
      const summaryBadges: string[] = [];
      let workingObjects = [...objectsRef.current];

      const resolveTarget = (args: Record<string, unknown>): SceneObjectRecord | undefined => {
        if (typeof args.targetFileNumber === 'number') {
          const byNum = workingObjects.find((o) => o.fileNumber === args.targetFileNumber);
          if (byNum) return byNum;
        }
        if (typeof args.targetId === 'string') {
          const byId = workingObjects.find((o) => o.id === args.targetId);
          if (byId) return byId;
        }
        if (typeof args.targetName === 'string') {
          const q = args.targetName.toLowerCase();
          const byName = workingObjects.find((o) => o.name.toLowerCase().includes(q));
          if (byName) return byName;
        }
        if (selectedIdRef.current) {
          return workingObjects.find((o) => o.id === selectedIdRef.current);
        }
        return workingObjects.find((o) => o.kind === 'glb') ?? workingObjects[0];
      };

      for (const action of actions) {
        const args = action.args ?? {};

        if (action.name === 'transform_object') {
          const target = resolveTarget(args);
          if (!target) continue;

          let nextPos: [number, number, number] = [...target.position];
          let nextRot: [number, number, number] = [...target.rotation];
          let nextScale: [number, number, number] = [...target.scale];

          const resolveAnchor = (a: Record<string, unknown>): SceneObjectRecord | undefined => {
            if (typeof a.relativeToFileNumber === 'number') {
              return workingObjects.find((o) => o.fileNumber === a.relativeToFileNumber);
            }
            if (typeof a.relativeToName === 'string') {
              const rq = a.relativeToName.toLowerCase();
              return workingObjects.find((o) => o.name.toLowerCase().includes(rq));
            }
            return undefined;
          };

          const dirMap: Record<string, number> = {
            front: 0,
            north: 0,
            right: 90,
            east: 90,
            back: 180,
            behind: 180,
            south: 180,
            left: 270,
            west: 270,
          };

          const anchor = resolveAnchor(args);
          if (anchor) {
            const anchorBounds = engine.getObjectBounds(anchor.id);
            const targetBounds = engine.getObjectBounds(target.id);
            const aw = anchorBounds?.size[0] ?? 2.0;
            const al = anchorBounds?.size[2] ?? 4.4;
            const tw = targetBounds?.size[0] ?? 2.0;
            const tl = targetBounds?.size[2] ?? 4.4;
            const gap = typeof args.spacing === 'number' ? args.spacing : 1.5;
            const rel = String(args.placementRelation ?? 'right').toLowerCase();

            if (rel === 'left') {
              nextPos = [
                anchor.position[0] - (aw / 2 + tw / 2 + gap),
                anchor.position[1],
                anchor.position[2],
              ];
            } else if (rel === 'front') {
              nextPos = [
                anchor.position[0],
                anchor.position[1],
                anchor.position[2] + (al / 2 + tl / 2 + gap),
              ];
            } else if (rel === 'behind') {
              nextPos = [
                anchor.position[0],
                anchor.position[1],
                anchor.position[2] - (al / 2 + tl / 2 + gap),
              ];
            } else if (rel === 'on_top') {
              nextPos = [anchor.position[0], anchor.position[1] + 5, anchor.position[2]];
            } else {
              nextPos = [
                anchor.position[0] + (aw / 2 + tw / 2 + gap),
                anchor.position[1],
                anchor.position[2],
              ];
            }
          }

          if (args.position && typeof args.position === 'object') {
            const p = args.position as { x?: number; y?: number; z?: number };
            nextPos = [
              typeof p.x === 'number' ? p.x : nextPos[0],
              typeof p.y === 'number' ? Math.max(0, p.y) : nextPos[1],
              typeof p.z === 'number' ? p.z : nextPos[2],
            ];
          }

          if (args.deltaPosition && typeof args.deltaPosition === 'object') {
            const dp = args.deltaPosition as { x?: number; y?: number; z?: number };
            nextPos = [
              nextPos[0] + (typeof dp.x === 'number' ? dp.x : 0),
              Math.max(0, nextPos[1] + (typeof dp.y === 'number' ? dp.y : 0)),
              nextPos[2] + (typeof dp.z === 'number' ? dp.z : 0),
            ];
          }

          if (args.rotationDeg && typeof args.rotationDeg === 'object') {
            const r = args.rotationDeg as { x?: number; y?: number; z?: number };
            nextRot = [
              typeof r.x === 'number' ? r.x : nextRot[0],
              typeof r.y === 'number' ? r.y : nextRot[1],
              typeof r.z === 'number' ? r.z : nextRot[2],
            ];
          }

          if (typeof args.facingDirection === 'string') {
            const mapped = dirMap[args.facingDirection.trim().toLowerCase()];
            if (mapped !== undefined) {
              nextRot = [nextRot[0], mapped, nextRot[2]];
            }
          }

          if (typeof args.rotateDeltaDeg === 'number') {
            nextRot = [
              nextRot[0],
              Math.round(((nextRot[1] + args.rotateDeltaDeg) % 360 + 360) % 360),
              nextRot[2],
            ];
          }

          if (args.levelFlat === true) {
            nextRot = [0, nextRot[1], 0];
          }

          if (typeof args.scaleMultiplier === 'number' && args.scaleMultiplier > 0.02) {
            nextScale = [
              Number((nextScale[0] * args.scaleMultiplier).toFixed(2)),
              Number((nextScale[1] * args.scaleMultiplier).toFixed(2)),
              Number((nextScale[2] * args.scaleMultiplier).toFixed(2)),
            ];
          }

          if (args.scale && typeof args.scale === 'object') {
            const s = args.scale as { x?: number; y?: number; z?: number };
            nextScale = [
              typeof s.x === 'number' ? Math.max(0.02, s.x) : nextScale[0],
              typeof s.y === 'number' ? Math.max(0.02, s.y) : nextScale[1],
              typeof s.z === 'number' ? Math.max(0.02, s.z) : nextScale[2],
            ];
          }

          const updated: SceneObjectRecord = {
            ...target,
            position: nextPos,
            rotation: nextRot,
            scale: nextScale,
          };
          engine.syncObjectRecord(updated);
          if (
            args.snapToGround === true ||
            args.levelFlat === true ||
            args.placementRelation === 'on_top' ||
            args.stackOnSurface === true ||
            anchor
          ) {
            const stack = args.stackOnSurface === true || args.placementRelation === 'on_top';
            const snapped = engine.snapObjectToSurface(updated.id, stack);
            if (snapped) updated.position = snapped;
          }

          workingObjects = workingObjects.map((o) => (o.id === updated.id ? updated : o));
          setObjects(workingObjects);
          setSelectedId(updated.id);
          engine.selectObject(updated.id);

          summaryBadges.push(
            `Updated ${updated.fileNumber ? `#${updated.fileNumber}` : updated.name}`,
          );
        } else if (action.name === 'create_prop') {
          const validSet = new Set<PrimitiveType>([
            'car', 'suv', 'truck', 'motorcycle', 'robot', 'drone',
            'oak_tree', 'maple_tree', 'palm_tree', 'cypress_tree', 'bush', 'potted_plant', 'tree', 'rock',
            'floor_lamp', 'desk_lamp', 'chandelier', 'wall_sconce', 'street_lamp', 'flood_light', 'point_light',
            'armchair', 'dining_chair', 'office_chair', 'sofa', 'coffee_table', 'dining_table', 'desk', 'bookshelf', 'bed',
            'house', 'building', 'garage', 'fountain', 'bench', 'traffic_light', 'fence',
            'road', 'road_curve', 'ramp', 'gate', 'cone', 'cube', 'sphere', 'cylinder',
          ]);
          const rawType = String(args.propType ?? 'cube') as PrimitiveType;
          const propType: PrimitiveType = validSet.has(rawType) ? rawType : 'cube';
          const p = (args.position ?? {}) as { x?: number; y?: number; z?: number };
          const r = (args.rotationDeg ?? {}) as { x?: number; y?: number; z?: number };
          const s = (args.scale ?? {}) as { x?: number; y?: number; z?: number };

          const dirMap: Record<string, number> = {
            front: 0,
            right: 90,
            back: 180,
            left: 270,
          };
          const facingYaw =
            typeof args.facingDirection === 'string'
              ? dirMap[args.facingDirection.trim().toLowerCase()]
              : undefined;

          let spawnPosition: [number, number, number] | undefined =
            args.position && typeof args.position === 'object'
              ? [p.x ?? 0, Math.max(0, p.y ?? 0), p.z ?? 0]
              : undefined;

          if (!spawnPosition) {
            const relAnchor =
              typeof args.relativeToFileNumber === 'number'
                ? workingObjects.find((o) => o.fileNumber === args.relativeToFileNumber)
                : typeof args.relativeToName === 'string'
                  ? workingObjects.find((o) =>
                      o.name.toLowerCase().includes(String(args.relativeToName).toLowerCase()),
                    )
                  : undefined;
            if (relAnchor) {
              const ab = engine.getObjectBounds(relAnchor.id);
              const aw = ab?.size[0] ?? 2;
              const al = ab?.size[2] ?? 2;
              const gap = typeof args.spacing === 'number' ? args.spacing : 2;
              const rel = String(args.placementRelation ?? 'right').toLowerCase();
              if (rel === 'left') {
                spawnPosition = [relAnchor.position[0] - (aw / 2 + gap), 0, relAnchor.position[2]];
              } else if (rel === 'front') {
                spawnPosition = [relAnchor.position[0], 0, relAnchor.position[2] + (al / 2 + gap)];
              } else if (rel === 'behind') {
                spawnPosition = [relAnchor.position[0], 0, relAnchor.position[2] - (al / 2 + gap)];
              } else {
                spawnPosition = [relAnchor.position[0] + (aw / 2 + gap), 0, relAnchor.position[2]];
              }
            }
          }

          const created = handleAddPrimitive(propType, {
            name: typeof args.name === 'string' ? args.name : undefined,
            position: spawnPosition,
            rotation: [r.x ?? 0, facingYaw ?? r.y ?? 0, r.z ?? 0],
            scale: [s.x ?? 1, s.y ?? 1, s.z ?? 1],
            color: typeof args.color === 'string' ? args.color : undefined,
            variantConfig:
              typeof args.secondaryColor === 'string' ||
              typeof args.lightColor === 'string' ||
              typeof args.foliageStyle === 'string'
                ? {
                    secondaryColor:
                      typeof args.secondaryColor === 'string' ? args.secondaryColor : undefined,
                    lightColor:
                      typeof args.lightColor === 'string' ? args.lightColor : undefined,
                    foliageStyle:
                      args.foliageStyle === 'oak' ||
                      args.foliageStyle === 'autumn' ||
                      args.foliageStyle === 'olive' ||
                      args.foliageStyle === 'palm' ||
                      args.foliageStyle === 'sakura'
                        ? args.foliageStyle
                        : undefined,
                  }
                : undefined,
            role:
              args.role === 'drivable' || args.role === 'track' || args.role === 'static'
                ? args.role
                : undefined,
          });
          if (created) {
            workingObjects = [...workingObjects, created];
            summaryBadges.push(`Added ${created.name}`);
          }
        } else if (action.name === 'write_object_script') {
          const target = resolveTarget(args);
          if (!target) continue;
          const enabled = args.enabled !== false;
          const preset = (typeof args.preset === 'string'
            ? args.preset
            : args.scriptCode
              ? 'custom_code'
              : 'patrol_loop') as ScriptPreset;
          const soundProfile = (typeof args.soundProfile === 'string'
            ? args.soundProfile
            : target.script?.soundProfile ?? 'none') as SoundProfile;

          const updated: SceneObjectRecord = {
            ...target,
            script: {
              enabled,
              preset,
              scriptCode:
                typeof args.scriptCode === 'string'
                  ? args.scriptCode
                  : target.script?.scriptCode,
              speed: typeof args.speed === 'number' ? args.speed : target.script?.speed ?? 6,
              radius: typeof args.radius === 'number' ? args.radius : target.script?.radius ?? 8,
              followFileNumber:
                typeof args.followFileNumber === 'number'
                  ? args.followFileNumber
                  : target.script?.followFileNumber,
              soundProfile,
            },
          };
          engine.syncObjectRecord(updated);
          workingObjects = workingObjects.map((o) => (o.id === updated.id ? updated : o));
          setObjects(workingObjects);
          summaryBadges.push(
            `Scripted ${updated.fileNumber ? `#${updated.fileNumber}` : updated.name}`,
          );

          if (args.enterPreviewMode === true) {
            engine.soundEngine.unlock();
            setMode('play');
            engine.setMode('play', resolveDriveTargetId());
          }
        } else if (action.name === 'track_object') {
          const rawMode = String(args.mode ?? 'chase') as CameraTrackMode;
          if (rawMode === 'off') {
            handleTrackObject(null, 'off');
            summaryBadges.push('Tracking Off');
          } else {
            const target = resolveTarget(args);
            if (target) {
              handleTrackObject(target.id, rawMode);
              summaryBadges.push(
                `Tracking ${target.fileNumber ? `#${target.fileNumber}` : target.name}`,
              );
            }
          }
        } else if (action.name === 'update_material') {
          const target = resolveTarget(args);
          if (!target) continue;
          const patch: Partial<SceneObjectRecord> = {};
          if (typeof args.color === 'string') {
            patch.color = args.color;
            patch.useOriginalMaterial = false;
          }
          if (typeof args.metalness === 'number') {
            patch.metalness = args.metalness;
            patch.useOriginalMaterial = false;
          }
          if (typeof args.roughness === 'number') {
            patch.roughness = args.roughness;
            patch.useOriginalMaterial = false;
          }
          if (typeof args.useOriginalMaterial === 'boolean') {
            patch.useOriginalMaterial = args.useOriginalMaterial;
          }
          if (args.role === 'drivable' || args.role === 'static' || args.role === 'track') {
            patch.role = args.role;
          }
          const updated = { ...target, ...patch };
          engine.syncObjectRecord(updated);
          workingObjects = workingObjects.map((o) => (o.id === updated.id ? updated : o));
          setObjects(workingObjects);
          summaryBadges.push(
            `Updated ${updated.fileNumber ? `#${updated.fileNumber}` : updated.name}`,
          );
        } else if (action.name === 'configure_game_controls') {
          const enabled = args.enabled !== false;
          const targetNum =
            typeof args.targetFileNumber === 'number'
              ? args.targetFileNumber
              : gameHudRef.current.targetFileNumber;

          let targetObj =
            targetNum !== undefined
              ? workingObjects.find((o) => o.fileNumber === targetNum)
              : typeof args.targetId === 'string'
                ? workingObjects.find((o) => o.id === args.targetId)
                : workingObjects.find((o) => o.role === 'drivable') ?? resolveTarget(args);

          if (targetObj && enabled && targetObj.role !== 'drivable') {
            const updated = { ...targetObj, role: 'drivable' as const };
            engine.syncObjectRecord(updated);
            workingObjects = workingObjects.map((o) =>
              o.id === updated.id ? updated : o,
            );
            setObjects(workingObjects);
            targetObj = updated;
          }

          const nextHud: GameHudConfig = {
            enabled,
            targetFileNumber: targetNum,
            targetObjectId: targetObj?.id,
            steeringStyle:
              args.steeringStyle === 'wheel' ||
              args.steeringStyle === 'buttons' ||
              args.steeringStyle === 'none'
                ? args.steeringStyle
                : enabled
                  ? 'wheel'
                  : 'none',
            showPedals:
              typeof args.showPedals === 'boolean' ? args.showPedals : enabled,
            showSpeedometer:
              typeof args.showSpeedometer === 'boolean' ? args.showSpeedometer : enabled,
            showBoost: Boolean(args.showBoost),
          };
          setGameHud(nextHud);
          summaryBadges.push(enabled ? 'Added Game HUD' : 'Removed Game HUD');

          if (args.enterPreviewMode === true) {
            engine.soundEngine.unlock();
            setMode('play');
            engine.setMode('play', targetObj?.id ?? resolveDriveTargetId());
          }
        } else if (action.name === 'delete_object') {
          const target = resolveTarget(args);
          if (!target) continue;
          handleDeleteObject(target.id);
          workingObjects = workingObjects.filter((o) => o.id !== target.id);
          summaryBadges.push(
            `Deleted ${target.fileNumber ? `#${target.fileNumber}` : target.name}`,
          );
        } else if (action.name === 'configure_environment') {
          const envPatch: Partial<EnvironmentSettings> = {};
          if (
            args.skyPreset === 'studio' ||
            args.skyPreset === 'daylight' ||
            args.skyPreset === 'sunset' ||
            args.skyPreset === 'night'
          ) {
            envPatch.skyPreset = args.skyPreset as SkyPreset;
          }
          if (typeof args.sunIntensity === 'number') {
            envPatch.sunIntensity = Math.min(3.5, Math.max(0.2, args.sunIntensity));
          }
          if (typeof args.showGrid === 'boolean') {
            envPatch.showGrid = args.showGrid;
          }
          if (typeof args.floorLock === 'boolean') {
            envPatch.floorLock = args.floorLock;
          }
          if (Object.keys(envPatch).length > 0) {
            handleUpdateEnvironment(envPatch);
            summaryBadges.push('Updated world');
          }
          if (typeof args.focusFileNumber === 'number') {
            const target = workingObjects.find((o) => o.fileNumber === args.focusFileNumber);
            if (target) {
              setSelectedId(target.id);
              engine.selectObject(target.id);
              engine.focusObject(target.id);
              summaryBadges.push(`Focused #${args.focusFileNumber}`);
            }
          } else if (typeof args.cameraPreset === 'string') {
            if (args.cameraPreset === 'focus_selected' && selectedIdRef.current) {
              engine.focusObject(selectedIdRef.current);
            } else if (
              ['hero', 'top', 'front', 'side', 'rear'].includes(args.cameraPreset)
            ) {
              engine.setCameraPreset(args.cameraPreset as CameraPreset);
            }
            summaryBadges.push('Camera updated');
          }
        } else if (action.name === 'set_editor_mode') {
          const nextMode: EditorMode = args.mode === 'play' ? 'play' : 'edit';
          if (nextMode === 'play') engine.soundEngine.unlock();
          setMode(nextMode);
          engine.setMode(nextMode, resolveDriveTargetId());
          summaryBadges.push(nextMode === 'play' ? 'Preview Mode' : 'Edit Mode');
        }
      }

      return summaryBadges;
    },
    [
      handleAddPrimitive,
      handleDeleteObject,
      handleTrackObject,
      handleUpdateEnvironment,
      resolveDriveTargetId,
    ],
  );

  const handleCapturePreviewScreenshot = useCallback((): ChatImageAttachment | null => {
    if (!engineRef.current) return null;
    return engineRef.current.captureScreenshot();
  }, []);

  const handleSendAiMessage = useCallback(
    async (text: string, images: ChatImageAttachment[]) => {
      engineRef.current?.soundEngine.unlock();
      const targetThreadId = activeThread.id;
      const userMsg: ChatMessage = {
        id: uid('msg'),
        role: 'user',
        text,
        imageUrls: images.length > 0 ? images.map((i) => i.previewUrl) : undefined,
        timestamp: Date.now(),
      };

      const historySnapshot = activeThread.messages.slice(-6).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      setChatThreads((prev) =>
        prev.map((t) => {
          if (t.id !== targetThreadId) return t;
          const shouldRetitle =
            t.messages.length === 0 && text.trim().length > 0;
          return {
            ...t,
            title: shouldRetitle ? text.trim().slice(0, 26) : t.title,
            messages: [...t.messages, userMsg],
            updatedAt: Date.now(),
          };
        }),
      );
      setIsSendingAi(true);

      try {
        const res = await fetch('/api/ai/chat', {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            ...(authTokenRef.current
              ? { Authorization: `Bearer ${authTokenRef.current}` }
              : {}),
          },
          body: JSON.stringify({
            message: text,
            method: agentMethod,
            modelChoice,
            images: images.map((i) => ({ mimeType: i.mimeType, data: i.data })),
            history: historySnapshot,
            sceneState: {
              mode,
              selectedId: selectedIdRef.current,
              trackingTargetId: trackingTargetRef.current,
              trackingMode: trackingModeRef.current,
              environment: environmentRef.current,
              gameHud: gameHudRef.current,
              objects: objectsRef.current.map((o) => ({
                id: o.id,
                name: o.name,
                kind: o.kind,
                primitiveType: o.primitiveType,
                fileNumber: o.fileNumber,
                fileFormat: o.fileFormat,
                position: o.position,
                rotation: o.rotation,
                scale: o.scale,
                dimensions: o.dimensions,
                role: o.role,
                script: o.script,
                visible: o.visible,
              })),
            },
          }),
        });

        const data = (await res.json()) as {
          reply?: string;
          actions?: GeminiSceneAction[];
          sources?: { title: string; uri: string }[];
          error?: string;
        };

        if (res.status === 401) {
          setAuthSession(null);
          throw new Error(data.error || 'Session expired. Please sign in again.');
        }

        if (!res.ok) {
          throw new Error(data.error || `Request failed (${res.status})`);
        }

        const actionBadges = Array.isArray(data.actions)
          ? executeGeminiActions(data.actions)
          : [];

        const aiMsg: ChatMessage = {
          id: uid('msg'),
          role: 'assistant',
          text: data.reply || 'Scene updated.',
          actions: actionBadges.length > 0 ? actionBadges : undefined,
          sources: Array.isArray(data.sources) ? data.sources : undefined,
          timestamp: Date.now(),
        };

        setChatThreads((prev) =>
          prev.map((t) =>
            t.id === targetThreadId
              ? { ...t, messages: [...t.messages, aiMsg], updatedAt: Date.now() }
              : t,
          ),
        );
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Unable to reach Gemini AI.';
        const failMsg: ChatMessage = {
          id: uid('msg'),
          role: 'assistant',
          text: errMsg,
          timestamp: Date.now(),
        };
        setChatThreads((prev) =>
          prev.map((t) =>
            t.id === targetThreadId
              ? { ...t, messages: [...t.messages, failMsg], updatedAt: Date.now() }
              : t,
          ),
        );
      } finally {
        setIsSendingAi(false);
      }
    },
    [activeThread.id, activeThread.messages, agentMethod, modelChoice, executeGeminiActions, mode],
  );

  const selectedObject = objects.find((o) => o.id === selectedId) ?? null;
  const trackedObject = objects.find((o) => o.id === trackingTargetId) ?? null;
  const trackingLabel = trackedObject
    ? trackedObject.fileNumber
      ? `#${trackedObject.fileNumber}`
      : trackedObject.name
    : null;
  const hasDrivableTarget = Boolean(resolveDriveTargetId());
  const isFullscreenPreview = mode === 'play';

  // Left Sidebar (hidden during fullscreen Preview mode or when collapsed)
  const showLeftSidebar = !isFullscreenPreview && sidebarOpen;

  const renderLeftSidebar = () => (
    <aside
      style={{ paddingLeft: 'var(--sal)' }}
      className={
        isDesktop
          ? 'w-[380px] shrink-0 h-full border-r border-white/10 bg-[#11141c] flex flex-col min-h-0'
          : isLandscape
            ? 'w-[43%] min-w-[270px] shrink-0 h-full border-r border-white/10 bg-[#11141c] flex flex-col min-h-0'
            : 'w-full h-[50%] shrink-0 border-t border-white/10 bg-[#11141c] flex flex-col min-h-0'
      }
    >
      {/* Top Row: Menu ≡ + Project Name + Collapse Toggle */}
      <div className="h-11 px-2.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setProjectsDrawerOpen(true)}
            className="w-8 h-8 rounded-lg hover:bg-white/8 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
            title="Projects & App Menu"
          >
            <Menu className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setProjectsDrawerOpen(true)}
            className="text-xs sm:text-sm font-semibold text-white truncate hover:text-amber-300 transition-colors cursor-pointer text-left"
            style={{ fontFamily: 'var(--font-display)' }}
            title="Switch or rename project"
          >
            {projectName}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="w-8 h-8 rounded-lg hover:bg-white/8 text-slate-400 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
          title="Collapse sidebar"
        >
          <PanelLeft className="w-4 h-4" />
        </button>
      </div>

      {/* Second Row: Agent | Objects | Assets + v1 + + History */}
      <div className="px-2.5 py-1.5 border-b border-white/10 flex items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1 min-w-0">
          {(
            [
              { id: 'agent', label: 'Agent' },
              { id: 'objects', label: 'Objects' },
              { id: 'assets', label: 'Assets' },
            ] as { id: LeftSidebarTab; label: string }[]
          ).map((t) => {
            const active = sidebarTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSidebarTab(t.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#1c212d] text-amber-400 border border-amber-500/35'
                    : 'text-slate-300 hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className="px-1.5 py-0.5 rounded text-[11px] font-mono text-slate-400">
            v{versionNumber}
          </span>

          {sidebarTab === 'agent' ? (
            <button
              type="button"
              onClick={handleCreateThread}
              className="w-7 h-7 rounded-lg hover:bg-white/8 text-slate-200 flex items-center justify-center cursor-pointer"
              title="Start new chat thread"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          ) : (
            <label
              htmlFor={UPLOAD_INPUT_ID}
              className="w-7 h-7 rounded-lg hover:bg-white/8 text-amber-400 flex items-center justify-center cursor-pointer"
              title="Upload file from device"
            >
              <Plus className="w-3.5 h-3.5" />
            </label>
          )}

          <button
            type="button"
            onClick={() => {
              if (sidebarTab === 'agent') {
                setShowChatHistory((v) => !v);
              } else {
                setSidebarTab('agent');
                setShowChatHistory(true);
              }
            }}
            className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer ${
              showChatHistory && sidebarTab === 'agent'
                ? 'bg-amber-500/20 text-amber-300'
                : 'hover:bg-white/8 text-slate-400 hover:text-white'
            }`}
            title="Chat History"
          >
            <History className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Sidebar Body */}
      <div className="flex-1 min-h-0 flex flex-col">
        {sidebarTab === 'agent' && (
          <AiArchitectPanel
            threads={chatThreads}
            activeThread={activeThread}
            showHistory={showChatHistory}
            objects={objects}
            isSending={isSendingAi}
            method={agentMethod}
            modelChoice={modelChoice}
            compactMode={isCompactLandscape}
            onCloseHistory={() => setShowChatHistory(false)}
            onSelectThread={(id) => setActiveChatId(id)}
            onCreateThread={handleCreateThread}
            onDeleteThread={handleDeleteThread}
            onChangeMethod={setAgentMethod}
            onChangeModelChoice={setModelChoice}
            onCapturePreviewScreenshot={handleCapturePreviewScreenshot}
            onSendMessage={(txt, imgs) => void handleSendAiMessage(txt, imgs)}
            onQuickAddCar={() => handleAddPrimitive('car')}
          />
        )}

        {sidebarTab === 'objects' && (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="px-2.5 py-1.5 border-b border-white/10 grid grid-cols-2 gap-1 bg-[#141822] shrink-0">
              <button
                type="button"
                onClick={() => setObjectsSubTab('tree')}
                className={`py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                  objectsSubTab === 'tree'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Scene Tree ({objects.length})
              </button>
              <button
                type="button"
                onClick={() => setObjectsSubTab('inspector')}
                className={`py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                  objectsSubTab === 'inspector'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Inspector {selectedObject ? `(${selectedObject.name.slice(0, 10)})` : ''}
              </button>
            </div>

            <div className="flex-1 min-h-0">
              {objectsSubTab === 'tree' ? (
                <HierarchyPanel
                  objects={objects}
                  selectedId={selectedId}
                  trackingTargetId={trackingTargetId}
                  trackingMode={trackingMode}
                  uploadInputId={UPLOAD_INPUT_ID}
                  onSelect={handleSelectObject}
                  onInspectObject={(id) => {
                    handleSelectObject(id);
                    setObjectsSubTab('inspector');
                  }}
                  onFocus={handleFocusObject}
                  onTrackObject={handleTrackObject}
                  onToggleVisible={handleToggleVisible}
                  onDelete={handleDeleteObject}
                />
              ) : (
                <InspectorPanel
                  selectedObject={selectedObject}
                  environment={environment}
                  trackingTargetId={trackingTargetId}
                  trackingMode={trackingMode}
                  onUpdateObject={handleUpdateObject}
                  onSnapToGround={handleSnapToGround}
                  onRotate90={handleRotate90}
                  onSetFacingDeg={handleSetFacingDeg}
                  onLevelFlat={handleLevelFlat}
                  onTrackObject={handleTrackObject}
                  onUpdateEnvironment={handleUpdateEnvironment}
                />
              )}
            </div>
          </div>
        )}

        {sidebarTab === 'assets' && (
          <AssetsPanel
            nextFileNumber={nextFileNumber}
            uploadInputId={UPLOAD_INPUT_ID}
            onAddCatalogItem={(item) => handleAddCatalogAsset(item)}
          />
        )}
      </div>
    </aside>
  );

  if (!authChecked) {
    return (
      <div className="fixed inset-0 bg-[#0b0d11] flex items-center justify-center text-xs text-slate-400">
        Loading Forge3D Studio…
      </div>
    );
  }

  if (!authSession) {
    return <AuthGateModal onAuthenticated={setAuthSession} />;
  }

  return (
    <div
      style={{ paddingBottom: 'var(--sab)' }}
      className="w-full h-full flex flex-col bg-[#0b0d11] text-slate-100 overflow-hidden"
    >
      {/* NO accept attribute so iOS Safari Files allows picking .glb/.gltf/.obj/.fbx/.stl/images */}
      <input
        id={UPLOAD_INPUT_ID}
        ref={fileInputRef}
        type="file"
        multiple
        onChange={handleFileInputChange}
        className="sr-only"
      />

      <ProjectsDrawer
        open={projectsDrawerOpen}
        projects={projects}
        activeProjectId={projectId}
        activeProjectName={projectName}
        onClose={() => setProjectsDrawerOpen(false)}
        onCreateProject={(name) => void handleCreateProject(name)}
        onSwitchProject={(id) => void handleSwitchProject(id)}
        onRenameActiveProject={handleRenameActiveProject}
        onDeleteProject={(id) => void handleDeleteProject(id)}
      />

      <OfflineIndicator />

      <div
        className={`flex-1 min-h-0 flex overflow-hidden ${
          isLandscape ? 'flex-row' : 'flex-col-reverse'
        }`}
      >
        {/* Left Studio Panel (hidden when full-screen Preview or collapsed) */}
        {showLeftSidebar && renderLeftSidebar()}

        {/* Right Workspace Column */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#0b0d11]">
          {!isFullscreenPreview && (
            <TopToolbar
              mode={mode}
              tool={tool}
              sidebarOpen={sidebarOpen}
              zoomPercent={zoomPercent}
              justSaved={justSaved}
              muted={muted}
              trackingLabel={trackingLabel}
              trackingMode={trackingMode}
              uploadInputId={UPLOAD_INPUT_ID}
              userEmail={authSession.user.email}
              onSetMode={handleSetMode}
              onToggleSidebar={() => setSidebarOpen((v) => !v)}
              onOpenAgentChat={() => {
                setSidebarOpen(true);
                setSidebarTab('agent');
              }}
              onSelectTool={handleToolSelect}
              onResetZoom={() => engineRef.current?.setCameraPreset('hero')}
              onToggleMute={handleToggleMute}
              onStopTracking={() => handleTrackObject(null, 'off')}
              onSaveNow={() => void handleSaveNow()}
              onSignOut={() => void handleSignOut()}
            />
          )}

          {/* Main Area: Code View OR 3D Canvas Viewport */}
          <div className="relative flex-1 min-w-0 min-h-0 p-1.5 sm:p-2 flex flex-col">
            {mode === 'code' && (
              <div className="flex-1 min-h-0 rounded-2xl border border-white/10 overflow-hidden flex flex-col bg-[#0d1017]">
                <CodeEditorPanel
                  selectedObject={selectedObject}
                  objects={objects}
                  onSelectObject={handleSelectObject}
                  onUpdateObject={handleUpdateObject}
                  onRunPreview={() => handleSetMode('play')}
                />
              </div>
            )}

            {/* Keep 3D WebGL Canvas mounted inside CSS hidden/visible wrapper so WebGL state is never destroyed */}
            <div
              onDrop={handleViewportDrop}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!isDraggingFile) setIsDraggingFile(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (e.currentTarget === e.target) setIsDraggingFile(false);
              }}
              className={`relative flex-1 min-w-0 min-h-0 rounded-2xl border border-white/10 bg-[#0d1017] overflow-hidden ${
                mode === 'code' ? 'hidden' : 'block'
              }`}
            >
              <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

              {/* Floating #1/#2 Badges in Edit Mode */}
              {mode === 'edit' &&
                labels.map((lbl) =>
                  lbl.visible ? (
                    <button
                      key={lbl.id}
                      type="button"
                      onClick={() => handleSelectObject(lbl.id)}
                      style={{
                        transform: `translate(${Math.round(lbl.x)}px, ${Math.round(lbl.y)}px) translate(-50%, -100%)`,
                      }}
                      className={`absolute top-0 left-0 z-10 px-2 py-0.5 rounded text-[11px] font-mono font-bold shadow-md transition-colors cursor-pointer whitespace-nowrap ${
                        selectedId === lbl.id
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-[#121722]/90 text-amber-300 border border-amber-500/40 hover:bg-[#1a2232]'
                      }`}
                      title={`Select #${lbl.fileNumber} ${lbl.name}`}
                    >
                      #{lbl.fileNumber}
                    </button>
                  ) : null,
                )}

              {/* Fullscreen Preview Floating Controls: Edit, Agent, + Upload, Inside Zoom, Save */}
              {isFullscreenPreview && (
                <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
                  <div className="flex items-center gap-1.5 pointer-events-auto flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleSetMode('edit')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#161922]/92 hover:bg-[#1f2432] border border-white/15 text-xs font-semibold text-white shadow-xl cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5 text-amber-400" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        handleSetMode('edit');
                        setSidebarOpen(true);
                        setSidebarTab('agent');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#161922]/92 hover:bg-[#1f2432] border border-white/15 text-xs font-semibold text-slate-200 shadow-xl cursor-pointer"
                    >
                      <Bot className="w-3.5 h-3.5 text-amber-400" />
                      <span>Agent</span>
                    </button>

                    <label
                      htmlFor={UPLOAD_INPUT_ID}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-xl cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>+ Upload</span>
                    </label>
                  </div>

                  <div className="flex items-center gap-1.5 pointer-events-auto">
                    <button
                      type="button"
                      onClick={() => void handleSaveNow()}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-semibold shadow-xl cursor-pointer ${
                        justSaved
                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                          : 'bg-[#161922]/92 hover:bg-[#1f2432] border-white/15 text-white'
                      }`}
                    >
                      {justSaved ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Saved v{versionNumber}</span>
                        </>
                      ) : (
                        <>
                          <Save className="w-3.5 h-3.5 text-amber-400" />
                          <span>Save</span>
                        </>
                      )}
                    </button>

                    <span className="px-2.5 py-1.5 rounded-xl bg-[#161922]/90 border border-white/12 text-xs font-mono tabular-nums text-slate-200">
                      {zoomPercent}%
                    </span>
                  </div>
                </div>
              )}

              {/* Edit Mode Quick Floating Helpers inside Viewport (Top-Left) */}
              {mode === 'edit' && (
                <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5">
                  <label
                    htmlFor={UPLOAD_INPUT_ID}
                    className="w-8 h-8 rounded-lg bg-[#161922]/92 hover:bg-[#1f2432] border border-white/12 text-amber-400 flex items-center justify-center shadow-lg cursor-pointer"
                    title="Upload GLB, OBJ, FBX, STL or Image"
                  >
                    <Upload className="w-4 h-4" />
                  </label>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.zoomBy(0.5, true)}
                    className="h-8 px-2.5 rounded-lg bg-[#161922]/92 hover:bg-[#1f2432] border border-white/12 text-[11px] font-medium text-slate-200 flex items-center gap-1 shadow-lg cursor-pointer"
                    title="Glide inside car cabin or building"
                  >
                    <Eye className="w-3.5 h-3.5 text-amber-400" />
                    <span>Inside</span>
                  </button>
                </div>
              )}

              {/* Edit Mode Floating 4-Corner Rotation + Ground Bar when an object is selected */}
              {mode === 'edit' && selectedObject && (
                <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1 p-1 rounded-xl bg-[#131823]/92 border border-white/12 shadow-xl flex-wrap justify-end max-w-[70%]">
                  <button
                    type="button"
                    onClick={() => handleRotate90(selectedObject.id)}
                    className="h-7 px-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    title="Turn selected object 90 degrees"
                  >
                    <RotateCw className="w-3 h-3" />
                    <span>90°</span>
                  </button>
                  {[0, 90, 180, 270].map((deg) => {
                    const activeYaw =
                      Math.round(((selectedObject.rotation[1] % 360) + 360) % 360) === deg;
                    return (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => handleSetFacingDeg(selectedObject.id, deg)}
                        className={`h-7 px-1.5 rounded-lg text-[10px] font-mono font-semibold cursor-pointer ${
                          activeYaw
                            ? 'bg-amber-500/25 border border-amber-400/50 text-amber-200'
                            : 'bg-[#1b2130] hover:bg-[#232b3e] text-slate-300'
                        }`}
                        title={`Face ${deg}° corner`}
                      >
                        {deg}°
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => handleLevelFlat(selectedObject.id)}
                    className="h-7 px-2 rounded-lg bg-[#1b2130] hover:bg-[#232b3e] text-slate-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                    title="Level flat & drop onto ground floor"
                  >
                    <ArrowDownToLine className="w-3 h-3 text-emerald-400" />
                    <span className="hidden sm:inline">Ground</span>
                  </button>
                </div>
              )}

              {/* Bottom-Right: Interactive 3D Axis Orientation Gizmo + Zoom +/- */}
              {!(isFullscreenPreview && gameHud.enabled && hasDrivableTarget) && (
                <div className="absolute bottom-3 right-3 z-10 flex items-end gap-2 pointer-events-none">
                  <div className="flex flex-col gap-1 pointer-events-auto">
                    <button
                      type="button"
                      onClick={() => engineRef.current?.zoomBy(0.65)}
                      className="w-8 h-8 rounded-lg bg-[#161922]/92 hover:bg-[#1f2432] border border-white/12 text-slate-200 flex items-center justify-center shadow-lg cursor-pointer"
                      title="Zoom In (glides inside when close)"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.zoomBy(1.45)}
                      className="w-8 h-8 rounded-lg bg-[#161922]/92 hover:bg-[#1f2432] border border-white/12 text-slate-200 flex items-center justify-center shadow-lg cursor-pointer"
                      title="Zoom Out"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                  </div>

                  <AxisGizmoWidget
                    cameraQuat={cameraQuat}
                    onSelectAxis={(axis) => engineRef.current?.setCameraAxisView(axis)}
                    onFocusOrReset={() => {
                      if (selectedId) {
                        engineRef.current?.focusObject(selectedId);
                      } else {
                        engineRef.current?.setCameraPreset('hero');
                      }
                    }}
                  />
                </div>
              )}

              {/* Dynamic Driving HUD in Fullscreen Preview Mode */}
              {isFullscreenPreview && gameHud.enabled && hasDrivableTarget && (
                <>
                  {gameHud.showSpeedometer && (
                    <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-10 px-3.5 py-1 rounded-xl bg-[#11151f]/90 border border-white/15 text-center">
                      <div
                        className="text-lg font-bold text-amber-400 font-mono tabular-nums leading-none"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {speedKmh}{' '}
                        <span className="text-[10px] font-sans text-slate-400">km/h</span>
                      </div>
                    </div>
                  )}

                  <div className="absolute bottom-3 left-3 right-3 z-10 flex items-end justify-between pointer-events-none">
                    {gameHud.steeringStyle === 'wheel' ? (
                      <SteeringWheelControl
                        onSteer={(angle) =>
                          engineRef.current?.setTouchDriveInput({ steerAngle: angle })
                        }
                      />
                    ) : gameHud.steeringStyle === 'buttons' ? (
                      <div className="flex items-center gap-2 pointer-events-auto">
                        <button
                          type="button"
                          onPointerDown={() =>
                            engineRef.current?.setTouchDriveInput({ left: true })
                          }
                          onPointerUp={() =>
                            engineRef.current?.setTouchDriveInput({ left: false })
                          }
                          onPointerLeave={() =>
                            engineRef.current?.setTouchDriveInput({ left: false })
                          }
                          className="w-11 h-11 rounded-xl bg-[#131822]/90 border border-white/15 text-white flex items-center justify-center active:bg-amber-500 active:text-slate-950"
                          aria-label="Steer Left"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onPointerDown={() =>
                            engineRef.current?.setTouchDriveInput({ right: true })
                          }
                          onPointerUp={() =>
                            engineRef.current?.setTouchDriveInput({ right: false })
                          }
                          onPointerLeave={() =>
                            engineRef.current?.setTouchDriveInput({ right: false })
                          }
                          className="w-11 h-11 rounded-xl bg-[#131822]/90 border border-white/15 text-white flex items-center justify-center active:bg-amber-500 active:text-slate-950"
                          aria-label="Steer Right"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </div>
                    ) : (
                      <div />
                    )}

                    {gameHud.showPedals && (
                      <div className="flex items-center gap-2 pointer-events-auto">
                        <button
                          type="button"
                          onClick={() => engineRef.current?.soundEngine.playHorn()}
                          className="w-10 h-10 rounded-xl bg-[#131822]/90 border border-white/15 text-slate-200 flex items-center justify-center active:bg-amber-500 active:text-slate-950"
                          aria-label="Horn"
                          title="Car Horn"
                        >
                          <Bell className="w-4 h-4" />
                        </button>
                        {gameHud.showBoost && (
                          <button
                            type="button"
                            onPointerDown={() =>
                              engineRef.current?.setTouchDriveInput({ boost: true })
                            }
                            onPointerUp={() =>
                              engineRef.current?.setTouchDriveInput({ boost: false })
                            }
                            onPointerLeave={() =>
                              engineRef.current?.setTouchDriveInput({ boost: false })
                            }
                            className="w-11 h-11 rounded-xl bg-sky-500/90 text-slate-950 flex items-center justify-center active:bg-sky-400"
                            aria-label="Boost"
                          >
                            <Zap className="w-5 h-5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onPointerDown={() =>
                            engineRef.current?.setTouchDriveInput({ backward: true })
                          }
                          onPointerUp={() =>
                            engineRef.current?.setTouchDriveInput({ backward: false })
                          }
                          onPointerLeave={() =>
                            engineRef.current?.setTouchDriveInput({ backward: false })
                          }
                          className="w-11 h-11 rounded-xl bg-[#131822]/90 border border-white/15 text-slate-200 flex items-center justify-center active:bg-red-500 active:text-white"
                          aria-label="Brake or Reverse"
                        >
                          <ArrowDown className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onPointerDown={() =>
                            engineRef.current?.setTouchDriveInput({ forward: true })
                          }
                          onPointerUp={() =>
                            engineRef.current?.setTouchDriveInput({ forward: false })
                          }
                          onPointerLeave={() =>
                            engineRef.current?.setTouchDriveInput({ forward: false })
                          }
                          className="w-11 h-11 rounded-xl bg-amber-500/90 text-slate-950 font-bold flex items-center justify-center active:bg-amber-400"
                          aria-label="Gas"
                        >
                          <ArrowUp className="w-5 h-5" />
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Bottom-left Quick Clear / Focus in Edit mode when objects exist */}
              {mode === 'edit' && objects.length > 0 && (
                <div className="absolute bottom-3 left-3 z-10 flex items-center gap-1.5">
                  {selectedId && (
                    <button
                      type="button"
                      onClick={() => handleFocusObject(selectedId)}
                      className="h-7 px-2 rounded-lg bg-[#161922]/90 hover:bg-[#1e2432] border border-white/10 text-[11px] text-slate-300 flex items-center gap-1 cursor-pointer"
                      title="Focus selected object (F)"
                    >
                      <Crosshair className="w-3 h-3 text-amber-400" />
                      <span>Focus</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleClearScene()}
                    className="h-7 px-2 rounded-lg bg-[#161922]/90 hover:bg-red-500/20 border border-white/10 text-[11px] text-slate-400 hover:text-red-300 cursor-pointer"
                    title="Clear all objects in this project"
                  >
                    Clear
                  </button>
                </div>
              )}

              {statusNotice && (
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-xl bg-[#131822]/95 border border-amber-500/35 text-xs text-amber-200 whitespace-nowrap shadow-xl">
                  {statusNotice}
                </div>
              )}

              {isDraggingFile && (
                <div className="absolute inset-0 z-30 bg-[#0b0d12]/80 border-2 border-dashed border-amber-400 flex items-center justify-center pointer-events-none">
                  <div className="px-5 py-3 rounded-xl bg-[#141925] border border-white/15 text-center">
                    <p
                      className="text-sm font-semibold text-white"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Drop to land File #{nextFileNumber} squarely on surface
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      GLB · GLTF · OBJ · FBX · STL · PNG/JPG
                    </p>
                  </div>
                </div>
              )}

              {contextLost && (
                <div className="absolute inset-0 z-40 bg-[#0b0d12]/95 flex items-center justify-center">
                  <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-[#161b26] border border-white/10 text-xs text-slate-200">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    <span>Restoring 3D viewport…</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Separate 3D Cutter & Joiner Section (slides horizontally like swiping to another screen) */}
      <AnimatePresence>
        {mode === 'cutter' && (
          <motion.section
            key="mesh-cutter-section"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            className="fixed inset-0 z-40 bg-[#080d14] flex flex-col"
          >
            <MeshCutterStudio
              isLandscape={isLandscape}
              isDesktop={isDesktop}
              onBackToBuilder={() => handleSetMode('edit')}
              onSendToBuilder={async (file) => {
                handleSetMode('edit');
                await handleUploadFiles([file]);
                showToast('Added combined model to Builder floor!', 3200);
              }}
            />
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
