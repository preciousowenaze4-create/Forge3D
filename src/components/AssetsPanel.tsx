import React, { useMemo, useState } from 'react';
import {
  Upload,
  Search,
  Trees,
  LampFloor,
  Armchair,
  Table,
  Car,
  Building2,
  Route,
  Sparkles,
  GripVertical,
} from 'lucide-react';
import {
  ASSET_CATEGORIES,
  AssetCategory,
  CatalogAssetItem,
  REALISTIC_ASSET_CATALOG,
} from '../data/assetCatalog';

interface AssetsPanelProps {
  nextFileNumber: number;
  uploadInputId: string;
  onAddCatalogItem: (item: CatalogAssetItem) => void;
}

const PAGE_SIZE = 48;

function CategoryIcon({
  category,
  className,
}: {
  category: Exclude<AssetCategory, 'all'>;
  className?: string;
}) {
  switch (category) {
    case 'trees':
      return <Trees className={className} />;
    case 'lights':
      return <LampFloor className={className} />;
    case 'seating':
      return <Armchair className={className} />;
    case 'tables':
      return <Table className={className} />;
    case 'vehicles':
      return <Car className={className} />;
    case 'buildings':
      return <Building2 className={className} />;
    case 'street':
      return <Route className={className} />;
    default:
      return <Sparkles className={className} />;
  }
}

export const AssetsPanel: React.FC<AssetsPanelProps> = ({
  nextFileNumber,
  uploadInputId,
  onAddCatalogItem,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<AssetCategory>('all');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return REALISTIC_ASSET_CATALOG.filter((item) => {
      if (activeCategory !== 'all' && item.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return item.tags.includes(q);
    });
  }, [activeCategory, searchQuery]);

  const displayedItems = useMemo(
    () => filteredItems.slice(0, visibleLimit),
    [filteredItems, visibleLimit],
  );

  const handleDragStart = (
    e: React.DragEvent<HTMLButtonElement>,
    item: CatalogAssetItem,
  ) => {
    e.dataTransfer.setData('application/x-forge3d-asset', JSON.stringify(item));
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <div className="h-full flex flex-col bg-[#11141c] text-slate-100 min-h-0">
      {/* Top Upload Card + Search Controls */}
      <div className="p-3 space-y-2.5 border-b border-white/10 shrink-0">
        {/* Direct iOS-safe <label htmlFor> File Uploader */}
        <div className="rounded-xl border border-dashed border-amber-500/45 bg-[#161a25] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">Upload 3D or Image</span>
            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] font-semibold">
              Next #{nextFileNumber}
            </span>
          </div>
          <label
            htmlFor={uploadInputId}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shadow cursor-pointer transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Choose File(s) from Device</span>
          </label>
        </div>

        {/* Search Input */}
        <div className="flex items-center gap-2 px-2.5 h-8 rounded-lg bg-[#0b0e14] border border-white/10 focus-within:border-amber-400">
          <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleLimit(PAGE_SIZE);
            }}
            placeholder={`Search ${REALISTIC_ASSET_CATALOG.length.toLocaleString()} PBR 3D assets...`}
            className="flex-1 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setVisibleLimit(PAGE_SIZE);
              }}
              className="text-[10px] text-slate-400 hover:text-white cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
          {ASSET_CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setActiveCategory(cat.id);
                  setVisibleLimit(PAGE_SIZE);
                }}
                className={`px-2 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-[#171c28] text-slate-300 hover:text-white border border-white/8'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between text-[10px] text-slate-400">
          <span>
            {filteredItems.length.toLocaleString()} realistic PBR assets
          </span>
          <span className="text-amber-300/90">Tap or drag into 3D preview</span>
        </div>
      </div>

      {/* Scrollable Paginated Grid */}
      <div className="flex-1 overflow-y-auto p-3 min-h-0">
        {displayedItems.length === 0 ? (
          <div className="text-center py-8 text-xs text-slate-400">
            No matching 3D assets found for "{searchQuery}".
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {displayedItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  draggable
                  onDragStart={(e) => handleDragStart(e, item)}
                  onClick={() => onAddCatalogItem(item)}
                  className="group relative flex flex-col gap-1.5 p-2.5 rounded-xl bg-[#161a25] hover:bg-[#1e2433] border border-white/10 hover:border-amber-500/45 text-left cursor-grab active:cursor-grabbing transition-colors"
                  title={`Click or drag "${item.name}" onto the 3D floor`}
                >
                  <div className="flex items-center justify-between gap-1.5 w-full">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-4 h-4 rounded-md border border-white/20 shrink-0 shadow-inner"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.variantConfig?.secondaryColor && (
                        <span
                          className="w-2.5 h-2.5 rounded-sm border border-white/15 shrink-0"
                          style={{ backgroundColor: item.variantConfig.secondaryColor }}
                        />
                      )}
                    </div>
                    <div className="flex items-center gap-1 text-slate-500 group-hover:text-amber-400">
                      <CategoryIcon category={item.category} className="w-3.5 h-3.5" />
                      <GripVertical className="w-3 h-3 opacity-60" />
                    </div>
                  </div>

                  <span className="text-[11px] font-medium text-slate-100 leading-snug line-clamp-2">
                    {item.name}
                  </span>

                  <span className="text-[9px] font-mono uppercase tracking-wider text-slate-400">
                    {item.primitiveType.replace(/_/g, ' ')}
                  </span>
                </button>
              ))}
            </div>

            {displayedItems.length < filteredItems.length && (
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                className="w-full py-2 rounded-xl bg-[#181d2a] hover:bg-[#22293b] border border-white/12 text-xs font-semibold text-amber-300 cursor-pointer"
              >
                Load More ({filteredItems.length - displayedItems.length} remaining)
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
