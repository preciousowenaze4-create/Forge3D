import React, { useEffect, useState } from 'react';
import {
  Car,
  CheckCircle2,
  Flame,
  Globe,
  ImagePlus,
  Loader2,
  Search,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { ForgeBlueprint, GitHubCatalogItem } from '../types/forge';

const FORGE_IMAGE_INPUT_ID = 'cutter-ai-forge-image-input';

interface ForgeHistoryEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  title?: string;
}

interface CutterAiForgePanelProps {
  onForgedBlueprint: (bp: ForgeBlueprint, animeStyle: boolean) => void;
  onLoadedRemoteGlb: (
    fileName: string,
    buffer: ArrayBuffer,
    animeStyle: boolean,
  ) => Promise<void>;
  onNotice: (msg: string, ms?: number) => void;
}

const GITHUB_CATEGORIES = [
  { id: 'cars', label: 'Cars' },
  { id: 'buildings', label: 'Houses' },
  { id: 'characters', label: 'Characters' },
  { id: 'furniture', label: 'Interior' },
  { id: 'sci-fi', label: 'Sci-Fi' },
  { id: 'aircraft', label: 'Aircraft' },
  { id: 'all', label: 'All' },
];

async function resizeImageToBase64(
  file: File,
): Promise<{ mimeType: string; data: string; previewUrl: string }> {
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
    const previewUrl = canvas.toDataURL('image/jpeg', 0.88);
    const data = previewUrl.replace(/^data:image\/\w+;base64,/, '');
    return { mimeType: 'image/jpeg', data, previewUrl };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const CutterAiForgePanel: React.FC<CutterAiForgePanelProps> = ({
  onForgedBlueprint,
  onLoadedRemoteGlb,
  onNotice,
}) => {
  const [subTab, setSubTab] = useState<'forge' | 'github'>('forge');
  const [engineChoice, setEngineChoice] = useState<'rigged' | 'online_mesh'>('rigged');
  const [animeLook, setAnimeLook] = useState(true);
  const [prompt, setPrompt] = useState('');
  const [attachedImg, setAttachedImg] = useState<{
    mimeType: string;
    data: string;
    previewUrl: string;
  } | null>(null);

  const [pipelineStage, setPipelineStage] = useState<string | null>(null);
  const [isForging, setIsForging] = useState(false);
  const [logs, setLogs] = useState<ForgeHistoryEntry[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Upload a photo (e.g. a GLE car, aggressive coupe, or modern house) or describe what you want. Gemini completes the unseen rear, interior, engine bay & spinning cooling fans, then sends the GLB straight onto this Cutter workbench.',
    },
  ]);

  // Free GitHub Catalog state
  const [ghCategory, setGhCategory] = useState('cars');
  const [ghQuery, setGhQuery] = useState('');
  const [ghItems, setGhItems] = useState<GitHubCatalogItem[]>([]);
  const [ghTotal, setGhTotal] = useState(0);
  const [ghLoading, setGhLoading] = useState(false);
  const [loadingSlug, setLoadingSlug] = useState<string | null>(null);

  const loadGitHubCatalog = async (cat: string, q: string) => {
    setGhLoading(true);
    try {
      const res = await fetch(
        `/api/cutter/github-catalog?category=${encodeURIComponent(cat)}&q=${encodeURIComponent(q)}`,
        { credentials: 'include', cache: 'no-store' },
      );
      if (!res.ok) throw new Error('Catalog unavailable');
      const data = (await res.json()) as {
        items?: GitHubCatalogItem[];
        total?: number;
      };
      setGhItems(data.items ?? []);
      setGhTotal(data.total ?? 0);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed loading free catalog.');
    } finally {
      setGhLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === 'github' && ghItems.length === 0 && !ghLoading) {
      void loadGitHubCatalog(ghCategory, ghQuery);
    }
  }, [subTab]);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const resized = await resizeImageToBase64(file);
      setAttachedImg(resized);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Could not read image.');
    }
  };

  const handleRunForge = async () => {
    if (!attachedImg && !prompt.trim()) {
      onNotice('Upload a picture or write what 3D model to forge.');
      return;
    }

    const userText =
      prompt.trim() ||
      (attachedImg
        ? 'Forge an aggressive anime 3D model from this picture with openable doors, boot, bonnet & interior.'
        : 'Forge an aggressive anime GLE SUV');

    setLogs((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: userText },
    ]);
    setIsForging(true);

    try {
      // Stage 1: Gemini Vision reads photo & builds complete 360° blueprint
      setPipelineStage('1/3 · Gemini reading photo & completing rear/interior…');
      const bpRes = await fetch('/api/cutter/forge-blueprint', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: userText,
          styleMode: animeLook ? 'anime' : 'realistic',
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
        throw new Error(bpData.error || 'Gemini could not analyze the request.');
      }

      const bp = bpData.blueprint;

      // Stage 2 (Optional Online Mesh via Hugging Face if user picked online_mesh AND uploaded a photo)
      if (engineChoice === 'online_mesh' && attachedImg) {
        setPipelineStage('2/3 · Calling free online Hugging Face 3D generator…');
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
          base64Glb?: string;
          filename?: string;
          error?: string;
        };

        if (meshData.ok && meshData.base64Glb) {
          setPipelineStage('3/3 · Loading generated GLB & applying Anime shader…');
          const binStr = atob(meshData.base64Glb);
          const bytes = new Uint8Array(binStr.length);
          for (let i = 0; i < binStr.length; i += 1) {
            bytes[i] = binStr.charCodeAt(i);
          }
          await onLoadedRemoteGlb(
            meshData.filename || `${bp.title}.glb`,
            bytes.buffer,
            animeLook,
          );
          setLogs((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              title: bp.title,
              text: `Generated raw photo mesh via free online AI + loaded onto Cutter workbench! You can slice/cut, toggle Anime Look, or join with other files.`,
            },
          ]);
          setPrompt('');
          return;
        }

        // Graceful fallback if Hugging Face free GPU queue is full/busy
        setLogs((prev) => [
          ...prev,
          {
            id: `w-${Date.now()}`,
            role: 'assistant',
            text:
              meshData.error ||
              'Free online mesh queue is busy — building your Rigged Animated Anime GLB directly instead!',
          },
        ]);
      }

      // Stage 3: Build Multi-Part Rigged Animated Car/House GLB with working Doors/Boot/Bonnet/Engine/Wheels
      setPipelineStage('3/3 · Forging doors, interior, engine bay fans & animations…');
      onForgedBlueprint(bp, animeLook);

      setLogs((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          title: bp.title,
          text: `${bp.summary} Use the Doors, Bonnet, Boot & Spin buttons on the 3D viewport—or switch to Cut & Shorten to slice any piece!`,
        },
      ]);
      setPrompt('');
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

  const handleLoadGitHubItem = async (item: GitHubCatalogItem) => {
    setLoadingSlug(item.slug);
    try {
      const res = await fetch(
        `/api/cutter/proxy-glb?url=${encodeURIComponent(item.glbUrl)}`,
        { credentials: 'include' },
      );
      if (!res.ok) {
        const errObj = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errObj.error || `Download failed (${res.status})`);
      }
      const buf = await res.arrayBuffer();
      await onLoadedRemoteGlb(`${item.slug}.glb`, buf, animeLook);
      onNotice(`Loaded "${item.name}" onto Cutter workbench!`, 2800);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Could not load GitHub GLB.', 3400);
    } finally {
      setLoadingSlug(null);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* NO accept attribute for full iOS Safari photo/file picker compatibility */}
      <input
        id={FORGE_IMAGE_INPUT_ID}
        type="file"
        onChange={handleImagePick}
        className="sr-only"
      />

      {/* Sub-tabs: AI Photo Forge | Free GitHub Vault */}
      <div className="grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-[#070b11] border border-white/10 shrink-0 mb-2">
        <button
          type="button"
          onClick={() => setSubTab('forge')}
          className={`py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'forge'
              ? 'bg-[#172334] text-amber-300 border border-amber-400/40'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Photo → 3D AI</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('github')}
          className={`py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'github'
              ? 'bg-[#172334] text-cyan-300 border border-cyan-400/40'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Globe className="w-3.5 h-3.5" />
          <span>Free GitHub 3D</span>
        </button>
      </div>

      {subTab === 'forge' ? (
        <div className="flex-1 min-h-0 flex flex-col gap-2">
          {/* Forge Feed */}
          <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-0.5">
            {logs.map((item) => (
              <div
                key={item.id}
                className={`rounded-xl p-2.5 text-xs leading-relaxed border ${
                  item.role === 'user'
                    ? 'bg-cyan-500/12 border-cyan-400/30 text-cyan-100 ml-4'
                    : 'bg-[#101824] border-white/10 text-slate-200 mr-2'
                }`}
              >
                {item.title && (
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300 mb-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{item.title}</span>
                  </div>
                )}
                <p>{item.text}</p>
              </div>
            ))}

            {pipelineStage && (
              <div className="rounded-xl p-2.5 bg-amber-500/12 border border-amber-400/35 text-xs text-amber-200 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin shrink-0 text-amber-400" />
                <span>{pipelineStage}</span>
              </div>
            )}
          </div>

          {/* Forge Controls Box */}
          <div className="bg-[#101824] border border-white/12 rounded-xl p-2 space-y-2 shrink-0">
            {/* Quick Mode & Anime Style Row */}
            <div className="flex items-center justify-between gap-1.5 flex-wrap">
              <div className="flex items-center gap-1 bg-[#080d14] p-0.5 rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={() => setEngineChoice('rigged')}
                  className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                    engineChoice === 'rigged'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                  title="Gemini builds complete rigged car/house with opening doors, boot, engine & spinning fans"
                >
                  Rigged Animated GLB
                </button>
                <button
                  type="button"
                  onClick={() => setEngineChoice('online_mesh')}
                  className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                    engineChoice === 'online_mesh'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                  title="Tries free public Hugging Face Space mesh from photo (auto-falls back to Rigged Forge if queue full)"
                >
                  Online HF Mesh
                </button>
              </div>

              <button
                type="button"
                onClick={() => setAnimeLook((v) => !v)}
                className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                  animeLook
                    ? 'bg-fuchsia-500/20 border-fuchsia-400/50 text-fuchsia-200'
                    : 'bg-[#080d14] border-white/10 text-slate-400'
                }`}
                title="Apply crisp Anime Cel-Shading & dark ink outlines"
              >
                <Flame className="w-3 h-3" />
                <span>Anime: {animeLook ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            {/* Attached Reference Photo Preview */}
            {attachedImg && (
              <div className="flex items-center gap-2 p-1.5 rounded-lg bg-[#080e16] border border-cyan-500/30">
                <img
                  src={attachedImg.previewUrl}
                  alt="Reference upload"
                  className="w-12 h-12 rounded object-cover shrink-0 border border-white/15"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] font-semibold text-cyan-200 truncate">
                    Reference photo ready
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Gemini will complete 360° &amp; interior
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachedImg(null)}
                  className="p-1 text-slate-400 hover:text-red-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Quick Prompt Presets */}
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {[
                'Aggressive anime widebody GLE SUV with openable doors & engine fans',
                'Aggressive anime hypercar coupe with GT wing & red calipers',
                'Modern 2-floor anime luxury villa with furniture interior',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setPrompt(preset)}
                  className="shrink-0 px-2 py-1 rounded-lg bg-[#0a111a] hover:bg-[#142030] border border-white/10 text-[10px] text-slate-300 cursor-pointer"
                >
                  {preset.split(' with ')[0]}
                </button>
              ))}
            </div>

            {/* Prompt Input + Upload Photo + Generate CTA */}
            <div className="flex items-end gap-1.5">
              <label
                htmlFor={FORGE_IMAGE_INPUT_ID}
                className="w-9 h-9 rounded-lg bg-[#162232] hover:bg-[#1f3047] border border-cyan-400/35 text-cyan-300 flex items-center justify-center shrink-0 cursor-pointer"
                title="Upload reference picture (car, SUV, house, object)"
              >
                <ImagePlus className="w-4 h-4" />
              </label>

              <textarea
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Upload photo or describe aggressive anime car / house…"
                className="flex-1 min-w-0 rounded-lg bg-[#080d14] border border-white/12 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 resize-none focus:outline-none focus:border-cyan-400"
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
                <span>Forge</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Free GitHub CC0 Catalog Tab */
        <div className="flex-1 min-h-0 flex flex-col gap-2">
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ghQuery}
                onChange={(e) => setGhQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void loadGitHubCatalog(ghCategory, ghQuery);
                }}
                placeholder="Search 3,900+ free CC0 GLB models…"
                className="w-full h-8 pl-8 pr-2 rounded-lg bg-[#080d14] border border-white/12 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadGitHubCatalog(ghCategory, ghQuery)}
              className="h-8 px-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer shrink-0"
            >
              Go
            </button>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-1 shrink-0">
            {GITHUB_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setGhCategory(c.id);
                  void loadGitHubCatalog(c.id, ghQuery);
                }}
                className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  ghCategory === c.id
                    ? 'bg-cyan-500 text-slate-950 font-bold'
                    : 'bg-[#121c2a] text-slate-300 hover:text-white border border-white/8'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between text-[10px] text-slate-400 px-0.5 shrink-0">
            <span>{ghTotal.toLocaleString()} free CC0 models found</span>
            <button
              type="button"
              onClick={() => setAnimeLook((v) => !v)}
              className="text-fuchsia-300 font-semibold cursor-pointer"
            >
              Anime Load: {animeLook ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5">
            {ghLoading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                <span>Loading open-source GitHub GLB vault…</span>
              </div>
            ) : ghItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No matching models. Try another keyword or category.
              </div>
            ) : (
              ghItems.map((item) => {
                const isThisLoading = loadingSlug === item.slug;
                return (
                  <div
                    key={item.slug}
                    className="flex items-center gap-2 p-2 rounded-xl bg-[#101824] border border-white/10 hover:border-cyan-400/35"
                  >
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="w-11 h-11 rounded-lg object-cover bg-[#080d14] shrink-0"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-lg bg-[#080d14] flex items-center justify-center shrink-0">
                        <Car className="w-5 h-5 text-cyan-400/70" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {item.name}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {item.category} · {item.triangles.toLocaleString()} tris
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(loadingSlug)}
                      onClick={() => void handleLoadGitHubItem(item)}
                      className="h-8 px-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-[11px] font-bold shrink-0 cursor-pointer flex items-center gap-1"
                    >
                      {isThisLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <span>Load</span>
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
