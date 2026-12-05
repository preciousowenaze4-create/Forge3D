import React, { useEffect, useState } from 'react';
import {
  Box,
  Download,
  Eye,
  Flame,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { GitHubCatalogItem } from '../types/forge';
import { triggerBlobDownload } from '../three/meshCutter';

interface CutterVaultPanelProps {
  onLoadedRemoteGlb: (
    fileName: string,
    buffer: ArrayBuffer,
    animeStyle: boolean,
  ) => Promise<void>;
  onSwitchToPreview: () => void;
  onNotice: (msg: string, ms?: number) => void;
}

const GITHUB_CATEGORIES = [
  { id: 'all', label: 'All (3,900+)' },
  { id: 'cars', label: 'Cars' },
  { id: 'buildings', label: 'Houses' },
  { id: 'characters', label: 'Humans' },
  { id: 'furniture', label: 'Furniture' },
  { id: 'sci-fi', label: 'Sci-Fi' },
  { id: 'aircraft', label: 'Aircraft' },
  { id: 'nature', label: 'Nature' },
];

export const CutterVaultPanel: React.FC<CutterVaultPanelProps> = ({
  onLoadedRemoteGlb,
  onSwitchToPreview,
  onNotice,
}) => {
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<GitHubCatalogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [animeLoad, setAnimeLoad] = useState(false);
  const [busySlug, setBusySlug] = useState<{ slug: string; action: 'load' | 'download' } | null>(
    null,
  );

  const fetchCatalog = async (cat: string, q: string) => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/cutter/github-catalog?category=${encodeURIComponent(cat)}&q=${encodeURIComponent(q)}`,
        { credentials: 'include', cache: 'no-store' },
      );
      if (!res.ok) throw new Error('Could not reach 3D model vault.');
      const data = (await res.json()) as {
        items?: GitHubCatalogItem[];
        total?: number;
      };
      setItems(data.items ?? []);
      setTotal(data.total ?? 0);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed loading 3D vault.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchCatalog('all', '');
  }, []);

  const fetchGlbBuffer = async (item: GitHubCatalogItem): Promise<ArrayBuffer> => {
    const res = await fetch(
      `/api/cutter/proxy-glb?url=${encodeURIComponent(item.glbUrl)}`,
      { credentials: 'include' },
    );
    if (!res.ok) {
      const errObj = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errObj.error || `Download failed (${res.status})`);
    }
    return res.arrayBuffer();
  };

  const handleOpenIn3D = async (item: GitHubCatalogItem) => {
    setBusySlug({ slug: item.slug, action: 'load' });
    try {
      const buf = await fetchGlbBuffer(item);
      await onLoadedRemoteGlb(`${item.slug}.glb`, buf, animeLoad);
      onSwitchToPreview();
      onNotice(`Opened "${item.name}" in 3D Preview!`, 2600);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Could not load 3D file.', 3200);
    } finally {
      setBusySlug(null);
    }
  };

  const handleDirectDownload = async (item: GitHubCatalogItem) => {
    setBusySlug({ slug: item.slug, action: 'download' });
    try {
      const buf = await fetchGlbBuffer(item);
      const blob = new Blob([buf], { type: 'model/gltf-binary' });
      const cleanFileName = `${item.slug.replace(/[^a-zA-Z0-9_-]+/g, '-')}.glb`;
      triggerBlobDownload(blob, cleanFileName);
      onNotice(`Downloaded ${cleanFileName}`, 2800);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Download failed.', 3200);
    } finally {
      setBusySlug(null);
    }
  };

  return (
    <div className="w-full h-full flex flex-col bg-[#080d14] overflow-hidden">
      {/* Full-Width Search Bar Header */}
      <div className="shrink-0 bg-[#0c131d] border-b border-white/10 p-2.5 sm:px-4 space-y-2">
        <div className="max-w-5xl mx-auto space-y-2">
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-cyan-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void fetchCatalog(category, query);
                }}
                placeholder="Search 3,900+ free GitHub 3D models (e.g. car, house, human, sofa, jet)…"
                className="w-full h-9 pl-9 pr-8 rounded-xl bg-[#070b11] border border-cyan-500/30 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    void fetchCatalog(category, '');
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => void fetchCatalog(category, query)}
              className="h-9 px-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer shrink-0"
            >
              Search
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5 flex-1">
              {GITHUB_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCategory(c.id);
                    void fetchCatalog(c.id, query);
                  }}
                  className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                    category === c.id
                      ? 'bg-cyan-500 text-slate-950 font-bold'
                      : 'bg-[#121c2a] text-slate-300 hover:text-white border border-white/8'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setAnimeLoad((v) => !v)}
              className={`shrink-0 px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                animeLoad
                  ? 'bg-fuchsia-500/20 border-fuchsia-400/50 text-fuchsia-200'
                  : 'bg-[#121c2a] border-white/10 text-slate-300'
              }`}
              title="Toggle Realistic PBR vs Anime Cel when opening a model"
            >
              <Flame className="w-3 h-3" />
              <span className="hidden sm:inline">{animeLoad ? 'Anime' : 'Realistic'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Results Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 sm:p-4">
        <div className="max-w-5xl mx-auto">
          <div className="flex items-center justify-between text-[11px] text-slate-400 mb-2.5">
            <span>
              {loading
                ? 'Searching open-source GitHub GLB library…'
                : `${total.toLocaleString()} free CC0 models found`}
            </span>
            <span className="text-[10px] text-slate-500">Tap Download .GLB or Open in 3D</span>
          </div>

          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-cyan-400" />
              <span>Loading GitHub 3D catalog…</span>
            </div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-400">
              No models matched "{query}". Try another keyword or switch to All.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {items.map((item) => {
                const isBusy = busySlug?.slug === item.slug;
                return (
                  <div
                    key={item.slug}
                    className="flex items-center gap-2.5 p-2 rounded-xl bg-[#0e1622] border border-white/10 hover:border-cyan-400/40 transition-colors"
                  >
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="w-14 h-14 rounded-lg object-cover bg-[#070b11] border border-white/10 shrink-0"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-lg bg-[#070b11] border border-white/10 flex items-center justify-center shrink-0">
                        <Box className="w-6 h-6 text-cyan-400/70" />
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-white truncate">{item.name}</div>
                      <div className="text-[10px] text-slate-400 font-mono truncate">
                        {item.category} · {item.triangles.toLocaleString()} tris
                      </div>
                      <div className="flex items-center gap-1.5 mt-1.5">
                        <button
                          type="button"
                          disabled={Boolean(busySlug)}
                          onClick={() => void handleOpenIn3D(item)}
                          className="h-7 px-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          {isBusy && busySlug?.action === 'load' ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Eye className="w-3 h-3" />
                          )}
                          <span>Open</span>
                        </button>

                        <button
                          type="button"
                          disabled={Boolean(busySlug)}
                          onClick={() => void handleDirectDownload(item)}
                          className="h-7 px-2.5 rounded-lg bg-amber-500/18 hover:bg-amber-500 hover:text-slate-950 border border-amber-400/45 disabled:opacity-45 text-amber-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                          title="Download .glb file directly"
                        >
                          {isBusy && busySlug?.action === 'download' ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Download className="w-3 h-3" />
                          )}
                          <span>.GLB</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
