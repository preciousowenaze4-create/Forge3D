import { GoogleGenAI, Part, ThinkingLevel, Type } from '@google/genai';
import { Client } from '@gradio/client';
import type {
  ForgeBlueprint,
  ForgeCategory,
  ForgePartMotion,
  ForgePartShape,
  ForgePartSpec,
  GitHubCatalogItem,
} from '../src/types/forge.js';

export type { ForgeBlueprint, ForgePartSpec, GitHubCatalogItem };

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
    const host = parsed.hostname.toLowerCase();
    if (GLB_ALLOWED_HOSTS.has(host)) return parsed;
    if (HF_ALLOWED_HOST_SUFFIXES.some((s) => host === s || host.endsWith(s))) {
      return parsed;
    }
    return null;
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

const VALID_SHAPES = new Set<ForgePartShape>([
  'box',
  'rounded_box',
  'cylinder',
  'sphere',
  'capsule',
  'cone',
  'torus',
  'extrude',
]);

const VALID_MOTIONS = new Set<ForgePartMotion>([
  'none',
  'spin_x',
  'spin_y',
  'spin_z',
  'swing_door',
  'swing_lid',
  'bob',
]);

function normalizeCustomParts(rawParts: unknown): ForgePartSpec[] {
  if (!Array.isArray(rawParts)) return [];
  const out: ForgePartSpec[] = [];
  for (let i = 0; i < Math.min(48, rawParts.length); i += 1) {
    const p = (rawParts[i] ?? {}) as Record<string, unknown>;
    const rawShape = String(p.shape ?? 'rounded_box').toLowerCase() as ForgePartShape;
    const shape: ForgePartShape = VALID_SHAPES.has(rawShape) ? rawShape : 'rounded_box';

    const posArr = Array.isArray(p.position) ? p.position : [0, 0.5, 0];
    const rotArr = Array.isArray(p.rotationDeg) ? p.rotationDeg : [0, 0, 0];
    const sclArr = Array.isArray(p.scale) ? p.scale : [0.4, 0.4, 0.4];
    const matRaw = (p.material ?? {}) as Record<string, unknown>;

    let profile2d: [number, number][] | undefined;
    if (Array.isArray(p.profile2d) && p.profile2d.length >= 3) {
      const cleaned: [number, number][] = [];
      for (const pt of p.profile2d.slice(0, 24)) {
        if (Array.isArray(pt) && pt.length >= 2) {
          cleaned.push([
            clampNum(Number(pt[0]), -12, 12, 0),
            clampNum(Number(pt[1]), -12, 12, 0),
          ]);
        }
      }
      if (cleaned.length >= 3) profile2d = cleaned;
    }

    const rawMotion = String(p.motion ?? 'none').toLowerCase() as ForgePartMotion;
    const motion: ForgePartMotion = VALID_MOTIONS.has(rawMotion) ? rawMotion : 'none';

    out.push({
      id:
        typeof p.id === 'string' && p.id.trim()
          ? p.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32)
          : `part_${i + 1}`,
      name:
        typeof p.name === 'string' && p.name.trim()
          ? p.name.trim().slice(0, 40)
          : `Part ${i + 1}`,
      parentId:
        typeof p.parentId === 'string' && p.parentId.trim()
          ? p.parentId.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32)
          : undefined,
      shape,
      position: [
        clampNum(Number(posArr[0]), -20, 20, 0),
        clampNum(Number(posArr[1]), -20, 20, 0.5),
        clampNum(Number(posArr[2]), -20, 20, 0),
      ],
      rotationDeg: [
        clampNum(Number(rotArr[0]), -360, 360, 0),
        clampNum(Number(rotArr[1]), -360, 360, 0),
        clampNum(Number(rotArr[2]), -360, 360, 0),
      ],
      scale: [
        clampNum(Number(sclArr[0]), 0.02, 24, 0.4),
        clampNum(Number(sclArr[1]), 0.02, 24, 0.4),
        clampNum(Number(sclArr[2]), 0.02, 24, 0.4),
      ],
      profile2d,
      material: {
        color: sanitizeHex(matRaw.color, '#94a3b8'),
        metalness: clampNum(Number(matRaw.metalness), 0, 1, 0.25),
        roughness: clampNum(Number(matRaw.roughness), 0.04, 1, 0.45),
        emissive: matRaw.emissive ? sanitizeHex(matRaw.emissive, '#000000') : undefined,
        emissiveIntensity: clampNum(Number(matRaw.emissiveIntensity), 0, 5, 0),
        opacity: clampNum(Number(matRaw.opacity), 0.1, 1, 1),
      },
      motion,
    });
  }
  return out;
}

function normalizeBlueprint(
  raw: Record<string, unknown>,
  styleMode: 'realistic' | 'anime',
): ForgeBlueprint {
  const rawCat = String(raw.category ?? 'custom').toLowerCase();
  const validCats = new Set<ForgeCategory>([
    'car',
    'suv',
    'coupe',
    'truck',
    'house',
    'building',
    'human',
    'custom',
  ]);
  const mappedCat =
    rawCat === 'person' || rawCat === 'character' || rawCat === 'man' || rawCat === 'woman'
      ? 'human'
      : rawCat === 'prop' || rawCat === 'object'
        ? 'custom'
        : rawCat;
  const category = (validCats.has(mappedCat as ForgeCategory)
    ? mappedCat
    : 'custom') as ForgeCategory;

  const colorsRaw = (raw.colors ?? {}) as Record<string, unknown>;
  const dimsRaw = (raw.dimensions ?? {}) as Record<string, unknown>;
  const vehRaw = (raw.vehicleSpec ?? {}) as Record<string, unknown>;
  const houseRaw = (raw.houseSpec ?? {}) as Record<string, unknown>;
  const humanRaw = (raw.humanSpec ?? {}) as Record<string, unknown>;

  const bodyStyles = new Set(['suv', 'coupe', 'sedan', 'supercar', 'truck']);
  const rawBody = String(
    vehRaw.bodyStyle ?? (category === 'suv' ? 'suv' : category === 'truck' ? 'truck' : 'coupe'),
  ).toLowerCase();
  const bodyStyle = (bodyStyles.has(rawBody) ? rawBody : 'suv') as ForgeBlueprint['vehicleSpec']['bodyStyle'];

  const isHouse = category === 'house' || category === 'building';
  const isHuman = category === 'human';

  const defaultTitle = isHouse
    ? 'Modern Architectural Villa'
    : isHuman
      ? 'Articulated Human Figure'
      : category === 'custom'
        ? 'Custom Precision 3D Asset'
        : 'Sports Widebody GT';

  return {
    category,
    title:
      typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim().slice(0, 64)
        : defaultTitle,
    summary:
      typeof raw.summary === 'string' && raw.summary.trim()
        ? raw.summary.trim()
        : 'Constructed full 360-degree 3D model with realistic materials and interactive movable parts.',
    styleMode,
    aggressionLevel: Math.round(clampNum(raw.aggressionLevel, 1, 10, 6)),
    colors: {
      primaryBody: sanitizeHex(colorsRaw.primaryBody, '#1f2937'),
      secondaryTrim: sanitizeHex(colorsRaw.secondaryTrim, '#0f172a'),
      accentGlow: sanitizeHex(colorsRaw.accentGlow, '#38bdf8'),
      interiorLeather: sanitizeHex(colorsRaw.interiorLeather, '#451a03'),
      caliper: sanitizeHex(colorsRaw.caliper, '#dc2626'),
      rimMetal: sanitizeHex(colorsRaw.rimMetal, '#cbd5e1'),
    },
    dimensions: {
      length: clampNum(dimsRaw.length, 0.3, 18, isHouse ? 9.2 : isHuman ? 0.55 : 4.78),
      width: clampNum(dimsRaw.width, 0.3, 16, isHouse ? 8.0 : isHuman ? 0.65 : 2.08),
      height: clampNum(
        dimsRaw.height,
        0.3,
        14,
        isHouse ? 5.8 : isHuman ? 1.78 : bodyStyle === 'suv' ? 1.72 : 1.32,
      ),
      rideHeight: clampNum(dimsRaw.rideHeight, 0, 0.6, bodyStyle === 'suv' ? 0.24 : 0.14),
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
      hasWidebody: Boolean(vehRaw.hasWidebody),
      hasHoodScoop: Boolean(vehRaw.hasHoodScoop),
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
    humanSpec: {
      buildType: (['athletic', 'slim', 'heavy', 'armored'].includes(String(humanRaw.buildType))
        ? String(humanRaw.buildType)
        : 'athletic') as ForgeBlueprint['humanSpec']['buildType'],
      height: clampNum(humanRaw.height, 1.2, 2.5, 1.78),
      hairStyle: (['short', 'long', 'fade', 'helmet', 'cap', 'none'].includes(
        String(humanRaw.hairStyle),
      )
        ? String(humanRaw.hairStyle)
        : 'fade') as ForgeBlueprint['humanSpec']['hairStyle'],
      outfitStyle: (['streetwear', 'suit', 'tactical', 'sportswear', 'casual'].includes(
        String(humanRaw.outfitStyle),
      )
        ? String(humanRaw.outfitStyle)
        : 'streetwear') as ForgeBlueprint['humanSpec']['outfitStyle'],
      skinTone: sanitizeHex(humanRaw.skinTone, '#c68642'),
      hairColor: sanitizeHex(humanRaw.hairColor, '#1c1917'),
      shirtColor: sanitizeHex(humanRaw.shirtColor, sanitizeHex(colorsRaw.primaryBody, '#1e293b')),
      pantsColor: sanitizeHex(humanRaw.pantsColor, '#111827'),
      shoesColor: sanitizeHex(humanRaw.shoesColor, '#f8fafc'),
      hasJacket: Boolean(humanRaw.hasJacket),
      hasGlasses: Boolean(humanRaw.hasGlasses),
      hasBackpack: Boolean(humanRaw.hasBackpack),
    },
    customParts: normalizeCustomParts(raw.customParts),
    hfPrompt:
      typeof raw.hfPrompt === 'string' && raw.hfPrompt.trim()
        ? raw.hfPrompt.trim()
        : 'Highly detailed realistic 3D studio model with accurate proportions',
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
    styleMode?: 'realistic' | 'anime';
    image?: { mimeType?: string; data?: string };
    currentBlueprint?: ForgeBlueprint;
  };

  const promptText = String(req.prompt ?? '').trim();
  const styleMode: 'realistic' | 'anime' =
    req.styleMode === 'anime' ? 'anime' : 'realistic';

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
    'You are the Universal 3D Reconstruction & CAD Blueprint Architect.',
    'Carefully inspect the uploaded photo (and/or user prompt) and sample REAL-LIFE EXACT HEX COLORS directly from the photo pixels:',
    '- primaryBody: exact real-life paint/surface hex of the main object (never bright neon cartoon colors unless visible in photo!).',
    '- secondaryTrim: exact grille, bumper trim, window surround, or dark structural accent hex.',
    '- accentGlow: exact headlight/LED accent hex (e.g. crisp ice white #f8fafc or warm amber #fef3c7 for car headlights, NOT cyan/neon unless visible).',
    '- caliper: exact brake caliper or secondary metallic highlight hex.',
    '- rimMetal: exact alloy rim/chrome metal hex (#d4d4d8 for silver, #27272a for gloss black, #cbd5e1 for brushed aluminum).',
    '- NEVER turn non-car objects into cars! Classify accurately:',
    '  1. "car" | "suv" | "coupe" | "truck": for automobiles/SUVs/trucks -> populate vehicleSpec, real sampled colors, dimensions (complete unseen rear, full-width taillight bar, quad exhausts, interior seats/dash/steering, engine bay & fans).',
    '  2. "house" | "building": for homes, villas, buildings -> populate houseSpec, colors, dimensions (complete full rooms, furniture, doors, garage, roof).',
    '  3. "human": for people, characters, soldiers, avatars, athletes -> populate humanSpec (exact skinTone, outfitStyle, hairStyle, hairColor, shirtColor, pantsColor, shoesColor, jacket/glasses/backpack).',
    '  4. "custom": for ANY OTHER OBJECT (motorbike, sneaker, drone, helicopter, jet, wristwatch, armchair, sofa, table, weapon/sword, guitar, robot, bottle, trophy, camera, bag, lamp, tree, creature, etc.) -> construct 14 to 40 precise hierarchical 3D parts inside `customParts[]` so the assembled 3D shape matches the exact object silhouette, curves (using `extrude` with `profile2d` or `lathe`/tapered `cylinder`/`capsule`/`rounded_box`/`torus`), exact sampled colors, metalness/roughness, and animated motion.',
    '- Coordinates for `customParts[]`: Y is UP, ground floor is Y = 0, Z is forward (+Z front, -Z rear), X is left/right. `scale` is full dimensions `[widthX, heightY, depthZ]` in meters.',
    '- Keep styling mature, grounded, and photorealistic unless the user explicitly asks for cartoon/anime.',
    '- Output strictly JSON matching the schema.',
  ].join('\n');

  if (req.currentBlueprint) {
    parts.push({
      text: `CURRENT ACTIVE 3D MODEL JSON (modify this model according to the user's follow-up instruction unless they ask for a brand-new object or upload a new distinct photo):\n${JSON.stringify(req.currentBlueprint)}`,
    });
  }

  parts.push({
    text:
      promptText ||
      (req.image?.data
        ? `Analyze this uploaded image carefully and reconstruct the exact 3D model (${styleMode} finish), completing any unseen sides, back, interior or moving parts.`
        : `Design a realistic ${styleMode} 3D model with refined proportions and movable interactive components.`),
  });

  const schema = {
    type: Type.OBJECT,
    properties: {
      category: {
        type: Type.STRING,
        description: 'car | suv | coupe | truck | house | building | human | custom',
      },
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
      humanSpec: {
        type: Type.OBJECT,
        properties: {
          buildType: { type: Type.STRING },
          height: { type: Type.NUMBER },
          hairStyle: { type: Type.STRING },
          outfitStyle: { type: Type.STRING },
          skinTone: { type: Type.STRING },
          hairColor: { type: Type.STRING },
          shirtColor: { type: Type.STRING },
          pantsColor: { type: Type.STRING },
          shoesColor: { type: Type.STRING },
          hasJacket: { type: Type.BOOLEAN },
          hasGlasses: { type: Type.BOOLEAN },
          hasBackpack: { type: Type.BOOLEAN },
        },
      },
      customParts: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            name: { type: Type.STRING },
            parentId: { type: Type.STRING },
            shape: { type: Type.STRING },
            position: { type: Type.ARRAY, items: { type: Type.NUMBER } },
            rotationDeg: { type: Type.ARRAY, items: { type: Type.NUMBER } },
            scale: { type: Type.ARRAY, items: { type: Type.NUMBER } },
            profile2d: {
              type: Type.ARRAY,
              items: { type: Type.ARRAY, items: { type: Type.NUMBER } },
            },
            material: {
              type: Type.OBJECT,
              properties: {
                color: { type: Type.STRING },
                metalness: { type: Type.NUMBER },
                roughness: { type: Type.NUMBER },
                emissive: { type: Type.STRING },
                emissiveIntensity: { type: Type.NUMBER },
                opacity: { type: Type.NUMBER },
              },
            },
            motion: { type: Type.STRING },
          },
          required: ['id', 'name', 'shape', 'position', 'scale', 'material'],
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
        abortSignal: AbortSignal.timeout(22000),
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
  const ext = mimeType.includes('png') ? 'png' : 'jpg';
  const imgFile = new File([imgBuf], `photo.${ext}`, { type: mimeType });
  const hfToken = process.env.HF_TOKEN?.trim();
  const tokenOpt =
    hfToken && hfToken.startsWith('hf_')
      ? { token: hfToken as `hf_${string}` }
      : undefined;

  const extractUrl = (result: unknown): string | null => {
    const dataArr = Array.isArray((result as { data?: unknown[] }).data)
      ? (result as { data: unknown[] }).data
      : [];
    for (const item of dataArr) {
      if (typeof item === 'string' && item.startsWith('https://')) return item;
      if (item && typeof item === 'object') {
        const obj = item as { url?: string; value?: { url?: string } };
        const candidate = obj.url || obj.value?.url;
        if (typeof candidate === 'string' && candidate.startsWith('https://')) {
          return candidate;
        }
      }
    }
    return null;
  };

  let remoteUrl: string | null = null;
  let sourceSpace = 'Tencent/Hunyuan3D-2';
  let hasEmbeddedTexture = false;
  let lastError = 'Public 3D queue busy';

  // 1. Try TRELLIS (full PBR textured GLB)
  try {
    const cTrellis = await Promise.race([
      Client.connect('trellis-community/TRELLIS', tokenOpt),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('TRELLIS connect timeout')), 6000)),
    ]);
    await cTrellis.predict('/start_session', {});
    await cTrellis.predict('/preprocess_image', { image: imgFile });
    const res = await Promise.race([
      cTrellis.predict('/generate_and_extract_glb', {
        image: imgFile,
        multiimages: [],
        seed: Math.floor(Math.random() * 10000),
        ss_guidance_strength: 7.5,
        ss_sampling_steps: 12,
        slat_guidance_strength: 3,
        slat_sampling_steps: 12,
        multiimage_algo: 'stochastic',
        mesh_simplify: 0.94,
        texture_size: 1024,
      }),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('TRELLIS timeout')), 18000)),
    ]);
    const url = extractUrl(res);
    if (url && /\.glb/i.test(url)) {
      remoteUrl = url;
      sourceSpace = 'trellis-community/TRELLIS';
      hasEmbeddedTexture = true;
    }
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err ?? 'TRELLIS busy');
  }

  // 2. Try Tencent/Hunyuan3D-2 /shape_generation (reliable ~6s sculpted .GLB mesh)
  if (!remoteUrl) {
    try {
      const client = await Promise.race([
        Client.connect('Tencent/Hunyuan3D-2', tokenOpt),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Hunyuan connect timeout')), 7000)),
      ]);
      const res = await Promise.race([
        client.predict('/shape_generation', {
          caption: String(req.caption ?? '').slice(0, 200),
          image: imgFile,
          steps: 14,
          guidance_scale: 5.5,
          seed: Math.floor(Math.random() * 10000),
          octree_resolution: 192,
          check_box_rembg: true,
          num_chunks: 8000,
          randomize_seed: true,
        }),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Hunyuan timeout')), 19000)),
      ]);
      const url = extractUrl(res);
      if (url) {
        remoteUrl = url;
        sourceSpace = 'Tencent/Hunyuan3D-2';
        hasEmbeddedTexture = false;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err ?? 'Hunyuan busy');
    }
  }

  if (!remoteUrl) {
    return {
      status: 200,
      payload: {
        ok: false,
        busy: true,
        error: `Free online 3D queue notice: ${lastError}. Building high-detail 3D model directly.`,
      },
    };
  }

  try {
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
      signal: AbortSignal.timeout(15000),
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
        sourceSpace,
        hasEmbeddedTexture,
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
        error: `Free online 3D GPU queue notice: ${rawMsg}.`,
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
