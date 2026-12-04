import {
  ChatThread,
  EnvironmentSettings,
  GameHudConfig,
  PersistedWorkspace,
  ProjectMeta,
  SceneObjectRecord,
  UploadedAssetFormat,
} from '../types/scene';

const DB_NAME = 'ApexGarage3D_ArchitectDB';
const DB_VERSION = 3;
const STORE_ASSETS = 'glb_assets';
const STORE_WORKSPACE = 'workspace_state';
const STORE_PROJECTS = 'projects_meta';
const WORKSPACE_KEY_LEGACY = 'current';
const ACTIVE_PROJECT_KEY = 'active_project_id';

export interface StoredAssetBlob {
  assetId: string;
  fileNumber: number;
  fileName: string;
  fileFormat?: UploadedAssetFormat;
  mimeType?: string;
  buffer: ArrayBuffer;
  createdAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ASSETS)) {
        db.createObjectStore(STORE_ASSETS, { keyPath: 'assetId' });
      }
      if (!db.objectStoreNames.contains(STORE_WORKSPACE)) {
        db.createObjectStore(STORE_WORKSPACE);
      }
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveAssetBlob(asset: StoredAssetBlob): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ASSETS, 'readwrite');
    tx.objectStore(STORE_ASSETS).put(asset);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to store asset'));
    };
  });
}

export async function getAssetBlob(assetId: string): Promise<StoredAssetBlob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ASSETS, 'readonly');
    const req = tx.objectStore(STORE_ASSETS).get(assetId);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as StoredAssetBlob | undefined) ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Failed to load asset'));
    };
  });
}

export async function deleteAssetBlob(assetId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ASSETS, 'readwrite');
    tx.objectStore(STORE_ASSETS).delete(assetId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to delete asset'));
    };
  });
}

export function createDefaultSceneObjects(): SceneObjectRecord[] {
  return [];
}

export function createDefaultGameHud(): GameHudConfig {
  return {
    enabled: false,
    steeringStyle: 'none',
    showPedals: false,
    showSpeedometer: false,
    showBoost: false,
  };
}

export function createDefaultEnvironment(): EnvironmentSettings {
  return {
    skyPreset: 'studio',
    sunIntensity: 2.2,
    showGrid: true,
    snapToGrid: false,
    gridSize: 0.5,
    floorLock: true,
  };
}

export function createDefaultThread(index = 1): ChatThread {
  return {
    id: `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: index === 1 ? 'Main Architect Chat' : `Chat ${index}`,
    method: 'agent',
    messages: [],
    updatedAt: Date.now(),
  };
}

export function createEmptyWorkspace(projectId: string, projectName: string): PersistedWorkspace {
  const thread = createDefaultThread(1);
  return {
    version: 3,
    projectId,
    projectName,
    versionNumber: 1,
    nextFileNumber: 1,
    objects: [],
    environment: createDefaultEnvironment(),
    gameHud: createDefaultGameHud(),
    chatThreads: [thread],
    activeChatId: thread.id,
    updatedAt: Date.now(),
  };
}

function projectWorkspaceKey(projectId: string): string {
  return `project:${projectId}`;
}

export async function listProjects(): Promise<ProjectMeta[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).getAll();
    req.onsuccess = () => {
      db.close();
      const items = (req.result as ProjectMeta[] | undefined) ?? [];
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(items);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Failed to list projects'));
    };
  });
}

export async function getActiveProjectId(): Promise<string | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_WORKSPACE, 'readonly');
    const req = tx.objectStore(STORE_WORKSPACE).get(ACTIVE_PROJECT_KEY);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as string | undefined) ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Failed to load active project id'));
    };
  });
}

export async function setActiveProjectId(projectId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_WORKSPACE, 'readwrite');
    tx.objectStore(STORE_WORKSPACE).put(projectId, ACTIVE_PROJECT_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to save active project id'));
    };
  });
}

export async function saveProjectWorkspace(workspace: PersistedWorkspace): Promise<void> {
  const db = await openDb();
  const meta: ProjectMeta = {
    id: workspace.projectId,
    name: workspace.projectName,
    versionNumber: workspace.versionNumber,
    createdAt: workspace.updatedAt,
    updatedAt: workspace.updatedAt,
    objectCount: workspace.objects.length,
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_WORKSPACE, STORE_PROJECTS], 'readwrite');
    const existingMetaReq = tx.objectStore(STORE_PROJECTS).get(workspace.projectId);
    existingMetaReq.onsuccess = () => {
      const oldMeta = existingMetaReq.result as ProjectMeta | undefined;
      if (oldMeta) {
        meta.createdAt = oldMeta.createdAt;
      }
      tx.objectStore(STORE_PROJECTS).put(meta);
    };
    tx.objectStore(STORE_WORKSPACE).put(workspace, projectWorkspaceKey(workspace.projectId));
    tx.objectStore(STORE_WORKSPACE).put(workspace.projectId, ACTIVE_PROJECT_KEY);

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to save project workspace'));
    };
  });
}

export async function loadProjectWorkspace(
  projectId: string,
): Promise<PersistedWorkspace | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_WORKSPACE, 'readonly');
    const req = tx.objectStore(STORE_WORKSPACE).get(projectWorkspaceKey(projectId));
    req.onsuccess = () => {
      db.close();
      resolve((req.result as PersistedWorkspace | undefined) ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Failed to load project workspace'));
    };
  });
}

// Initializes multi-project system and migrates any v2 workspace automatically so no user work is lost
export async function bootstrapActiveProject(): Promise<{
  workspace: PersistedWorkspace;
  projects: ProjectMeta[];
}> {
  let projects = await listProjects();
  let activeId = await getActiveProjectId();

  if (projects.length === 0) {
    // Check legacy v2 'current' key
    const db = await openDb();
    const legacy = await new Promise<PersistedWorkspace | null>((resolve) => {
      const tx = db.transaction(STORE_WORKSPACE, 'readonly');
      const req = tx.objectStore(STORE_WORKSPACE).get(WORKSPACE_KEY_LEGACY);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as PersistedWorkspace | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });

    const firstId = 'proj-starter';
    if (legacy && Array.isArray(legacy.objects)) {
      const thread = createDefaultThread(1);
      thread.messages = legacy.chatHistory ?? [];
      const migrated: PersistedWorkspace = {
        ...createEmptyWorkspace(firstId, 'Forge3D Starter File'),
        nextFileNumber: legacy.nextFileNumber ?? 1,
        objects: legacy.objects,
        environment: { ...createDefaultEnvironment(), ...(legacy.environment ?? {}) },
        gameHud: legacy.gameHud ?? createDefaultGameHud(),
        chatThreads: [thread],
        activeChatId: thread.id,
        updatedAt: legacy.updatedAt ?? Date.now(),
      };
      await saveProjectWorkspace(migrated);
      projects = await listProjects();
      return { workspace: migrated, projects };
    }

    const fresh = createEmptyWorkspace(firstId, 'Forge3D Starter File');
    await saveProjectWorkspace(fresh);
    projects = await listProjects();
    return { workspace: fresh, projects };
  }

  const targetId =
    activeId && projects.some((p) => p.id === activeId) ? activeId : projects[0].id;
  const loaded = await loadProjectWorkspace(targetId);
  if (loaded) {
    // Ensure chatThreads exists
    if (!Array.isArray(loaded.chatThreads) || loaded.chatThreads.length === 0) {
      const thread = createDefaultThread(1);
      thread.messages = loaded.chatHistory ?? [];
      loaded.chatThreads = [thread];
      loaded.activeChatId = thread.id;
    }
    return { workspace: loaded, projects };
  }

  const fallback = createEmptyWorkspace(targetId, projects[0].name);
  await saveProjectWorkspace(fallback);
  return { workspace: fallback, projects: await listProjects() };
}

export async function deleteProjectById(projectId: string): Promise<void> {
  const ws = await loadProjectWorkspace(projectId);
  const allProjects = await listProjects();
  const otherAssetIds = new Set<string>();

  for (const p of allProjects) {
    if (p.id === projectId) continue;
    const otherWs = await loadProjectWorkspace(p.id);
    otherWs?.objects.forEach((o) => {
      if (o.assetId) otherAssetIds.add(o.assetId);
    });
  }

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_WORKSPACE, STORE_PROJECTS, STORE_ASSETS], 'readwrite');
    tx.objectStore(STORE_WORKSPACE).delete(projectWorkspaceKey(projectId));
    tx.objectStore(STORE_PROJECTS).delete(projectId);
    ws?.objects.forEach((o) => {
      if (o.assetId && !otherAssetIds.has(o.assetId)) {
        tx.objectStore(STORE_ASSETS).delete(o.assetId);
      }
    });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to delete project'));
    };
  });
}

export async function clearProjectObjects(projectId: string): Promise<void> {
  const ws = await loadProjectWorkspace(projectId);
  if (!ws) return;
  const allProjects = await listProjects();
  const otherAssetIds = new Set<string>();
  for (const p of allProjects) {
    if (p.id === projectId) continue;
    const otherWs = await loadProjectWorkspace(p.id);
    otherWs?.objects.forEach((o) => {
      if (o.assetId) otherAssetIds.add(o.assetId);
    });
  }
  for (const obj of ws.objects) {
    if (obj.assetId && !otherAssetIds.has(obj.assetId)) {
      await deleteAssetBlob(obj.assetId);
    }
  }
}
