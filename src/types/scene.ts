export type TransformTool = 'hand' | 'move' | 'rotate' | 'scale';
export type EditorMode = 'edit' | 'play' | 'code' | 'cutter';
export type SkyPreset = 'studio' | 'daylight' | 'sunset' | 'night';
export type CameraPreset = 'hero' | 'top' | 'front' | 'side' | 'rear';
export type CameraTrackMode = 'off' | 'chase' | 'side' | 'top' | 'orbit';
export type LeftSidebarTab = 'agent' | 'objects' | 'assets';
export type AgentMethod = 'agent' | 'script' | 'ask';
export type AiModelChoice = 'hydrogen' | 'lite';

export type PrimitiveType =
  | 'car'
  | 'suv'
  | 'truck'
  | 'motorcycle'
  | 'robot'
  | 'drone'
  | 'oak_tree'
  | 'maple_tree'
  | 'palm_tree'
  | 'cypress_tree'
  | 'bush'
  | 'potted_plant'
  | 'tree'
  | 'rock'
  | 'floor_lamp'
  | 'desk_lamp'
  | 'chandelier'
  | 'wall_sconce'
  | 'street_lamp'
  | 'flood_light'
  | 'point_light'
  | 'armchair'
  | 'dining_chair'
  | 'office_chair'
  | 'sofa'
  | 'coffee_table'
  | 'dining_table'
  | 'desk'
  | 'bookshelf'
  | 'bed'
  | 'house'
  | 'building'
  | 'garage'
  | 'fountain'
  | 'bench'
  | 'traffic_light'
  | 'fence'
  | 'road'
  | 'road_curve'
  | 'ramp'
  | 'gate'
  | 'cone'
  | 'cube'
  | 'sphere'
  | 'cylinder';

export type UploadedAssetFormat = 'glb' | 'gltf' | 'obj' | 'fbx' | 'stl' | 'image';
export type ObjectKind = 'glb' | 'primitive' | 'light';
export type ObjectRole = 'drivable' | 'static' | 'track';

export type ScriptPreset =
  | 'none'
  | 'patrol_loop'
  | 'circle_orbit'
  | 'hover_bob'
  | 'turntable'
  | 'follow_target'
  | 'custom_code';

export type SoundProfile =
  | 'none'
  | 'sports_engine'
  | 'muscle_v8'
  | 'ev_hum'
  | 'drone_rotor'
  | 'robot_servo'
  | 'ambient_wind';

export interface ObjectScriptConfig {
  enabled: boolean;
  preset: ScriptPreset;
  scriptCode?: string;
  speed: number;
  radius: number;
  followFileNumber?: number;
  soundProfile: SoundProfile;
}

export interface VariantConfig {
  secondaryColor?: string;
  lightColor?: string;
  foliageStyle?: 'oak' | 'autumn' | 'olive' | 'palm' | 'sakura';
}

export interface SceneObjectRecord {
  id: string;
  name: string;
  kind: ObjectKind;
  fileNumber?: number;
  assetId?: string;
  fileName?: string;
  fileFormat?: UploadedAssetFormat;
  primitiveType?: PrimitiveType;
  position: [number, number, number];
  rotation: [number, number, number]; // degrees
  scale: [number, number, number];
  dimensions?: [number, number, number];
  color: string;
  metalness: number;
  roughness: number;
  useOriginalMaterial: boolean;
  variantConfig?: VariantConfig;
  role: ObjectRole;
  visible: boolean;
  castShadow: boolean;
  script?: ObjectScriptConfig;
}

export interface EnvironmentSettings {
  skyPreset: SkyPreset;
  sunIntensity: number;
  showGrid: boolean;
  snapToGrid: boolean;
  gridSize: number;
  floorLock: boolean;
}

export interface GameHudConfig {
  enabled: boolean;
  targetFileNumber?: number;
  targetObjectId?: string;
  steeringStyle: 'none' | 'wheel' | 'buttons';
  showPedals: boolean;
  showSpeedometer: boolean;
  showBoost: boolean;
}

export interface ChatSourceLink {
  title: string;
  uri: string;
}

export interface ChatImageAttachment {
  mimeType: string;
  data: string; // base64 without prefix
  previewUrl: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imageUrls?: string[];
  actions?: string[];
  sources?: ChatSourceLink[];
  timestamp: number;
}

export interface ChatThread {
  id: string;
  title: string;
  method: AgentMethod;
  messages: ChatMessage[];
  updatedAt: number;
}

export interface ProjectMeta {
  id: string;
  name: string;
  versionNumber: number;
  createdAt: number;
  updatedAt: number;
  objectCount: number;
}

export interface PersistedWorkspace {
  version: number;
  projectId: string;
  projectName: string;
  versionNumber: number;
  nextFileNumber: number;
  objects: SceneObjectRecord[];
  environment: EnvironmentSettings;
  gameHud?: GameHudConfig;
  chatThreads: ChatThread[];
  activeChatId: string;
  chatHistory?: ChatMessage[];
  updatedAt: number;
}

export interface ScreenLabelProjection {
  id: string;
  fileNumber: number;
  name: string;
  x: number;
  y: number;
  visible: boolean;
}

export interface GeminiSceneAction {
  name: string;
  args: Record<string, unknown>;
}
