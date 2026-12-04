import React from 'react';
import {
  Box,
  Car,
  Crosshair,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Lightbulb,
  SlidersHorizontal,
  Trash2,
  Upload,
  Video,
  Code2,
} from 'lucide-react';
import { CameraTrackMode, SceneObjectRecord } from '../types/scene';

interface HierarchyPanelProps {
  objects: SceneObjectRecord[];
  selectedId: string | null;
  trackingTargetId: string | null;
  trackingMode: CameraTrackMode;
  uploadInputId: string;
  onSelect: (id: string) => void;
  onInspectObject?: (id: string) => void;
  onFocus: (id: string) => void;
  onTrackObject: (id: string | null, mode: CameraTrackMode) => void;
  onToggleVisible: (id: string) => void;
  onDelete: (id: string) => void;
}

export const HierarchyPanel: React.FC<HierarchyPanelProps> = ({
  objects,
  selectedId,
  trackingTargetId,
  trackingMode,
  uploadInputId,
  onSelect,
  onInspectObject,
  onFocus,
  onTrackObject,
  onToggleVisible,
  onDelete,
}) => {
  const fileCount = objects.filter((o) => o.kind === 'glb').length;

  return (
    <div className="flex flex-col h-full bg-[#11141c] text-slate-200 select-none">
      <div className="px-3 py-2 border-b border-white/10 flex items-center justify-between shrink-0">
        <span className="text-xs font-semibold tracking-wide text-slate-300">
          Scene Objects
        </span>
        <span className="text-[11px] text-slate-400 font-mono tabular-nums">
          {objects.length} items · {fileCount} files
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto py-1 divide-y divide-white/[0.04]">
        {objects.length === 0 && (
          <div className="px-4 py-6 text-center text-xs text-slate-500">
            Scene is empty. Upload a GLB/3D file below or add a vehicle/road in Assets.
          </div>
        )}

        {objects.map((obj) => {
          const isSelected = obj.id === selectedId;
          const isTracking = trackingTargetId === obj.id && trackingMode !== 'off';
          const hasScript = Boolean(obj.script?.enabled);

          return (
            <div
              key={obj.id}
              onClick={() => onSelect(obj.id)}
              className={`group flex items-center justify-between gap-1.5 px-2.5 py-2 cursor-pointer transition-colors ${
                isSelected
                  ? 'bg-amber-500/15 text-white'
                  : 'hover:bg-white/[0.04] text-slate-300'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {obj.kind === 'glb' && obj.fileNumber !== undefined ? (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold tabular-nums shrink-0 ${
                      isSelected
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-[#1b2333] text-amber-400 border border-amber-500/30'
                    }`}
                  >
                    #{obj.fileNumber}
                  </span>
                ) : obj.kind === 'light' ? (
                  <Lightbulb className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                ) : obj.role === 'drivable' ? (
                  <Car className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                ) : obj.fileFormat === 'image' ? (
                  <ImageIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Box className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}

                <span className="text-xs truncate font-medium">{obj.name}</span>
                {hasScript && (
                  <Code2
                    className="w-3 h-3 text-emerald-400 shrink-0"
                    aria-label="Script active"
                  />
                )}
              </div>

              <div
                className="flex items-center gap-0.5 shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                {onInspectObject && (
                  <button
                    type="button"
                    onClick={() => onInspectObject(obj.id)}
                    className="p-1 rounded text-slate-400 hover:text-amber-300 hover:bg-white/10 transition-colors cursor-pointer"
                    title="Inspect transform, scripts & material"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onTrackObject(isTracking ? null : obj.id, isTracking ? 'off' : 'chase')
                  }
                  className={`p-1 rounded transition-colors cursor-pointer ${
                    isTracking
                      ? 'text-sky-400 bg-sky-500/15'
                      : 'text-slate-400 hover:text-sky-300 hover:bg-white/10'
                  }`}
                  title={isTracking ? 'Stop camera tracking' : 'Track object with camera'}
                >
                  <Video className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onFocus(obj.id)}
                  className="p-1 rounded text-slate-400 hover:text-amber-300 hover:bg-white/10 transition-colors cursor-pointer"
                  title="Focus & zoom to object"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleVisible(obj.id)}
                  className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  title={obj.visible ? 'Hide object' : 'Show object'}
                >
                  {obj.visible ? (
                    <Eye className="w-3.5 h-3.5" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 text-slate-600" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(obj.id)}
                  className="p-1 rounded text-slate-400 hover:text-red-400 hover:bg-white/10 transition-colors cursor-pointer"
                  title="Delete object"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Direct iOS-safe <label htmlFor> Upload trigger */}
      <div className="p-2.5 border-t border-white/10 shrink-0">
        <label
          htmlFor={uploadInputId}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-dashed border-amber-500/40 hover:border-amber-400 bg-[#161a25] hover:bg-[#1c2230] text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5 text-amber-400" />
          <span>Upload File (#{fileCount + 1}+)</span>
        </label>
      </div>
    </div>
  );
};
