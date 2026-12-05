import { GoogleGenAI, Part, ThinkingLevel, Type } from '@google/genai';
import { Client } from '@gradio/client';

export interface ForgeBlueprint {
  category: 'car' | 'suv' | 'coupe' | 'truck' | 'house' | 'building' | 'prop';
  title: string;
  summary: string;
  styleMode: 'anime' | 'realistic';
  aggressionLevel: number; // 1..10
  colors: {
    primaryBody: string;
    secondaryTrim: string;
    accentGlow: string;
    interiorLeather: string;
    caliper: string;
    rimMetal: string;
  };
  dimensions: {
    length: number;
    width: number;
    height: number;
    rideHeight: number;
  };
  vehicleSpec: {
    bodyStyle: 'suv' | 'coupe' | 'sedan' | 'supercar' | 'truck';
    doorCount: 2 | 4;
    headlightStyle: 'slash_drl' | 'quad_led' | 'aggressive_halo';
    grilleStyle: 'panamericana' | 'honeycomb_wide' | 'cyber_slit';
    spoilerStyle: 'gt_wing' | 'ducktail' | 'roof_wing' | 'none';
    exhaustStyle: 'quad_round' | 'dual_titanium' | 'center_f1';
    wheelSpokes: number;
    hasWidebody: boolean;
    hasHoodScoop: boolean;
    hasSunroof: boolean;
  };
  houseSpec: {
    floors: 1 | 2;
    roofStyle: 'modern_flat' | 'gabled' | 'villa_terrace';
    hasGarage: boolean;
    hasBalcony: boolean;
    interiorTheme: 'modern_luxury' | 'anime_studio' | 'cozy_wood';
  };
  hfPrompt: string;
}

export interface GitHubCatalogItem {
  slug: string;
  name: string;
  category: string;
  categoryName: string;
  style: string;
  triangles: number;
  meshes: number;
  glbUrl: string;
  imageUrl?: string;
  description: string;
}

const GLB_ALLOWED_HOSTS = new Set([
  'cdn.mint.gg',
  'raw.githubusercontent.com',
  'objects.githubusercontent.com',
]);

const HF_ALLOWED_HOST_SUFFIXES = ['.hf.space', '.huggingface.co', 'huggingface.co'];

function isPrivateOrLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  if (
    /^10\.\d+\.\d+\.\d+$/.test(h) ||
    /^192\.168\.\d+\.\d+$/.test(h) ||
    /^169\.254\.\d+\.\d+$/.test(h) ||
    /^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/.test(h)
  ) {
    return true;
  }
  return false;
}

export function validateSafeGlbProxyUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (isPrivateOrLocalHostname(parsed.hostname)) return null;
    if (!GLB_ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed;
  } catch {
    return null;
  }
}

function validateSafeHfDownloadUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (isPrivateOrLocalHostname(host)) return null;
    const allowed = HF_ALLOWED_HOST_SUFFIXES.some(
      (s) => host === s || host.endsWith(s),
    );
    return allowed ? parsed : null;
  } catch {
    return null;
  }
}

function sanitizeHex(val: unknown, fallback: string): string {
  if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.min(max, Math.max(min, val));
  }
  return fallback;
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizeBlueprint(
  raw: Record<string, unknown>,
  styleMode: 'anime' | 'realistic',
): ForgeBlueprint {
  const rawCat = String(raw.category ?? 'suv').toLowerCase();
  const validCats = new Set([
    'car',
    'suv',
    'coupe',
    'truck',
    'house',
    'building',
    'prop',
  ]);
  const category = (validCats.has(rawCat) ? rawCat : 'suv') as ForgeBlueprint['category'];

  const colorsRaw = (raw.colors ?? {}) as Record<string, unknown>;
  const dimsRaw = (raw.dimensions ?? {}) as Record<string, unknown>;
  const vehRaw = (raw.vehicleSpec ?? {}) as Record<string, unknown>;
  const houseRaw = (raw.houseSpec ?? {}) as Record<string, unknown>;

  const bodyStyles = new Set(['suv', 'coupe', 'sedan', 'supercar', 'truck']);
  const rawBody = String(vehRaw.bodyStyle ?? (category === 'suv' ? 'suv' : category === 'truck' ? 'truck' : 'coupe')).toLowerCase();
  const bodyStyle = (bodyStyles.has(rawBody) ? rawBody : 'suv') as ForgeBlueprint['vehicleSpec']['bodyStyle'];

  const isHouse = category === 'house' || category === 'building';

  return {
    category,
    title:
      typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim().slice(0, 60)
        : isHouse
          ? 'Anime Luxury Villa'
          : 'Anime Widebody GT',
    summary:
      typeof raw.summary === 'string' && raw.summary.trim()
        ? raw.summary.trim()
        : 'Forged complete 360-degree animated model with openable doors, interior & mechanical details.',
    styleMode,
    aggressionLevel: Math.round(clampNum(raw.aggressionLevel, 1, 10, 8)),
    colors: {
      primaryBody: sanitizeHex(colorsRaw.primaryBody, '#e11d48'),
      secondaryTrim: sanitizeHex(colorsRaw.secondaryTrim, '#111827'),
      accentGlow: sanitizeHex(colorsRaw.accentGlow, '#22d3ee'),
      interiorLeather: sanitizeHex(colorsRaw.interiorLeather, '#7f1d1d'),
      caliper: sanitizeHex(colorsRaw.caliper, '#ef4444'),
      rimMetal: sanitizeHex(colorsRaw.rimMetal, '#cbd5e1'),
    },
    dimensions: {
      length: clampNum(dimsRaw.length, 2.2, 18, isHouse ? 9.2 : 4.75),
      width: clampNum(dimsRaw.width, 1.4, 16, isHouse ? 8.0 : 2.12),
      height: clampNum(dimsRaw.height, 1.0, 14, isHouse ? 5.6 : bodyStyle === 'suv' ? 1.72 : 1.32),
      rideHeight: clampNum(dimsRaw.rideHeight, 0.08, 0.45, bodyStyle === 'suv' ? 0.24 : 0.14),
    },
    vehicleSpec: {
      bodyStyle,
      doorCount: Number(vehRaw.doorCount) === 2 ? 2 : 4,
      headlightStyle: (['slash_drl', 'quad_led', 'aggressive_halo'].includes(
        String(vehRaw.headlightStyle),
      )
        ? String(vehRaw.headlightStyle)
        : 'slash_drl') as ForgeBlueprint['vehicleSpec']['headlightStyle'],
      grilleStyle: (['panamericana', 'honeycomb_wide', 'cyber_slit'].includes(
        String(vehRaw.grilleStyle),
      )
        ? String(vehRaw.grilleStyle)
        : 'panamericana') as ForgeBlueprint['vehicleSpec']['grilleStyle'],
      spoilerStyle: (['gt_wing', 'ducktail', 'roof_wing', 'none'].includes(
        String(vehRaw.spoilerStyle),
      )
        ? String(vehRaw.spoilerStyle)
        : bodyStyle === 'suv'
          ? 'roof_wing'
          : 'gt_wing') as ForgeBlueprint['vehicleSpec']['spoilerStyle'],
      exhaustStyle: (['quad_round', 'dual_titanium', 'center_f1'].includes(
        String(vehRaw.exhaustStyle),
      )
        ? String(vehRaw.exhaustStyle)
        : 'quad_round') as ForgeBlueprint['vehicleSpec']['exhaustStyle'],
      wheelSpokes: Math.round(clampNum(vehRaw.wheelSpokes, 5, 10, 6)),
      hasWidebody: vehRaw.hasWidebody !== false,
      hasHoodScoop: vehRaw.hasHoodScoop !== false,
      hasSunroof: vehRaw.hasSunroof !== false,
    },
    houseSpec: {
      floors: Number(houseRaw.floors) === 1 ? 1 : 2,
      roofStyle: (['modern_flat', 'gabled', 'villa_terrace'].includes(
        String(houseRaw.roofStyle),
      )
        ? String(houseRaw.roofStyle)
        : 'villa_terrace') as ForgeBlueprint['houseSpec']['roofStyle'],
      hasGarage: houseRaw.hasGarage !== false,
      hasBalcony: houseRaw.hasBalcony !== false,
      interiorTheme: (['modern_luxury', 'anime_studio', 'cozy_wood'].includes(
        String(houseRaw.interiorTheme),
      )
        ? String(houseRaw.interiorTheme)
        : 'modern_luxury') as ForgeBlueprint['houseSpec']['interiorTheme'],
    },
    hfPrompt:
      typeof raw.hfPrompt === 'string' && raw.hfPrompt.trim()
        ? raw.hfPrompt.trim()
        : 'Aggressive anime widebody SUV with sporty wheels and dramatic vents',
  };
}

export async function handleForgeBlueprintRequest(body: unknown): Promise<{
  status: number;
  payload: Record<string, unknown>;
}> {
  const ai = createGeminiClient();
  if (!ai) {
    return {
      status: 500,
      payload: { error: 'GEMINI_API_KEY is not configured on the server.' },
    };
  }

  const req = (body ?? {}) as {
    prompt?: string;
    styleMode?: 'anime' | 'realistic';
    image?: { mimeType?: string; data?: string };
  };

  const promptText = String(req.prompt ?? '').trim();
  const styleMode: 'anime' | 'realistic' =
    req.styleMode === 'realistic' ? 'realistic' : 'anime';

  const parts: Part[] = [];
  if (req.image?.data && typeof req.image.data === 'string') {
    const cleanB64 = req.image.data.replace(/^data:image\/\w+;base64,/, '');
    if (cleanB64.length > 20) {
      parts.push({
        inlineData: {
          mimeType: req.image.mimeType || 'image/jpeg',
          data: cleanB64,
        },
      });
    }
  }

  const systemInstruction = [
    'You are the Stage-1 Gemini 3D Master Blueprint Architect.',
    'When the user uploads a photo (e.g., of a Mercedes GLE SUV, sports car, truck, or modern house) or describes an object:',
    '1. Extract exact colors, body stance, vehicle silhouette (suv/coupe/sedan/supercar/truck) or house architecture.',
    '2. Even if the photo only shows the front or one side, intelligently complete the unseen rear, widebody fenders, rear diffuser, quad exhausts, spoiler, full interior seats/dashboard/steering, and twin-turbo engine bay with spinning cooling fans (or house interior rooms).',
    `3. Style mode requested: "${styleMode}". When aggressive or anime is desired, push aggressionLevel high (8-10), widen fenders, add aero vents, and choose striking caliper/accent glow colors.`,
    '4. Output strictly JSON matching the schema.',
  ].join('\n');

  parts.push({
    text:
      promptText ||
      (req.image?.data
        ? `Analyze this uploaded image and forge an aggressive ${styleMode} 3D rigged blueprint completing the entire 360 body, interior, engine & animated parts.`
        : `Forge an aggressive ${styleMode} widebody sports SUV blueprint with openable doors, bonnet, boot, spinning engine fans & full interior.`),
  });

  const schema = {
    type: Type.OBJECT,
    properties: {
      category: { type: Type.STRING, description: 'car | suv | coupe | truck | house | building | prop' },
      title: { type: Type.STRING },
      summary: { type: Type.STRING },
      aggressionLevel: { type: Type.INTEGER },
      colors: {
        type: Type.OBJECT,
        properties: {
          primaryBody: { type: Type.STRING },
          secondaryTrim: { type: Type.STRING },
          accentGlow: { type: Type.STRING },
          interiorLeather: { type: Type.STRING },
          caliper: { type: Type.STRING },
          rimMetal: { type: Type.STRING },
        },
      },
      dimensions: {
        type: Type.OBJECT,
        properties: {
          length: { type: Type.NUMBER },
          width: { type: Type.NUMBER },
          height: { type: Type.NUMBER },
          rideHeight: { type: Type.NUMBER },
        },
      },
      vehicleSpec: {
        type: Type.OBJECT,
        properties: {
          bodyStyle: { type: Type.STRING },
          doorCount: { type: Type.INTEGER },
          headlightStyle: { type: Type.STRING },
          grilleStyle: { type: Type.STRING },
          spoilerStyle: { type: Type.STRING },
          exhaustStyle: { type: Type.STRING },
          wheelSpokes: { type: Type.INTEGER },
          hasWidebody: { type: Type.BOOLEAN },
          hasHoodScoop: { type: Type.BOOLEAN },
          hasSunroof: { type: Type.BOOLEAN },
        },
      },
      houseSpec: {
        type: Type.OBJECT,
        properties: {
          floors: { type: Type.INTEGER },
          roofStyle: { type: Type.STRING },
          hasGarage: { type: Type.BOOLEAN },
          hasBalcony: { type: Type.BOOLEAN },
          interiorTheme: { type: Type.STRING },
        },
      },
      hfPrompt: { type: Type.STRING },
    },
    required: ['category', 'title', 'summary', 'colors', 'dimensions'],
  };

  const callModel = async (model: string) =>
    ai.models.generateContent({
      model,
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: schema,
        abortSignal: AbortSignal.timeout(18000),
        ...(model === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
      },
    });

  try {
    let response;
    try {
      response = await callModel('gemini-4-hydrogen');
    } catch {
      response = await callModel('gemini-3.1-flash-lite');
    }

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
    const blueprint = normalizeBlueprint(parsed, styleMode);

    return {
      status: 200,
      payload: {
        ok: true,
        blueprint,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini blueprint generation failed.';
    return {
      status: 500,
      payload: { error: msg },
    };
  }
}

export async function handlePhotoToMeshRequest(body: unknown): Promise<{
  status: number;
  payload: Record<string, unknown>;
}> {
  const req = (body ?? {}) as {
    image?: { mimeType?: string; data?: string };
    caption?: string;
    textured?: boolean;
  };

  if (!req.image?.data) {
    return {
      status: 400,
      payload: { ok: false, error: 'Please upload a reference photo first.' },
    };
  }

  const cleanB64 = req.image.data.replace(/^data:image\/\w+;base64,/, '');
  const imgBuf = Buffer.from(cleanB64, 'base64');
  if (imgBuf.length < 32 || imgBuf.length > 10 * 1024 * 1024) {
    return {
      status: 400,
      payload: { ok: false, error: 'Image size must be under 10MB.' },
    };
  }

  const mimeType = req.image.mimeType || 'image/jpeg';
  const imgBlob = new Blob([imgBuf], { type: mimeType });
  const hfToken = process.env.HF_TOKEN?.trim();

  try {
    const client = await Promise.race([
      Client.connect(
        'Tencent/Hunyuan3D-2',
        hfToken && hfToken.startsWith('hf_')
          ? { token: hfToken as `hf_${string}` }
          : undefined,
      ),
      new Promise<never>((_, rej) =>
        setTimeout(() => rej(new Error('Public 3D queue connection timed out.')), 12000),
      ),
    ]);

    const endpoint = req.textured ? '/generation_all' : '/shape_generation';
    const result = await Promise.race([
      client.predict(endpoint, {
        caption: String(req.caption ?? '').slice(0, 200),
        image: imgBlob,
        steps: 20,
        guidance_scale: 5.5,
        seed: Math.floor(Math.random() * 10000),
        octree_resolution: 200,
        check_box_rembg: true,
        num_chunks: 8000,
        randomize_seed: true,
      }),
      new Promise<never>((_, rej) =>
        setTimeout(
          () => rej(new Error('Free public 3D GPU queue is currently busy or timed out.')),
          38000,
        ),
      ),
    ]);

    const dataArr = Array.isArray((result as { data?: unknown[] }).data)
      ? (result as { data: unknown[] }).data
      : [];

    let remoteUrl: string | null = null;
    for (const item of dataArr) {
      if (typeof item === 'string' && item.startsWith('https://')) {
        remoteUrl = item;
        break;
      }
      if (item && typeof item === 'object') {
        const obj = item as { url?: string; path?: string; value?: { url?: string } };
        const candidate = obj.url || obj.value?.url;
        if (typeof candidate === 'string' && candidate.startsWith('https://')) {
          remoteUrl = candidate;
          break;
        }
      }
    }

    if (!remoteUrl) {
      return {
        status: 200,
        payload: {
          ok: false,
          busy: true,
          error:
            'Public Hugging Face 3D generator did not return a mesh file (free daily GPU queue may be full). Your Rigged Anime Forge GLB is ready instead!',
        },
      };
    }

    const safeUrl = validateSafeHfDownloadUrl(remoteUrl);
    if (!safeUrl) {
      return {
        status: 200,
        payload: {
          ok: false,
          busy: true,
          error: 'Returned 3D file host was not in the verified Hugging Face allowlist.',
        },
      };
    }

    const dl = await fetch(safeUrl.toString(), {
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    });
    if (!dl.ok) {
      throw new Error(`Failed downloading generated mesh (${dl.status}).`);
    }

    const meshArrayBuf = await dl.arrayBuffer();
    if (meshArrayBuf.byteLength > 45 * 1024 * 1024) {
      throw new Error('Generated mesh exceeds 45MB limit.');
    }

    return {
      status: 200,
      payload: {
        ok: true,
        sourceSpace: 'Tencent/Hunyuan3D-2',
        filename: `hf-mesh-${Date.now().toString(36)}.glb`,
        base64Glb: Buffer.from(meshArrayBuf).toString('base64'),
      },
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err ?? 'HF Space unavailable');
    return {
      status: 200,
      payload: {
        ok: false,
        busy: true,
        error: `Free online 3D GPU queue notice: ${rawMsg}. Use Rigged Anime Forge for instant animated GLBs anytime.`,
      },
    };
  }
}

let cachedCatalog: { fetchedAt: number; items: GitHubCatalogItem[] } | null = null;
const CATALOG_TTL_MS = 6 * 60 * 60 * 1000;

const FALLBACK_GITHUB_ITEMS: GitHubCatalogItem[] = [
  {
    slug: 'khronos-toy-car',
    name: 'Classic Toy Car (Khronos)',
    category: 'cars',
    categoryName: 'Cars and vehicles',
    style: 'realistic',
    triangles: 14000,
    meshes: 4,
    glbUrl:
      'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/ToyCar/glTF-Binary/ToyCar.glb',
    description: 'Detailed open-source CC0 car model from Khronos GitHub repository.',
  },
  {
    slug: 'khronos-milk-truck',
    name: 'Retro Milk Truck (Animated Wheels)',
    category: 'cars',
    categoryName: 'Cars and vehicles',
    style: 'stylized',
    triangles: 4200,
    meshes: 3,
    glbUrl:
      'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CesiumMilkTruck/glTF-Binary/CesiumMilkTruck.glb',
    description: 'Open-source animated truck with spinning wheels.',
  },
  {
    slug: 'khronos-damaged-helmet',
    name: 'Sci-Fi Damaged Helmet',
    category: 'sci-fi',
    categoryName: 'Sci-Fi',
    style: 'realistic',
    triangles: 15400,
    meshes: 1,
    glbUrl:
      'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/DamagedHelmet/glTF-Binary/DamagedHelmet.glb',
    description: 'High-detail PBR sci-fi helmet GLB.',
  },
];

async function getCatalogItems(): Promise<GitHubCatalogItem[]> {
  if (cachedCatalog && Date.now() - cachedCatalog.fetchedAt < CATALOG_TTL_MS) {
    return cachedCatalog.items;
  }

  try {
    const res = await fetch(
      'https://raw.githubusercontent.com/mintdotgg/free-3d-models/main/catalog.json',
      { signal: AbortSignal.timeout(12000) },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = (await res.json()) as Record<string, unknown>[];

    const parsed: GitHubCatalogItem[] = [];
    for (const item of raw) {
      if (typeof item.glbUrl !== 'string' || typeof item.name !== 'string') continue;
      if (!validateSafeGlbProxyUrl(item.glbUrl)) continue;
      parsed.push({
        slug: String(item.slug ?? item.name),
        name: String(item.name),
        category: String(item.category ?? 'misc'),
        categoryName: String(item.categoryName ?? item.category ?? 'Misc'),
        style: String(item.style ?? 'realistic'),
        triangles: Number(item.triangles ?? 0),
        meshes: Number(item.meshes ?? 1),
        glbUrl: item.glbUrl,
        imageUrl: typeof item.imageUrl === 'string' ? item.imageUrl : undefined,
        description: String(item.description ?? ''),
      });
    }

    const merged = [...FALLBACK_GITHUB_ITEMS, ...parsed];
    cachedCatalog = { fetchedAt: Date.now(), items: merged };
    return merged;
  } catch {
    return cachedCatalog?.items ?? FALLBACK_GITHUB_ITEMS;
  }
}

export async function handleGitHubCatalogRequest(
  categoryParam: string,
  queryParam: string,
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const all = await getCatalogItems();
  const cat = categoryParam.trim().toLowerCase();
  const q = queryParam.trim().toLowerCase();

  const categoryCounts: Record<string, number> = {};
  for (const item of all) {
    categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
  }

  const filtered = all.filter((item) => {
    if (cat && cat !== 'all' && item.category.toLowerCase() !== cat) {
      return false;
    }
    if (q) {
      const hay = `${item.name} ${item.categoryName} ${item.description}`.toLowerCase();
      return hay.includes(q);
    }
    return true;
  });

  return {
    status: 200,
    payload: {
      ok: true,
      total: filtered.length,
      totalCatalog: all.length,
      categories: categoryCounts,
      items: filtered.slice(0, 48),
    },
  };
}

export async function proxySafeGlbDownload(rawUrl: string): Promise<{
  ok: boolean;
  status: number;
  buffer?: Buffer;
  error?: string;
}> {
  const safeUrl = validateSafeGlbProxyUrl(rawUrl);
  if (!safeUrl) {
    return {
      ok: false,
      status: 400,
      error: 'URL is not an allowed HTTPS open-source GLB host.',
    };
  }

  try {
    const res = await fetch(safeUrl.toString(), {
      redirect: 'error',
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) {
      return {
        ok: false,
        status: 502,
        error: `Upstream model CDN returned ${res.status}.`,
      };
    }
    const arr = await res.arrayBuffer();
    if (arr.byteLength > 50 * 1024 * 1024) {
      return {
        ok: false,
        status: 413,
        error: 'Remote GLB exceeds 50MB limit.',
      };
    }
    return {
      ok: true,
      status: 200,
      buffer: Buffer.from(arr),
    };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : 'Failed fetching remote GLB.',
    };
  }
}
