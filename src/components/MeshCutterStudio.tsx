import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  CarFront,
  Check,
  DoorOpen,
  Download,
  Eye,
  EyeOff,
  Flame,
  Hand,
  Layers,
  Magnet,
  Maximize2,
  MousePointerClick,
  Move,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Scissors,
  Send,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Wrench,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { UploadedAssetFormat } from '../types/scene';
import { ForgeBlueprint } from '../types/forge';
import {
  CutterFileSummary,
  CutterTool,
  MAX_CUTTER_FILES,
  MeshCutterEngine,
} from '../three/cutterEngine';
import {
  CropBounds,
  DEFAULT_CROP_BOUNDS,
  ExportModelFormat,
  isFullCropBounds,
  triggerBlobDownload,
} from '../three/meshCutter';
import { buildRiggedModelFromBlueprint } from '../three/riggedForgeBuilder';
import { AxisGizmoWidget } from './AxisGizmoWidget';
import { CutterAiForgePanel } from './CutterAiForgePanel';

const CUTTER_UPLOAD_INPUT_ID = 'forge-cutter-upload-input';

const SUPPORTED_CUTTER_EXTS = new Set([
  'glb',
  'gltf',
  'obj',
  'fbx',
  'stl',
  'png',
  'jpg',
  'jpeg',
  'webp',
]);

function detectFormat(fileName: string): UploadedAssetFormat | null {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (!SUPPORTED_CUTTER_EXTS.has(ext)) return null;
  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp') {
    return 'image';
  }
  return ext as UploadedAssetFormat;
}

interface MeshCutterStudioProps {
  isLandscape: boolean;
  isDesktop: boolean;
  onBackToBuilder: () => void;
  onSendToBuilder: (file: File) => Promise<void> | void;
}

export const MeshCutterStudio: React.FC<MeshCutterStudioProps> = ({
  isLandscape,
  isDesktop,
  onBackToBuilder,
  onSendToBuilder,
}) => {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MeshCutterEngine | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const [files, setFiles] = useState<CutterFileSummary[]>([]);
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [tool, setTool] = useState<CutterTool>('move');
  const [panelMode, setPanelMode] = useState<'forge' | 'cut' | 'move'>('forge');
  const [cutMethod, setCutMethod] = useState<'slice' | 'parts'>('slice');
  const [draftCrop, setDraftCrop] = useState<CropBounds>({ ...DEFAULT_CROP_BOUNDS });
  const [exportFormat, setExportFormat] = useState<ExportModelFormat>('glb');
  const [nudgeStep, setNudgeStep] = useState<number>(0.5);
  const [anchorTargetId, setAnchorTargetId] = useState<string>('');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [zoomPct, setZoomPct] = useState(100);
  const [cameraQuat, setCameraQuat] = useState<[number, number, number, number]>([0, 0, 0, 1]);

  const showNotice = useCallback((msg: string, ms = 2600) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, ms);
  }, []);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new MeshCutterEngine(mount, {
      onFilesChanged: (nextFiles) => setFiles(nextFiles),
      onSelectionChanged: (fId, pId) => {
        setSelectedFileId(fId);
        setSelectedPartId(pId);
      },
      onZoomUpdated: (pct) => setZoomPct(pct),
      onCameraOrientation: (q) => setCameraQuat(q),
      onNotice: (msg) => showNotice(msg),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [showNotice]);

  const selectedFile = files.find((f) => f.id === selectedFileId) ?? null;

  // Keep draftCrop synced when switching between files
  useEffect(() => {
    if (selectedFile) {
      setDraftCrop({ ...selectedFile.cropBounds });
      const firstOther = files.find((f) => f.id !== selectedFile.id);
      setAnchorTargetId((curr) =>
        curr && curr !== selectedFile.id && files.some((f) => f.id === curr)
          ? curr
          : firstOther?.id ?? '',
      );
    } else {
      setDraftCrop({ ...DEFAULT_CROP_BOUNDS });
    }
  }, [selectedFileId, selectedFile?.cropBounds, files.length]);

  // Sync tap-part mode in Three.js engine when user opens Tap Part to Cut
  useEffect(() => {
    const tapActive = panelMode === 'cut' && cutMethod === 'parts';
    engineRef.current?.setTapPartMode(tapActive);
  }, [panelMode, cutMethod]);

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const engine = engineRef.current;
      if (!engine) return;

      const remainingSlots = MAX_CUTTER_FILES - engine.getFileCount();
      if (remainingSlots <= 0) {
        showNotice(`Limit of ${MAX_CUTTER_FILES} files reached. Remove one to add more.`, 3200);
        return;
      }

      const valid = Array.from(fileList).filter((f) => detectFormat(f.name) !== null);
      if (valid.length === 0) {
        showNotice('Supported files: .glb, .gltf, .obj, .fbx, .stl, .png, .jpg', 3200);
        return;
      }

      const toLoad = valid.slice(0, remainingSlots);
      setIsBusy(true);
      let loadedCount = 0;

      try {
        for (const file of toLoad) {
          const fmt = detectFormat(file.name);
          if (!fmt) continue;
          setNotice(`Loading ${file.name}…`);
          const buffer = await file.arrayBuffer();
          await engine.addUploadedFile(file.name, buffer, fmt, file.type || 'image/png');
          loadedCount += 1;
        }
        if (valid.length > remainingSlots) {
          showNotice(
            `Loaded ${loadedCount} file(s). Max ${MAX_CUTTER_FILES} files allowed in workshop.`,
            3400,
          );
        } else if (loadedCount > 0) {
          showNotice(
            `Loaded ${loadedCount} file${loadedCount > 1 ? 's' : ''} — cut or drag, then tap Save Part`,
            3000,
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load file.';
        showNotice(msg, 3600);
      } finally {
        setIsBusy(false);
      }
    },
    [showNotice],
  );

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void handleUploadFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleUploadFiles(e.dataTransfer.files);
    }
  };

  const updateCropAxis = (key: keyof CropBounds, val: number) => {
    if (!selectedFileId) return;
    const minGap = 0.04;
    setDraftCrop((prev) => {
      const next = { ...prev, [key]: val };
      if (key === 'minX' && next.minX > next.maxX - minGap) next.minX = next.maxX - minGap;
      if (key === 'maxX' && next.maxX < next.minX + minGap) next.maxX = next.minX + minGap;
      if (key === 'minY' && next.minY > next.maxY - minGap) next.minY = next.maxY - minGap;
      if (key === 'maxY' && next.maxY < next.minY + minGap) next.maxY = next.minY + minGap;
      if (key === 'minZ' && next.minZ > next.maxZ - minGap) next.minZ = next.maxZ - minGap;
      if (key === 'maxZ' && next.maxZ < next.minZ + minGap) next.maxZ = next.minZ + minGap;
      engineRef.current?.previewCropBox(selectedFileId, next);
      return next;
    });
  };

  const handleApplyCrop = () => {
    if (!selectedFileId) return;
    engineRef.current?.applyCrop(selectedFileId, draftCrop);
    showNotice('Cut applied! You can Undo, cut more, or Save & Download.');
  };

  const handleExportDownload = async (onlySelected = false) => {
    const engine = engineRef.current;
    if (!engine || files.length === 0) return;
    setIsBusy(true);
    try {
      const baseName =
        onlySelected && selectedFile
          ? `${selectedFile.name}-cut`
          : files.length > 1
            ? `joined-${files.length}-models`
            : `${files[0].name}-cut`;
      const { blob, filename } = await engine.exportJoinedModel(exportFormat, {
        onlyFileId: onlySelected && selectedFile ? selectedFile.id : undefined,
        baseName,
      });
      triggerBlobDownload(blob, filename);
      showNotice(`Downloaded ${filename}`, 3200);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed.';
      showNotice(msg, 3400);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSendCombinedToBuilder = async () => {
    const engine = engineRef.current;
    if (!engine || files.length === 0) return;
    setIsBusy(true);
    try {
      const baseName =
        files.length > 1 ? `joined-${files.length}-parts` : `${files[0].name}-edited`;
      const { blob, filename } = await engine.exportJoinedModel('glb', { baseName });
      const generatedFile = new File([blob], filename, { type: 'model/gltf-binary' });
      await onSendToBuilder(generatedFile);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not send to Builder.';
      showNotice(msg, 3400);
    } finally {
      setIsBusy(false);
    }
  };

  const handleForgedBlueprint = useCallback(
    (bp: ForgeBlueprint, animeStyle: boolean) => {
      const engine = engineRef.current;
      if (!engine) return;
      try {
        const rigged = buildRiggedModelFromBlueprint(bp);
        const summary = engine.addRiggedForgeResult(rigged, animeStyle);
        showNotice(
          `Forged #${summary.fileNumber} "${summary.name}"! Try Doors, Bonnet, Boot or Cut & Shorten.`,
          3400,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not build forged model.';
        showNotice(msg, 3400);
      }
    },
    [showNotice],
  );

  const handleLoadedRemoteGlb = useCallback(
    async (fileName: string, buffer: ArrayBuffer, animeStyle: boolean) => {
      const engine = engineRef.current;
      if (!engine) return;
      const summary = await engine.addUploadedFile(
        fileName,
        buffer,
        'glb',
        'model/gltf-binary',
        animeStyle,
      );
      showNotice(`Loaded #${summary.fileNumber} onto workbench!`, 2800);
    },
    [showNotice],
  );

  const handleHeaderTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    swipeStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleHeaderTouchEnd = (e: React.TouchEvent) => {
    if (!swipeStartRef.current) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - swipeStartRef.current.x;
    const dy = Math.abs(t.clientY - swipeStartRef.current.y);
    swipeStartRef.current = null;
    if (dx > 90 && dy < 50) {
      onBackToBuilder();
    }
  };

  const visibleCount = files.filter((f) => f.visible).length;
  const savedCount = files.filter((f) => f.saved).length;
  const draftDiffers =
    selectedFile !== null &&
    (Math.abs(draftCrop.minX - selectedFile.cropBounds.minX) > 0.005 ||
      Math.abs(draftCrop.maxX - selectedFile.cropBounds.maxX) > 0.005 ||
      Math.abs(draftCrop.minY - selectedFile.cropBounds.minY) > 0.005 ||
      Math.abs(draftCrop.maxY - selectedFile.cropBounds.maxY) > 0.005 ||
      Math.abs(draftCrop.minZ - selectedFile.cropBounds.minZ) > 0.005 ||
      Math.abs(draftCrop.maxZ - selectedFile.cropBounds.maxZ) > 0.005);

  const selectedPart =
    selectedFile?.parts.find((p) => p.partId === selectedPartId) ?? null;

  return (
    <div
      style={{ paddingBottom: 'var(--sab)' }}
      className="w-full h-full flex flex-col bg-[#080d14] text-slate-100 overflow-hidden select-none"
    >
      {/* NO accept attribute so iOS Safari Files allows picking .glb/.gltf/.obj/.fbx/.stl */}
      <input
        id={CUTTER_UPLOAD_INPUT_ID}
        type="file"
        multiple
        onChange={handleFileInput}
        className="sr-only"
      />

      {/* Distinct Workshop Header (Swipe right on header or tap Back to return to Builder) */}
      <header
        onTouchStart={handleHeaderTouchStart}
        onTouchEnd={handleHeaderTouchEnd}
        style={{ paddingLeft: 'var(--sal)', paddingRight: 'max(0.75rem, var(--sar))' }}
        className="h-12 shrink-0 bg-[#0b131e] border-b border-cyan-500/25 px-2.5 flex items-center justify-between gap-2 z-20"
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBackToBuilder}
            className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg bg-[#131f2e] hover:bg-[#1a2a3e] border border-white/12 text-xs font-semibold text-slate-200 cursor-pointer shrink-0"
            title="Return to AI Chat & Scene Builder"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden sm:inline">Back to Builder</span>
            <span className="sm:hidden">Builder</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center shrink-0">
              <Scissors className="w-3.5 h-3.5 text-cyan-300" />
            </div>
            <div className="min-w-0">
              <h1
                className="text-xs sm:text-sm font-bold text-white truncate leading-tight"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                3D Cutter &amp; Joiner
              </h1>
            </div>
          </div>

          <span className="px-2 py-0.5 rounded-md bg-cyan-500/12 border border-cyan-400/25 text-[11px] font-mono text-cyan-200 shrink-0">
            {files.length}/{MAX_CUTTER_FILES}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <label
            htmlFor={CUTTER_UPLOAD_INPUT_ID}
            className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              files.length >= MAX_CUTTER_FILES
                ? 'bg-slate-700 text-slate-400 pointer-events-none'
                : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Upload</span>
            <span className="hidden md:inline">({MAX_CUTTER_FILES - files.length} left)</span>
          </label>

          {files.length > 0 && (
            <button
              type="button"
              disabled={isBusy || visibleCount === 0}
              onClick={() => void handleExportDownload(false)}
              className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 text-xs font-bold cursor-pointer shrink-0"
              title="Download joined or cut model right now"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {files.length > 1 ? 'Join & Download' : 'Download'}
              </span>
              <span className="uppercase font-mono text-[10px]">.{exportFormat}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Split Area: Left Workshop Panel + Right 3D Workbench */}
      <div
        className={`flex-1 min-h-0 flex overflow-hidden ${
          isLandscape ? 'flex-row' : 'flex-col-reverse'
        }`}
      >
        {/* Workshop Controls Sidebar */}
        <aside
          style={{ paddingLeft: 'var(--sal)' }}
          className={
            isDesktop
              ? 'w-[370px] shrink-0 h-full border-r border-cyan-500/15 bg-[#0b111a] flex flex-col min-h-0'
              : isLandscape
                ? 'w-[44%] min-w-[270px] shrink-0 h-full border-r border-cyan-500/15 bg-[#0b111a] flex flex-col min-h-0'
                : 'w-full h-[53%] shrink-0 border-t border-cyan-500/15 bg-[#0b111a] flex flex-col min-h-0'
          }
        >
          {/* Uploaded Files Strip (Up to 20 files + Save Part button) */}
          <div className="p-2.5 border-b border-white/10 space-y-2 shrink-0 bg-[#0d1520]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300/90 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" />
                <span>Parts ({files.length}/20)</span>
                {savedCount > 0 && (
                  <span className="text-[10px] font-mono text-emerald-400">
                    · {savedCount} saved
                  </span>
                )}
              </span>

              <label
                htmlFor={CUTTER_UPLOAD_INPUT_ID}
                className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Add File</span>
              </label>
            </div>

            {files.length === 0 ? (
              <div className="rounded-xl border border-dashed border-cyan-500/30 bg-[#091019] p-3 text-center">
                <p className="text-xs text-slate-300">
                  Upload 1 to 20 3D files, cut or shorten parts, drag near each other, save &amp; download joined.
                </p>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {files.map((f) => {
                  const active = f.id === selectedFileId;
                  return (
                    <div
                      key={f.id}
                      onClick={() => engineRef.current?.selectFile(f.id)}
                      className={`shrink-0 flex items-center gap-1.5 pl-2 pr-1.5 py-1.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                        active
                          ? 'bg-cyan-500/18 border-cyan-400 text-white'
                          : 'bg-[#121c2a] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          f.saved ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                        title={f.saved ? 'Part saved' : 'Not saved yet'}
                      />
                      <span className="font-mono text-[11px] text-cyan-300">
                        #{f.fileNumber}
                      </span>
                      <span className="max-w-[85px] truncate font-medium">{f.name}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          engineRef.current?.toggleVisibleFile(f.id);
                        }}
                        className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                        title={f.visible ? 'Hide part' : 'Show part'}
                      >
                        {f.visible ? (
                          <Eye className="w-3 h-3" />
                        ) : (
                          <EyeOff className="w-3 h-3 text-slate-600" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          engineRef.current?.removeFile(f.id);
                        }}
                        className="p-0.5 text-slate-400 hover:text-red-400 cursor-pointer"
                        title="Remove file"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Save Part + Upload Next quick bar for selected file */}
            {selectedFile && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const nextSaved = !selectedFile.saved;
                    engineRef.current?.toggleSaveFile(selectedFile.id, nextSaved);
                    if (nextSaved) {
                      showNotice(
                        `Saved #${selectedFile.fileNumber} ${selectedFile.name}! Upload another file or join now.`,
                        3000,
                      );
                    }
                  }}
                  className={`flex-1 h-8 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer transition-colors ${
                    selectedFile.saved
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                      : 'bg-amber-500 hover:bg-amber-400 border-amber-400 text-slate-950'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {selectedFile.saved
                      ? `Saved #${selectedFile.fileNumber} ✓`
                      : `Save Part #${selectedFile.fileNumber}`}
                  </span>
                </button>

                <label
                  htmlFor={CUTTER_UPLOAD_INPUT_ID}
                  className="h-8 px-2.5 rounded-lg bg-[#152233] hover:bg-[#1c2d42] border border-cyan-400/35 text-xs font-semibold text-cyan-200 flex items-center gap-1 cursor-pointer shrink-0"
                  title="Upload next file to join with this part"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>+ Next</span>
                </label>
              </div>
            )}
          </div>

          {/* Primary Tool Tabs: AI Forge | Cut & Shorten | Move & Join */}
          <div className="px-2.5 py-2 border-b border-white/10 grid grid-cols-3 gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setPanelMode('forge')}
              className={`h-8 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                panelMode === 'forge'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-[#121b27] text-slate-300 hover:text-white border border-white/8'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Forge</span>
            </button>
            <button
              type="button"
              onClick={() => setPanelMode('cut')}
              className={`h-8 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                panelMode === 'cut'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'bg-[#121b27] text-slate-300 hover:text-white border border-white/8'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Cut</span>
            </button>
            <button
              type="button"
              onClick={() => setPanelMode('move')}
              className={`h-8 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                panelMode === 'move'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'bg-[#121b27] text-slate-300 hover:text-white border border-white/8'
              }`}
            >
              <Move className="w-3.5 h-3.5" />
              <span>Move/Join</span>
            </button>
          </div>

          {/* Scrollable Tool Content */}
          <div
            className={
              panelMode === 'forge'
                ? 'flex-1 min-h-0 flex flex-col p-2.5 overflow-hidden'
                : 'flex-1 min-h-0 overflow-y-auto p-2.5 space-y-3'
            }
          >
            {panelMode === 'forge' ? (
              <CutterAiForgePanel
                onForgedBlueprint={handleForgedBlueprint}
                onLoadedRemoteGlb={handleLoadedRemoteGlb}
                onNotice={showNotice}
              />
            ) : !selectedFile ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-6 px-3 space-y-3">
                <Box className="w-9 h-9 text-cyan-400/70" />
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-white">No file selected yet</p>
                  <p className="text-[11px] text-slate-400">
                    Upload a GLB/GLTF/OBJ/FBX/STL file, or open AI Forge to turn any photo into an animated anime 3D model.
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap justify-center">
                  <label
                    htmlFor={CUTTER_UPLOAD_INPUT_ID}
                    className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Choose Files</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setPanelMode('forge')}
                    className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>AI Photo Forge</span>
                  </button>
                </div>
              </div>
            ) : panelMode === 'cut' ? (
              <div className="space-y-3">
                {/* Sub-mode switcher: Slice / Shorten vs Tap Part */}
                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-[#070b11] border border-white/10">
                  <button
                    type="button"
                    onClick={() => setCutMethod('slice')}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      cutMethod === 'slice'
                        ? 'bg-[#172334] text-cyan-300 border border-cyan-500/35'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Slice / Shorten Box
                  </button>
                  <button
                    type="button"
                    onClick={() => setCutMethod('parts')}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer flex items-center justify-center gap-1 ${
                      cutMethod === 'parts'
                        ? 'bg-[#172334] text-rose-300 border border-rose-400/35'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <MousePointerClick className="w-3 h-3" />
                    <span>Tap Part ({selectedFile.parts.length})</span>
                  </button>
                </div>

                {/* Undo + Reset Actions */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!selectedFile.canUndo}
                    onClick={() => engineRef.current?.undoFileEdit(selectedFile.id)}
                    className="flex-1 h-8 rounded-lg bg-[#131d2b] hover:bg-[#1a283b] disabled:opacity-35 border border-white/10 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Undo Cut</span>
                  </button>
                  <button
                    type="button"
                    disabled={!selectedFile.canReset && isFullCropBounds(draftCrop)}
                    onClick={() => {
                      setDraftCrop({ ...DEFAULT_CROP_BOUNDS });
                      engineRef.current?.previewCropBox(selectedFile.id, DEFAULT_CROP_BOUNDS);
                      engineRef.current?.resetFileCuts(selectedFile.id);
                    }}
                    className="flex-1 h-8 rounded-lg bg-[#131d2b] hover:bg-[#1a283b] disabled:opacity-35 border border-white/10 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                    <span>Reset All</span>
                  </button>
                </div>

                {cutMethod === 'slice' ? (
                  <div className="space-y-2.5 bg-[#101824] border border-white/10 rounded-xl p-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-200">
                        Shorten &amp; Trim Edges
                      </span>
                      <span className="font-mono text-cyan-300">
                        {selectedFile.boxSize[0]}×{selectedFile.boxSize[1]}×{selectedFile.boxSize[2]}m
                      </span>
                    </div>

                    {/* Length / X Axis */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-300">
                        <span>Width (Left / Right)</span>
                        <span className="font-mono text-cyan-300">
                          {Math.round(draftCrop.minX * 100)}% – {Math.round(draftCrop.maxX * 100)}%
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="range"
                          min={0}
                          max={0.95}
                          step={0.01}
                          value={draftCrop.minX}
                          onChange={(e) => updateCropAxis('minX', parseFloat(e.target.value))}
                          className="w-full accent-cyan-400"
                          title="Cut Left Side"
                        />
                        <input
                          type="range"
                          min={0.05}
                          max={1}
                          step={0.01}
                          value={draftCrop.maxX}
                          onChange={(e) => updateCropAxis('maxX', parseFloat(e.target.value))}
                          className="w-full accent-cyan-400"
                          title="Cut Right Side"
                        />
                      </div>
                    </div>

                    {/* Height / Y Axis */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-300">
                        <span>Height (Bottom / Top)</span>
                        <span className="font-mono text-cyan-300">
                          {Math.round(draftCrop.minY * 100)}% – {Math.round(draftCrop.maxY * 100)}%
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="range"
                          min={0}
                          max={0.95}
                          step={0.01}
                          value={draftCrop.minY}
                          onChange={(e) => updateCropAxis('minY', parseFloat(e.target.value))}
                          className="w-full accent-cyan-400"
                          title="Cut Bottom"
                        />
                        <input
                          type="range"
                          min={0.05}
                          max={1}
                          step={0.01}
                          value={draftCrop.maxY}
                          onChange={(e) => updateCropAxis('maxY', parseFloat(e.target.value))}
                          className="w-full accent-cyan-400"
                          title="Shorten Top"
                        />
                      </div>
                    </div>

                    {/* Depth / Z Axis */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-300">
                        <span>Depth (Back / Front)</span>
                        <span className="font-mono text-cyan-300">
                          {Math.round(draftCrop.minZ * 100)}% – {Math.round(draftCrop.maxZ * 100)}%
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="range"
                          min={0}
                          max={0.95}
                          step={0.01}
                          value={draftCrop.minZ}
                          onChange={(e) => updateCropAxis('minZ', parseFloat(e.target.value))}
                          className="w-full accent-cyan-400"
                          title="Shorten Back"
                        />
                        <input
                          type="range"
                          min={0.05}
                          max={1}
                          step={0.01}
                          value={draftCrop.maxZ}
                          onChange={(e) => updateCropAxis('maxZ', parseFloat(e.target.value))}
                          className="w-full accent-cyan-400"
                          title="Shorten Front"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!draftDiffers}
                      onClick={handleApplyCrop}
                      className="w-full h-9 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      <span>Apply Cut to #{selectedFile.fileNumber}</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 bg-[#101824] border border-white/10 rounded-xl p-2.5">
                    <p className="text-[11px] text-slate-300">
                      Tap directly on any piece of <span className="text-cyan-300 font-semibold">#{selectedFile.fileNumber}</span> in 3D or select below to remove unwanted parts:
                    </p>

                    {selectedPart && selectedPart.visible && (
                      <div className="p-2 rounded-lg bg-rose-500/15 border border-rose-400/40 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-rose-200 truncate">
                            {selectedPart.name}
                          </div>
                          <div className="text-[10px] font-mono text-rose-300/80">
                            {selectedPart.triangleCount.toLocaleString()} tris
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            engineRef.current?.removeSubPart(selectedFile.id, selectedPart.partId)
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold shrink-0 cursor-pointer"
                        >
                          Remove Part
                        </button>
                      </div>
                    )}

                    <div className="max-h-48 overflow-y-auto space-y-1 pr-0.5">
                      {selectedFile.parts.map((part) => {
                        const isSel = part.partId === selectedPartId;
                        return (
                          <div
                            key={part.partId}
                            onClick={() =>
                              part.visible &&
                              engineRef.current?.selectPart(selectedFile.id, part.partId)
                            }
                            className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border text-xs cursor-pointer ${
                              !part.visible
                                ? 'bg-[#0b1018] border-white/5 text-slate-500 opacity-65'
                                : isSel
                                  ? 'bg-rose-500/18 border-rose-400/60 text-white'
                                  : 'bg-[#0c131e] border-white/8 text-slate-200 hover:border-white/20'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className={`truncate font-medium ${!part.visible ? 'line-through' : ''}`}>
                                {part.name}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                {part.triangleCount.toLocaleString()} tris
                              </div>
                            </div>

                            {part.visible ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  engineRef.current?.removeSubPart(selectedFile.id, part.partId);
                                }}
                                className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white text-[10px] font-bold shrink-0 cursor-pointer"
                              >
                                Cut
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  engineRef.current?.restoreSubPart(selectedFile.id, part.partId);
                                }}
                                className="px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-slate-950 text-[10px] font-bold shrink-0 cursor-pointer"
                              >
                                Restore
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Move & Join Tab */
              <div className="space-y-2.5">
                {/* Gizmo Mode Buttons */}
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'hand', label: 'Orbit', Icon: Hand },
                      { id: 'move', label: 'Move', Icon: Move },
                      { id: 'rotate', label: 'Rotate', Icon: RotateCw },
                      { id: 'scale', label: 'Scale', Icon: Maximize2 },
                    ] as { id: CutterTool; label: string; Icon: React.FC<{ className?: string }> }[]
                  ).map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setTool(id);
                        engineRef.current?.setGizmoTool(id);
                      }}
                      className={`py-1.5 rounded-lg border text-[11px] font-semibold flex flex-col items-center gap-0.5 cursor-pointer ${
                        tool === id
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-[#101824] border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                {/* Hand Directional Nudge Pad (Up / Down / Left / Right / Fwd / Back) */}
                <div className="bg-[#101824] border border-white/10 rounded-xl p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-200">
                      Drag or Nudge #{selectedFile.fileNumber}
                    </span>
                    <div className="flex items-center gap-1">
                      {[0.1, 0.5, 1].map((step) => (
                        <button
                          key={step}
                          type="button"
                          onClick={() => setNudgeStep(step)}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono cursor-pointer ${
                            nudgeStep === step
                              ? 'bg-cyan-500 text-slate-950 font-bold'
                              : 'bg-[#162131] text-slate-300'
                          }`}
                        >
                          {step}m
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        engineRef.current?.nudgeFilePosition(selectedFile.id, 0, nudgeStep, 0)
                      }
                      className="h-8 rounded-lg bg-[#162232] hover:bg-[#1f3047] border border-white/10 text-xs font-semibold text-cyan-200 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                      <span>Up</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        engineRef.current?.nudgeFilePosition(selectedFile.id, 0, 0, -nudgeStep)
                      }
                      className="h-8 rounded-lg bg-[#162232] hover:bg-[#1f3047] border border-white/10 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <span>Back</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        engineRef.current?.nudgeFilePosition(selectedFile.id, 0, -nudgeStep, 0)
                      }
                      className="h-8 rounded-lg bg-[#162232] hover:bg-[#1f3047] border border-white/10 text-xs font-semibold text-amber-200 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                      <span>Down</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        engineRef.current?.nudgeFilePosition(selectedFile.id, -nudgeStep, 0, 0)
                      }
                      className="h-8 rounded-lg bg-[#162232] hover:bg-[#1f3047] border border-white/10 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Left</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        engineRef.current?.nudgeFilePosition(selectedFile.id, 0, 0, nudgeStep)
                      }
                      className="h-8 rounded-lg bg-[#162232] hover:bg-[#1f3047] border border-white/10 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <span>Front</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        engineRef.current?.nudgeFilePosition(selectedFile.id, nudgeStep, 0, 0)
                      }
                      className="h-8 rounded-lg bg-[#162232] hover:bg-[#1f3047] border border-white/10 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <span>Right</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => engineRef.current?.rotateFile90(selectedFile.id)}
                      className="h-8 rounded-lg bg-[#162232] hover:bg-[#1f3047] border border-white/10 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Turn 90°</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.snapFileToFloor(selectedFile.id)}
                      className="h-8 rounded-lg bg-[#162232] hover:bg-[#1f3047] border border-white/10 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ArrowDownToLine className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Rest on Floor</span>
                    </button>
                  </div>
                </div>

                {/* Quick Snap Near Another File */}
                {files.length > 1 && (
                  <div className="bg-[#101824] border border-white/10 rounded-xl p-2.5 space-y-2">
                    <span className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
                      <Magnet className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Bring Near Another File</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={anchorTargetId}
                        onChange={(e) => setAnchorTargetId(e.target.value)}
                        className="flex-1 h-8 rounded-lg bg-[#080e16] border border-white/12 px-2 text-xs text-slate-200"
                      >
                        {files
                          .filter((f) => f.id !== selectedFile.id)
                          .map((other) => (
                            <option key={other.id} value={other.id}>
                              #{other.fileNumber} {other.name}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        disabled={!anchorTargetId}
                        onClick={() =>
                          anchorTargetId &&
                          engineRef.current?.snapFileNextTo(selectedFile.id, anchorTargetId)
                        }
                        className="h-8 px-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-bold cursor-pointer shrink-0"
                      >
                        Snap Near
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Sticky Bottom Export & Send to Builder Footer */}
          <div className="p-2.5 border-t border-white/10 bg-[#0d1520] space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-300">Export Format</span>
              <div className="flex items-center gap-1 bg-[#080d14] p-0.5 rounded-lg border border-white/10">
                {(['glb', 'obj', 'stl'] as ExportModelFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setExportFormat(fmt)}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono uppercase cursor-pointer ${
                      exportFormat === fmt
                        ? 'bg-cyan-500 text-slate-950 font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    .{fmt}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isBusy || visibleCount === 0}
                onClick={() => void handleExportDownload(false)}
                className="flex-1 h-9 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>
                  {visibleCount > 1
                    ? `Join ${visibleCount} & Download .${exportFormat.toUpperCase()}`
                    : `Download .${exportFormat.toUpperCase()}`}
                </span>
              </button>

              {visibleCount > 1 && selectedFile && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleExportDownload(true)}
                  className="h-9 px-2.5 rounded-xl bg-[#162232] hover:bg-[#1e2e44] border border-white/12 text-[11px] font-semibold text-slate-200 cursor-pointer shrink-0"
                  title="Download only the currently selected cut file"
                >
                  Only #{selectedFile.fileNumber}
                </button>
              )}
            </div>

            {visibleCount > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleSendCombinedToBuilder()}
                className="w-full h-8 rounded-lg bg-[#142233] hover:bg-[#1b2e45] border border-cyan-400/35 text-xs font-semibold text-cyan-200 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 text-cyan-400" />
                <span>Send Combined Model to Builder Scene</span>
              </button>
            )}
          </div>
        </aside>

        {/* Right 3D Workbench Viewport */}
        <div className="flex-1 min-w-0 min-h-0 p-1.5 sm:p-2 flex flex-col bg-[#080d14]">
          <div
            onDrop={handleDrop}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!isDraggingOver) setIsDraggingOver(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (e.currentTarget === e.target) setIsDraggingOver(false);
            }}
            className="relative flex-1 min-w-0 min-h-0 rounded-2xl border border-cyan-500/20 bg-[#090d12] overflow-hidden"
          >
            <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

            {/* Empty State Onboarding */}
            {files.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none p-4">
                <div className="pointer-events-auto max-w-sm rounded-2xl bg-[#0d1520]/92 border border-cyan-500/30 p-5 text-center space-y-3 shadow-2xl">
                  <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center mx-auto">
                    <Sparkles className="w-5 h-5 text-amber-300" />
                  </div>
                  <div className="space-y-1">
                    <h2
                      className="text-sm font-bold text-white"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Photo-to-3D AI, Free Vault &amp; Cutter
                    </h2>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Upload a photo in AI Forge to generate animated anime cars/houses with opening doors &amp; engine fans, load 3,900+ free GitHub models, or upload up to 20 3D files to cut &amp; join.
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setPanelMode('forge')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Open AI Forge</span>
                    </button>
                    <label
                      htmlFor={CUTTER_UPLOAD_INPUT_ID}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Upload 3D</span>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* Tap Part Mode Active Banner */}
            {panelMode === 'cut' && cutMethod === 'parts' && selectedFile && (
              <div className="absolute top-3 left-3 z-10 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0e1824]/92 border border-rose-400/40 text-xs shadow-lg">
                <MousePointerClick className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span className="text-slate-200">
                  {selectedPart && selectedPart.visible
                    ? `Selected: ${selectedPart.name}`
                    : 'Tap any piece on model to cut'}
                </span>
                {selectedPart && selectedPart.visible && (
                  <button
                    type="button"
                    onClick={() =>
                      engineRef.current?.removeSubPart(selectedFile.id, selectedPart.partId)
                    }
                    className="px-2 py-0.5 rounded bg-rose-500 hover:bg-rose-400 text-white font-bold cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            )}

            {/* Bottom-Left Live Rig & Anime Look Controls */}
            {selectedFile && (
              <div className="absolute bottom-3 left-3 z-10 flex items-center gap-1.5 flex-wrap max-w-[calc(100%-175px)]">
                <button
                  type="button"
                  onClick={() =>
                    engineRef.current?.setAnimeStyle(selectedFile.id, !selectedFile.animeStyle)
                  }
                  className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 shadow-lg cursor-pointer transition-colors ${
                    selectedFile.animeStyle
                      ? 'bg-fuchsia-500/25 border-fuchsia-400/60 text-fuchsia-200'
                      : 'bg-[#0e1622]/92 hover:bg-[#172334] border-white/15 text-slate-200'
                  }`}
                  title="Toggle real Anime Cel-Shading & ink outlines"
                >
                  <Flame className="w-3.5 h-3.5" />
                  <span>Anime</span>
                </button>

                {selectedFile.hasRigControls && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        engineRef.current?.setRigAnimationState(selectedFile.id, {
                          spinActive: !selectedFile.spinActive,
                        })
                      }
                      className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 shadow-lg cursor-pointer transition-colors ${
                        selectedFile.spinActive
                          ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                          : 'bg-[#0e1622]/92 hover:bg-[#172334] border-white/15 text-slate-200'
                      }`}
                      title="Spin wheels, cooling fans, or GLB animations"
                    >
                      {selectedFile.spinActive ? (
                        <Pause className="w-3.5 h-3.5" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      <span>Spin</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        engineRef.current?.setRigAnimationState(selectedFile.id, {
                          doorsOpen: !selectedFile.doorsOpen,
                        })
                      }
                      className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 shadow-lg cursor-pointer transition-colors ${
                        selectedFile.doorsOpen
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-[#0e1622]/92 hover:bg-[#172334] border-white/15 text-slate-200'
                      }`}
                      title="Open / Close Doors"
                    >
                      <DoorOpen className="w-3.5 h-3.5" />
                      <span>Doors</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        engineRef.current?.setRigAnimationState(selectedFile.id, {
                          bonnetOpen: !selectedFile.bonnetOpen,
                        })
                      }
                      className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 shadow-lg cursor-pointer transition-colors ${
                        selectedFile.bonnetOpen
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-[#0e1622]/92 hover:bg-[#172334] border-white/15 text-slate-200'
                      }`}
                      title="Open / Close Bonnet (shows engine bay & cooling fans)"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      <span>Bonnet</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        engineRef.current?.setRigAnimationState(selectedFile.id, {
                          bootOpen: !selectedFile.bootOpen,
                        })
                      }
                      className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 shadow-lg cursor-pointer transition-colors ${
                        selectedFile.bootOpen
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-[#0e1622]/92 hover:bg-[#172334] border-white/15 text-slate-200'
                      }`}
                      title="Open / Close Boot / Trunk"
                    >
                      <CarFront className="w-3.5 h-3.5" />
                      <span>Boot</span>
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Bottom-Right Zoom & Axis Orientation Gizmo */}
            <div className="absolute bottom-3 right-3 z-10 flex items-end gap-2 pointer-events-none">
              <span className="px-2 py-1 rounded-lg bg-[#0e1622]/90 border border-white/10 text-[11px] font-mono text-slate-300">
                {zoomPct}%
              </span>
              <div className="flex flex-col gap-1 pointer-events-auto">
                <button
                  type="button"
                  onClick={() => engineRef.current?.zoomBy(0.65)}
                  className="w-8 h-8 rounded-lg bg-[#0e1622]/92 hover:bg-[#172334] border border-white/12 text-slate-200 flex items-center justify-center shadow-lg cursor-pointer"
                  title="Zoom In"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.zoomBy(1.45)}
                  className="w-8 h-8 rounded-lg bg-[#0e1622]/92 hover:bg-[#172334] border border-white/12 text-slate-200 flex items-center justify-center shadow-lg cursor-pointer"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
              </div>
              <AxisGizmoWidget
                cameraQuat={cameraQuat}
                onSelectAxis={(axis) => engineRef.current?.setCameraAxisView(axis)}
                onFocusOrReset={() => {
                  if (selectedFileId) {
                    engineRef.current?.focusFile(selectedFileId);
                  } else {
                    engineRef.current?.setCameraAxisView('iso');
                  }
                }}
              />
            </div>

            {notice && (
              <div className="absolute top-3 right-3 z-20 max-w-[80%] px-3 py-1.5 rounded-xl bg-[#0e1724]/95 border border-cyan-400/40 text-xs text-cyan-200 shadow-xl">
                {notice}
              </div>
            )}

            {isDraggingOver && (
              <div className="absolute inset-0 z-30 bg-[#080d14]/82 border-2 border-dashed border-cyan-400 flex items-center justify-center pointer-events-none">
                <div className="px-5 py-3 rounded-xl bg-[#0e1824] border border-cyan-400/35 text-center">
                  <p className="text-sm font-bold text-white">Drop files into 3D Cutter Workbench</p>
                  <p className="text-[11px] text-cyan-300 mt-0.5">
                    Up to {MAX_CUTTER_FILES} files · GLB · GLTF · OBJ · FBX · STL
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
