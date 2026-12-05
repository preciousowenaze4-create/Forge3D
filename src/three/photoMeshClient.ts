import { Client } from '@gradio/client';

export interface PhotoMeshGenerationResult {
  buffer: ArrayBuffer;
  fileName: string;
  sourceSpace: string;
  hasEmbeddedTexture: boolean;
}

const ALLOWED_HF_SUFFIXES = ['.hf.space', '.huggingface.co', 'huggingface.co'];

function isSafeRemoteMeshUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_HF_SUFFIXES.some((s) => host === s || host.endsWith(s));
  } catch {
    return false;
  }
}

function extractRemoteUrlFromGradioData(data: unknown): string | null {
  if (!Array.isArray(data)) return null;
  for (const item of data) {
    if (typeof item === 'string' && item.startsWith('https://')) {
      return item;
    }
    if (item && typeof item === 'object') {
      const obj = item as {
        url?: string;
        value?: { url?: string };
        orig_name?: string;
      };
      const candidate = obj.url || obj.value?.url;
      if (typeof candidate === 'string' && candidate.startsWith('https://')) {
        return candidate;
      }
    }
  }
  return null;
}

async function fetchMeshBytesSafe(url: string): Promise<ArrayBuffer> {
  if (!isSafeRemoteMeshUrl(url)) {
    throw new Error('Blocked unverified 3D output host.');
  }
  try {
    const direct = await fetch(url, { signal: AbortSignal.timeout(22000) });
    if (direct.ok) {
      const buf = await direct.arrayBuffer();
      if (buf.byteLength > 1000) return buf;
    }
  } catch {
    // Fall through to same-origin proxy if browser fetch hits redirect/network issue
  }

  const proxied = await fetch(
    `/api/cutter/proxy-glb?url=${encodeURIComponent(url)}`,
    { credentials: 'include', signal: AbortSignal.timeout(25000) },
  );
  if (!proxied.ok) {
    throw new Error(`Could not download generated 3D GLB (${proxied.status}).`);
  }
  return proxied.arrayBuffer();
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, rej) =>
      setTimeout(() => rej(new Error(`${label} timed out.`)), ms),
    ),
  ]);
}

export async function generateRealMeshFromPhotoBrowser(
  imageFile: File,
  caption: string,
  onProgress?: (stage: string) => void,
): Promise<PhotoMeshGenerationResult | null> {
  // Always ensure clean File with proper extension for PIL / Gradio handlers
  const cleanBytes = await imageFile.arrayBuffer();
  const ext = imageFile.type.includes('png') ? 'png' : 'jpg';
  const uploadFile = new File([cleanBytes], `reference.${ext}`, {
    type: imageFile.type || 'image/jpeg',
  });

  // 1. Try microsoft/TRELLIS community mirror (Outputs FULL textured realistic PBR GLB!)
  try {
    onProgress?.('Connecting to TRELLIS photorealistic 3D generator…');
    const client = await withTimeout(
      Client.connect('trellis-community/TRELLIS'),
      9000,
      'TRELLIS connect',
    );
    await withTimeout(client.predict('/start_session', {}), 6000, 'TRELLIS session');
    onProgress?.('Isolating subject & generating textured 3D GLB (TRELLIS)…');
    await withTimeout(
      client.predict('/preprocess_image', { image: uploadFile }),
      14000,
      'TRELLIS preprocess',
    );
    const res = await withTimeout(
      client.predict('/generate_and_extract_glb', {
        image: uploadFile,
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
      55000,
      'TRELLIS 3D generation',
    );
    const glbUrl = extractRemoteUrlFromGradioData((res as { data?: unknown }).data);
    if (glbUrl && /\.glb/i.test(glbUrl)) {
      onProgress?.('Downloading textured TRELLIS .GLB…');
      const buffer = await fetchMeshBytesSafe(glbUrl);
      return {
        buffer,
        fileName: `trellis-3d-${Date.now().toString(36)}.glb`,
        sourceSpace: 'trellis-community/TRELLIS',
        hasEmbeddedTexture: true,
      };
    }
  } catch {
    // Fall through to next live generator
  }

  // 2. Try VAST-AI/TripoSG (Segmentation -> 3D Mesh -> Texture projection)
  try {
    onProgress?.('Connecting to TripoSG textured 3D generator…');
    const client = await withTimeout(
      Client.connect('VAST-AI/TripoSG'),
      9000,
      'TripoSG connect',
    );
    onProgress?.('Segmenting photo & sculpting 3D mesh (TripoSG)…');
    const seg = await withTimeout(
      client.predict('/run_segmentation', { image: uploadFile }),
      15000,
      'TripoSG segmentation',
    );
    const segData = (seg as { data?: unknown[] }).data?.[0];
    if (segData) {
      const meshRes = await withTimeout(
        client.predict('/image_to_3d', {
          image: segData,
          seed: Math.floor(Math.random() * 10000),
          num_inference_steps: 24,
          guidance_scale: 7,
          simplify: true,
          target_face_num: 35000,
        }),
        40000,
        'TripoSG mesh',
      );
      const meshItem = (meshRes as { data?: unknown[] }).data?.[0];
      let finalUrl = extractRemoteUrlFromGradioData((meshRes as { data?: unknown }).data);
      let hasTex = false;

      if (meshItem) {
        try {
          onProgress?.('Baking real-life photo textures onto TripoSG mesh…');
          const texRes = await withTimeout(
            client.predict('/run_texture', {
              image: segData,
              mesh_path: meshItem,
              seed: 0,
            }),
            35000,
            'TripoSG texture',
          );
          const texUrl = extractRemoteUrlFromGradioData((texRes as { data?: unknown }).data);
          if (texUrl) {
            finalUrl = texUrl;
            hasTex = true;
          }
        } catch {
          // Keep untextured mesh URL so client photo-color projector paints it!
        }
      }

      if (finalUrl) {
        const buffer = await fetchMeshBytesSafe(finalUrl);
        return {
          buffer,
          fileName: `triposg-3d-${Date.now().toString(36)}.glb`,
          sourceSpace: 'VAST-AI/TripoSG',
          hasEmbeddedTexture: hasTex,
        };
      }
    }
  } catch {
    // Fall through to Hunyuan3D-2
  }

  // 3. Try Tencent/Hunyuan3D-2 /shape_generation (Very fast ~6s high-res real 3D mesh!)
  try {
    onProgress?.('Sculpting high-detail 3D mesh via Hunyuan3D-2…');
    const client = await withTimeout(
      Client.connect('Tencent/Hunyuan3D-2'),
      9000,
      'Hunyuan3D-2 connect',
    );
    const res = await withTimeout(
      client.predict('/shape_generation', {
        caption: caption.slice(0, 180),
        image: uploadFile,
        steps: 14,
        guidance_scale: 5.5,
        seed: Math.floor(Math.random() * 10000),
        octree_resolution: 192,
        check_box_rembg: true,
        num_chunks: 8000,
        randomize_seed: true,
      }),
      38000,
      'Hunyuan3D-2 generation',
    );
    const glbUrl = extractRemoteUrlFromGradioData((res as { data?: unknown }).data);
    if (glbUrl) {
      onProgress?.('Projecting photo colors onto sculpted 3D mesh…');
      const buffer = await fetchMeshBytesSafe(glbUrl);
      return {
        buffer,
        fileName: `hunyuan-3d-${Date.now().toString(36)}.glb`,
        sourceSpace: 'Tencent/Hunyuan3D-2',
        hasEmbeddedTexture: false,
      };
    }
  } catch {
    // Fall through to Hi3DGen
  }

  // 4. Try Stable-X/Hi3DGen
  try {
    onProgress?.('Trying Hi3DGen surface reconstruction…');
    const client = await withTimeout(
      Client.connect('Stable-X/Hi3DGen'),
      8000,
      'Hi3DGen connect',
    );
    await withTimeout(
      client.predict('/preprocess_image', { image: uploadFile }),
      14000,
      'Hi3DGen preprocess',
    );
    const res = await withTimeout(
      client.predict('/generate_3d', {
        image: uploadFile,
        seed: 0,
        ss_guidance_strength: 3,
        ss_sampling_steps: 20,
        slat_guidance_strength: 3,
        slat_sampling_steps: 6,
      }),
      35000,
      'Hi3DGen generation',
    );
    const glbUrl = extractRemoteUrlFromGradioData((res as { data?: unknown }).data);
    if (glbUrl && /\.glb/i.test(glbUrl)) {
      const buffer = await fetchMeshBytesSafe(glbUrl);
      return {
        buffer,
        fileName: `hi3dgen-${Date.now().toString(36)}.glb`,
        sourceSpace: 'Stable-X/Hi3DGen',
        hasEmbeddedTexture: false,
      };
    }
  } catch {
    // Fall through to server endpoint / blueprint
  }

  return null;
}
