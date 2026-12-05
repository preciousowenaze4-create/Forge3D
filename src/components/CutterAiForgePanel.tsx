import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  Flame,
  ImagePlus,
  Loader2,
  PlusCircle,
  Scissors,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { ForgeBlueprint } from '../types/forge';
import { generateRealMeshFromPhotoBrowser } from '../three/photoMeshClient';

const FORGE_IMAGE_INPUT_ID = 'cutter-ai-forge-image-input';

interface ForgeHistoryEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  title?: string;
  previewImage?: string;
  builtModel?: boolean;
}

interface CutterAiForgePanelProps {
  onForgedBlueprint: (
    bp: ForgeBlueprint,
    animeStyle: boolean,
    replaceCurrent: boolean,
  ) => void;
  onLoadedRemoteGlb: (
    fileName: string,
    buffer: ArrayBuffer,
    animeStyle: boolean,
    photoOptions?: { photoPreviewUrl?: string; blueprint?: ForgeBlueprint | null },
  ) => Promise<void>;
  onSwitchTab: (tab: 'preview' | 'cut') => void;
  onDownloadActiveGlb: () => Promise<void>;
  onNotice: (msg: string, ms?: number) => void;
}

async function resizeImageToBase64(
  file: File,
): Promise<{ mimeType: string; data: string; previewUrl: string; resizedFile: File }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image.'));
      el.src = url;
    });
    const maxSide = 1024;
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable.');
    ctx.drawImage(img, 0, 0, w, h);
    const previewUrl = canvas.toDataURL('image/jpeg', 0.9);
    const data = previewUrl.replace(/^data:image\/\w+;base64,/, '');
    const blob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error('Canvas encode failed'))), 'image/jpeg', 0.9),
    );
    const resizedFile = new File([blob], 'reference.jpg', { type: 'image/jpeg' });
    return { mimeType: 'image/jpeg', data, previewUrl, resizedFile };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const CutterAiForgePanel: React.FC<CutterAiForgePanelProps> = ({
  onForgedBlueprint,
  onLoadedRemoteGlb,
  onSwitchTab,
  onDownloadActiveGlb,
  onNotice,
}) => {
  const [engineChoice, setEngineChoice] = useState<'rigged' | 'online_mesh'>('online_mesh');
  const [animeLook, setAnimeLook] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [attachedImg, setAttachedImg] = useState<{
    mimeType: string;
    data: string;
    previewUrl: string;
    resizedFile: File;
  } | null>(null);
  const [activeBlueprint, setActiveBlueprint] = useState<ForgeBlueprint | null>(null);
  const [pipelineStage, setPipelineStage] = useState<string | null>(null);
  const [isForging, setIsForging] = useState(false);

  const [logs, setLogs] = useState<ForgeHistoryEntry[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Upload a picture or describe ANY 3D object (car, SUV, human, house, drone, sneaker, furniture, weapon…). I reconstruct the full 360° 3D `.GLB` with realistic materials & movable parts—then you can Preview, Cut/Paint, or Download directly.',
    },
  ]);

  const logsEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs.length, pipelineStage]);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const resized = await resizeImageToBase64(file);
      setAttachedImg(resized);
      setEngineChoice('online_mesh');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Could not read image.');
    }
  };

  const handleRunForge = async () => {
    if (!attachedImg && !prompt.trim()) {
      onNotice('Upload a picture or write what 3D model to build.');
      return;
    }

    const userText =
      prompt.trim() ||
      'Reconstruct this uploaded picture accurately in 3D with realistic proportions, materials, and movable parts.';

    const sentPreview = attachedImg?.previewUrl;
    const isFreshPhoto = Boolean(attachedImg);
    const blueprintContext = !isFreshPhoto && activeBlueprint ? activeBlueprint : undefined;

    setLogs((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        role: 'user',
        text: userText,
        previewImage: sentPreview,
      },
    ]);
    setIsForging(true);

    try {
      setPipelineStage(
        blueprintContext
          ? 'Updating your active 3D model from chat…'
          : 'Analyzing photo & building 360° 3D blueprint…',
      );
      const bpRes = await fetch('/api/cutter/forge-blueprint', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: userText,
          styleMode: animeLook ? 'anime' : 'realistic',
          currentBlueprint: blueprintContext,
          image: attachedImg
            ? { mimeType: attachedImg.mimeType, data: attachedImg.data }
            : undefined,
        }),
      });
      const bpData = (await bpRes.json()) as {
        ok?: boolean;
        blueprint?: ForgeBlueprint;
        error?: string;
      };
      if (!bpRes.ok || !bpData.blueprint) {
        throw new Error(bpData.error || 'Could not analyze request.');
      }

      const bp = bpData.blueprint;

      if (engineChoice === 'online_mesh' && attachedImg) {
        // 1. Run browser-direct free neural 3D pipeline (uses per-user browser IP quota + avoids serverless timeouts)
        const directMesh = await generateRealMeshFromPhotoBrowser(
          attachedImg.resizedFile,
          bp.hfPrompt || userText,
          (stage) => setPipelineStage(stage),
        );

        if (directMesh) {
          setPipelineStage(
            directMesh.hasEmbeddedTexture
              ? 'Loading full textured .GLB into 3D Preview…'
              : 'Applying real photo textures & PBR lighting onto 3D mesh…',
          );
          await onLoadedRemoteGlb(
            `${bp.title || directMesh.fileName}.glb`,
            directMesh.buffer,
            animeLook,
            directMesh.hasEmbeddedTexture
              ? undefined
              : { photoPreviewUrl: attachedImg.previewUrl, blueprint: bp },
          );
          setActiveBlueprint(null);
          setAttachedImg(null);
          setPrompt('');
          setLogs((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              title: `${bp.title} (${directMesh.sourceSpace})`,
              builtModel: true,
              text: directMesh.hasEmbeddedTexture
                ? 'Generated photorealistic textured 3D .GLB directly from your photo. Tap Preview 3D, Cut/Compress, or Download .GLB below.'
                : 'Generated high-detail 3D .GLB matching your photo geometry and projected your photo colors onto the surface. Tap Preview 3D, Cut/Paint, or Download .GLB below.',
            },
          ]);
          return;
        }

        // 2. Server-side multi-space fallback
        setPipelineStage('Trying server 3D mesh generator fallback…');
        const meshRes = await fetch('/api/cutter/photo-to-mesh', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            caption: bp.hfPrompt || userText,
            textured: true,
            image: { mimeType: attachedImg.mimeType, data: attachedImg.data },
          }),
        });
        const meshData = (await meshRes.json()) as {
          ok?: boolean;
          busy?: boolean;
          sourceSpace?: string;
          hasEmbeddedTexture?: boolean;
          base64Glb?: string;
          filename?: string;
          error?: string;
        };

        if (meshData.ok && meshData.base64Glb) {
          const binStr = atob(meshData.base64Glb);
          const bytes = new Uint8Array(binStr.length);
          for (let i = 0; i < binStr.length; i += 1) {
            bytes[i] = binStr.charCodeAt(i);
          }
          await onLoadedRemoteGlb(
            meshData.filename || `${bp.title}.glb`,
            bytes.buffer,
            animeLook,
            meshData.hasEmbeddedTexture
              ? undefined
              : { photoPreviewUrl: attachedImg.previewUrl, blueprint: bp },
          );
          setActiveBlueprint(null);
          setAttachedImg(null);
          setPrompt('');
          setLogs((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              title: `${bp.title} (${meshData.sourceSpace || 'Photo Mesh'})`,
              builtModel: true,
              text: 'Generated real 3D .GLB from your photo. Tap Preview 3D, Cut/Compress, or Download .GLB below.',
            },
          ]);
          return;
        }

        setLogs((prev) => [
          ...prev,
          {
            id: `w-${Date.now()}`,
            role: 'assistant',
            text:
              meshData.error ||
              'Free Hugging Face 3D GPUs are currently busy — built your sculpted Gemini 3D model directly with photo colors.',
          },
        ]);
      }

      setPipelineStage('Building 3D geometry, materials & interactive joints…');
      onForgedBlueprint(bp, animeLook, Boolean(blueprintContext));
      setActiveBlueprint(bp);
      setAttachedImg(null);
      setPrompt('');

      setLogs((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          title: `${bp.title} (${bp.category})`,
          builtModel: true,
          text: bp.summary,
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Forge failed.';
      setLogs((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, role: 'assistant', text: msg },
      ]);
      onNotice(msg, 3400);
    } finally {
      setIsForging(false);
      setPipelineStage(null);
    }
  };

  return (
    <div className="w-full h-full flex flex-col bg-[#080d14] overflow-hidden">
      {/* NO accept attribute for full iOS Safari photo/file picker compatibility */}
      <input
        id={FORGE_IMAGE_INPUT_ID}
        type="file"
        onChange={handleImagePick}
        className="sr-only"
      />

      {/* Slim Chat Mode Header Bar */}
      <div className="shrink-0 px-3 py-1.5 bg-[#0c131d] border-b border-white/10 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          <span className="text-[11px] font-bold text-white">Photo → 3D Creator</span>
          {activeBlueprint && (
            <button
              type="button"
              onClick={() => {
                setActiveBlueprint(null);
                onNotice('Started new object thread.');
              }}
              className="ml-1 px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/35 text-[10px] font-semibold text-cyan-200 flex items-center gap-1 cursor-pointer"
            >
              <PlusCircle className="w-3 h-3" />
              <span>New</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-0.5 bg-[#070b11] p-0.5 rounded-lg border border-white/10">
            <button
              type="button"
              onClick={() => setEngineChoice('online_mesh')}
              className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                engineChoice === 'online_mesh'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
              title="Real Photo-to-3D neural .GLB generator (TRELLIS / TripoSG / Hunyuan3D)"
            >
              Photo → 3D
            </button>
            <button
              type="button"
              onClick={() => setEngineChoice('rigged')}
              className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                engineChoice === 'rigged'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
              title="Rigged CAD 3D model with moving doors, wheels & parts"
            >
              Rigged CAD
            </button>
          </div>

          <button
            type="button"
            onClick={() => setAnimeLook((v) => !v)}
            className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
              animeLook
                ? 'bg-fuchsia-500/20 border-fuchsia-400/50 text-fuchsia-200'
                : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
            }`}
          >
            <Flame className="w-3 h-3" />
            <span>{animeLook ? 'Anime' : 'Realistic'}</span>
          </button>
        </div>
      </div>

      {/* Full Scrollable Chat Messages Area */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 space-y-2.5">
        {logs.map((item) => (
          <div
            key={item.id}
            className={`rounded-xl p-2.5 text-xs leading-relaxed border space-y-2 max-w-[92%] ${
              item.role === 'user'
                ? 'bg-cyan-500/14 border-cyan-400/35 text-cyan-50 ml-auto'
                : 'bg-[#0f1722] border-white/10 text-slate-200 mr-auto'
            }`}
          >
            {item.previewImage && (
              <img
                src={item.previewImage}
                alt="Uploaded reference"
                className="w-28 h-28 rounded-lg object-cover border border-white/15"
              />
            )}
            {item.title && (
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{item.title}</span>
              </div>
            )}
            <p>{item.text}</p>

            {item.builtModel && (
              <div className="flex items-center gap-1.5 flex-wrap pt-1">
                <button
                  type="button"
                  onClick={() => onSwitchTab('preview')}
                  className="h-7 px-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Eye className="w-3 h-3" />
                  <span>Preview 3D</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchTab('cut')}
                  className="h-7 px-2.5 rounded-lg bg-[#162232] hover:bg-[#1f3047] border border-white/12 text-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Scissors className="w-3 h-3 text-cyan-300" />
                  <span>Cut / Paint</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onDownloadActiveGlb()}
                  className="h-7 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>Download .GLB</span>
                </button>
              </div>
            )}
          </div>
        ))}

        {pipelineStage && (
          <div className="rounded-xl p-2.5 bg-amber-500/12 border border-amber-400/35 text-xs text-amber-200 flex items-center gap-2 max-w-[90%]">
            <Loader2 className="w-4 h-4 animate-spin shrink-0 text-amber-400" />
            <span>{pipelineStage}</span>
          </div>
        )}
        <div ref={logsEndRef} />
      </div>

      {/* Bottom Compact Input Dock (Always Visible & Comfortable) */}
      <div className="shrink-0 bg-[#0c131d] border-t border-white/10 p-2 space-y-1.5">
        {attachedImg && (
          <div className="flex items-center gap-2 p-1.5 rounded-lg bg-[#070b11] border border-cyan-500/35">
            <img
              src={attachedImg.previewUrl}
              alt="Reference upload"
              className="w-10 h-10 rounded object-cover shrink-0 border border-white/15"
            />
            <span className="text-[11px] text-cyan-200 flex-1 truncate">
              Photo ready — AI will build complete 360° 3D model
            </span>
            <button
              type="button"
              onClick={() => setAttachedImg(null)}
              className="p-1 text-slate-400 hover:text-red-400 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {[
            {
              label: 'GLE SUV',
              text: 'Metallic black Mercedes GLE widebody SUV with realistic interior, V8 engine & opening doors',
            },
            {
              label: 'Human',
              text: 'Realistic athletic man in tailored black jacket, jeans, sneakers and sunglasses',
            },
            {
              label: 'Drone',
              text: 'Carbon fiber quadcopter drone with 4 spinning rotors and gimbal camera',
            },
            {
              label: 'Villa',
              text: '2-floor modern concrete and glass villa with balcony, furniture & garage',
            },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setPrompt(preset.text)}
              className="shrink-0 px-2 py-0.5 rounded-md bg-[#121c2a] hover:bg-[#19283b] border border-white/10 text-[10px] text-slate-300 cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex items-end gap-1.5">
          <label
            htmlFor={FORGE_IMAGE_INPUT_ID}
            className="w-9 h-9 rounded-lg bg-[#162232] hover:bg-[#1f3047] border border-cyan-400/35 text-cyan-300 flex items-center justify-center shrink-0 cursor-pointer"
            title="Upload picture (car, human, house, sneaker, product, anything)"
          >
            <ImagePlus className="w-4 h-4" />
          </label>

          <textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleRunForge();
              }
            }}
            placeholder={
              activeBlueprint
                ? 'Chat to edit color, outfit, parts or resize…'
                : 'Upload photo or describe any 3D object…'
            }
            className="flex-1 min-w-0 rounded-lg bg-[#070b11] border border-white/12 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 resize-none focus:outline-none focus:border-cyan-400"
          />

          <button
            type="button"
            disabled={isForging}
            onClick={() => void handleRunForge()}
            className="h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
          >
            {isForging ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Wand2 className="w-3.5 h-3.5" />
            )}
            <span>{activeBlueprint && !attachedImg ? 'Edit' : 'Build'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
