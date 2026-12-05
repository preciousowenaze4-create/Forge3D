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
  Minimize2,
  MousePointerClick,
  Move,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Scissors,
  Search,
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
  CompressionLevel,
  CropBounds,
  DEFAULT_CROP_BOUNDS,
  ExportModelFormat,
  isFullCropBounds,
  triggerBlobDownload,
} from '../three/meshCutter';
import { buildRiggedModelFromBlueprint } from '../three/riggedForgeBuilder';
import { AxisGizmoWidget } from './AxisGizmoWidget';
import { CutterAiForgePanel } from './CutterAiForgePanel';
import { CutterVaultPanel } from './CutterVaultPanel';

const CUTTER_UPLOAD_INPUT_ID = 'forge-cutter-upload-input';

export type StudioDockTab = 'preview' | 'chat' | 'vault' | 'cut' | 'join';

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
  const [activeTab, setActiveTab] = useState<StudioDockTab>('chat');
  const [cutSubMode, setCutSubMode] = useState<'slice' | 'parts' | 'compress'>('slice');
  const [compressResult, setCompressResult] = useState<string | null>(null);
  const [draftCrop, setDraftCrop] = useState<CropBounds>({ ...DEFAULT_CROP_BOUNDS });
  const [exportFormat, setExportFormat] = useState<ExportModelFormat>('glb');
  const [nudgeStep, setNudgeStep] = useState<number>(0.5);
  const [anchorTargetId, setAnchorTargetId] = useState<string>('');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [zoomPct, setZoomPct] = useState(100);
  const [cameraQuat, setCameraQuat] = useState<[number, number, number, number]>([0, 0, 0, 1]);

  const showNotice = useCallback((msg: string, ms = 2500) => {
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

  useEffect(() => {
    const tapActive = activeTab === 'cut' && cutSubMode === 'parts';
    engineRef.current?.setTapPartMode(tapActive);
  }, [activeTab, cutSubMode]);

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const engine = engineRef.current;
      if (!engine) return;

      const remainingSlots = MAX_CUTTER_FILES - engine.getFileCount();
      if (remainingSlots <= 0) {
        showNotice(`Limit of ${MAX_CUTTER_FILES} files reached.`, 3000);
        return;
      }

      const valid = Array.from(fileList).filter((f) => detectFormat(f.name) !== null);
      if (valid.length === 0) {
        showNotice('Supported: .glb, .gltf, .obj, .fbx, .stl, .png, .jpg', 3000);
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
        if (loadedCount > 0) {
          if (activeTab === 'chat' || activeTab === 'vault') {
            setActiveTab('cut');
          }
          showNotice(
            `Loaded ${loadedCount} file${loadedCount > 1 ? 's' : ''}! Slice, compress, or save.`,
            2800,
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load file.';
        showNotice(msg, 3400);
      } finally {
        setIsBusy(false);
      }
    },
    [activeTab, showNotice],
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
    showNotice('Cut applied! You can Undo, compress, or download.');
  };

  const handleCompress = (level: CompressionLevel) => {
    if (!selectedFileId) return;
    const stats = engineRef.current?.compressFile(selectedFileId, level);
    if (stats) {
      const pct =
        stats.before > 0
          ? Math.max(0, Math.round(((stats.before - stats.after) / stats.before) * 100))
          : 0;
      const msg = `${stats.before.toLocaleString()} → ${stats.after.toLocaleString()} tris (${pct}% lighter)`;
      setCompressResult(msg);
      showNotice(`Compressed: ${msg}`, 3200);
    }
  };

  const handleExportDownload = async (onlySelected = false, forcedFormat?: ExportModelFormat) => {
    const engine = engineRef.current;
    if (!engine || files.length === 0) return;
    const fmt = forcedFormat ?? exportFormat;
    setIsBusy(true);
    try {
      const baseName =
        onlySelected && selectedFile
          ? `${selectedFile.name}-edited`
          : files.length > 1
            ? `joined-${files.length}-models`
            : `${files[0].name}-edited`;
      const { blob, filename } = await engine.exportJoinedModel(fmt, {
        onlyFileId: onlySelected && selectedFile ? selectedFile.id : undefined,
        baseName,
      });
      triggerBlobDownload(blob, filename);
      showNotice(`Downloaded ${filename}`, 3000);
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
    (bp: ForgeBlueprint, animeStyle: boolean, replaceCurrent: boolean) => {
      const engine = engineRef.current;
      if (!engine) return;
      try {
        const rigged = buildRiggedModelFromBlueprint(bp);
        const summary =
          replaceCurrent && selectedFileId
            ? engine.replaceWithRiggedForgeResult(selectedFileId, rigged, animeStyle)
            : engine.addRiggedForgeResult(rigged, animeStyle);
        showNotice(`Built #${summary.fileNumber} "${summary.name}"`, 2600);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not build forged model.';
        showNotice(msg, 3400);
      }
    },
    [selectedFileId, showNotice],
  );

  const handleLoadedRemoteGlb = useCallback(
    async (
      fileName: string,
      buffer: ArrayBuffer,
      animeStyle: boolean,
      photoOptions?: { photoPreviewUrl?: string; blueprint?: ForgeBlueprint | null },
    ) => {
      const engine = engineRef.current;
      if (!engine) return;
      const summary = await engine.addUploadedFile(
        fileName,
        buffer,
        'glb',
        'model/gltf-binary',
        animeStyle,
        photoOptions,
      );
      showNotice(`Loaded #${summary.fileNumber}`, 2400);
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

  const isWide = isDesktop || isLandscape;
  const showSideDrawer = activeTab === 'cut' || activeTab === 'join';
  const showChatSplitPreview = activeTab === 'chat' && isWide;
  const showViewport = activeTab === 'preview' || showSideDrawer || showChatSplitPreview;

  return (
    <div className="w-full h-full flex flex-col bg-[#080d14] text-slate-100 overflow-hidden select-none">
      {/* NO accept attribute so iOS Safari Files allows picking .glb/.gltf/.obj/.fbx/.stl */}
      <input
        id={CUTTER_UPLOAD_INPUT_ID}
        type="file"
        multiple
        onChange={handleFileInput}
        className="sr-only"
      />

      {/* Safe-Area Top Header (Respects iPhone notch / PWA status bar!) */}
      <header
        onTouchStart={handleHeaderTouchStart}
        onTouchEnd={handleHeaderTouchEnd}
        style={{
          paddingTop: 'var(--sat)',
          paddingLeft: 'max(0.5rem, var(--sal))',
          paddingRight: 'max(0.5rem, var(--sar))',
        }}
        className="shrink-0 bg-[#0b131e] border-b border-cyan-500/20 z-20"
      >
        <div className="h-10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onBackToBuilder}
              className="inline-flex items-center gap-1 px-2 h-7 rounded-lg bg-[#142030] hover:bg-[#1b2c42] border border-white/12 text-[11px] font-semibold text-slate-200 cursor-pointer shrink-0"
              title="Return to Game Builder"
            >
              <ArrowLeft className="w-3 h-3 text-cyan-400" />
              <span>Builder</span>
            </button>

            <span
              className="text-xs font-bold text-white truncate"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              3D Studio
            </span>

            <span className="px-1.5 py-0.5 rounded bg-cyan-500/12 border border-cyan-400/25 text-[10px] font-mono text-cyan-200 shrink-0">
              {files.length}/{MAX_CUTTER_FILES}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <label
              htmlFor={CUTTER_UPLOAD_INPUT_ID}
              className={`inline-flex items-center gap-1 px-2 h-7 rounded-lg text-[11px] font-bold cursor-pointer ${
                files.length >= MAX_CUTTER_FILES
                  ? 'bg-slate-700 text-slate-400 pointer-events-none'
                  : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
              }`}
            >
              <Plus className="w-3 h-3" />
              <span>Upload</span>
            </label>

            {files.length > 0 && (
              <button
                type="button"
                disabled={isBusy || visibleCount === 0}
                onClick={() => void handleExportDownload(false)}
                className="inline-flex items-center gap-1 px-2 h-7 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 text-[11px] font-bold cursor-pointer shrink-0"
                title="Download active or joined model"
              >
                <Download className="w-3 h-3" />
                <span className="uppercase font-mono text-[10px]">.{exportFormat}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Stage */}
      <div
        className={`flex-1 min-h-0 flex overflow-hidden relative ${
          isWide ? 'flex-row' : 'flex-col-reverse'
        }`}
      >
        {/* Full-Screen Vault Search View */}
        {activeTab === 'vault' && (
          <div className="w-full h-full min-h-0 flex flex-col">
            <CutterVaultPanel
              onLoadedRemoteGlb={handleLoadedRemoteGlb}
              onSwitchToPreview={() => setActiveTab('preview')}
              onNotice={showNotice}
            />
          </div>
        )}

        {/* AI Photo-to-3D Chat View (Full height on Portrait, Left 48% on Landscape/Desktop) */}
        {activeTab === 'chat' && (
          <div
            className={
              isWide
                ? 'w-[48%] max-w-[480px] shrink-0 h-full border-r border-cyan-500/15 flex flex-col min-h-0'
                : 'w-full h-full flex flex-col min-h-0'
            }
          >
            <CutterAiForgePanel
              onForgedBlueprint={handleForgedBlueprint}
              onLoadedRemoteGlb={handleLoadedRemoteGlb}
              onSwitchTab={(tab) => setActiveTab(tab)}
              onDownloadActiveGlb={() => handleExportDownload(true, 'glb')}
              onNotice={showNotice}
            />
          </div>
        )}

        {/* Cut / Compress or Join Drawer */}
        {showSideDrawer && (
          <aside
            style={{ paddingLeft: 'var(--sal)' }}
            className={
              isWide
                ? 'w-[340px] lg:w-[370px] shrink-0 h-full border-r border-cyan-500/15 bg-[#0b111a] flex flex-col min-h-0'
                : 'w-full h-[54%] shrink-0 border-t border-cyan-500/15 bg-[#0b111a] flex flex-col min-h-0'
            }
          >
            {/* Compact Files Strip (#1..20) */}
            <div className="px-2.5 py-2 border-b border-white/10 space-y-1.5 shrink-0 bg-[#0d1520]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300/90 flex items-center gap-1">
                  <Layers className="w-3 h-3" />
                  <span>Files ({files.length}/20)</span>
                  {savedCount > 0 && (
                    <span className="text-emerald-400">· {savedCount} saved</span>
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

              {files.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {files.map((f) => {
                    const active = f.id === selectedFileId;
                    return (
                      <div
                        key={f.id}
                        onClick={() => engineRef.current?.selectFile(f.id)}
                        className={`shrink-0 flex items-center gap-1 pl-2 pr-1 py-1 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                          active
                            ? 'bg-cyan-500/18 border-cyan-400 text-white'
                            : 'bg-[#121c2a] border-white/10 text-slate-300'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            f.saved ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                        />
                        <span className="font-mono text-[10px] text-cyan-300">#{f.fileNumber}</span>
                        <span className="max-w-[78px] truncate font-medium">{f.name}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            engineRef.current?.toggleVisibleFile(f.id);
                          }}
                          className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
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
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {selectedFile && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const nextSaved = !selectedFile.saved;
                      engineRef.current?.toggleSaveFile(selectedFile.id, nextSaved);
                      if (nextSaved) {
                        showNotice(`Saved #${selectedFile.fileNumber}! Upload more or join.`, 2500);
                      }
                    }}
                    className={`flex-1 h-7 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 border cursor-pointer ${
                      selectedFile.saved
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                        : 'bg-amber-500 hover:bg-amber-400 border-amber-400 text-slate-950'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                    <span>
                      {selectedFile.saved
                        ? `Saved #${selectedFile.fileNumber}`
                        : `Save #${selectedFile.fileNumber}`}
                    </span>
                  </button>
                  <label
                    htmlFor={CUTTER_UPLOAD_INPUT_ID}
                    className="h-7 px-2.5 rounded-lg bg-[#152233] hover:bg-[#1c2d42] border border-cyan-400/35 text-[11px] font-semibold text-cyan-200 flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Upload className="w-3 h-3" />
                    <span>+ Next</span>
                  </label>
                </div>
              )}
            </div>

            {/* Scrollable Body for Cut or Join */}
            <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5">
              {!selectedFile ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-4 px-3 space-y-2.5">
                  <Box className="w-8 h-8 text-cyan-400/70" />
                  <p className="text-xs text-slate-300">
                    Upload a 3D file (.glb, .obj, .fbx, .stl) to cut, compress, or join up to 20 files.
                  </p>
                  <label
                    htmlFor={CUTTER_UPLOAD_INPUT_ID}
                    className="px-3.5 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Choose 3D Files</span>
                  </label>
                </div>
              ) : activeTab === 'cut' ? (
                <div className="space-y-2.5">
                  {/* Cut / Tap Part / Compress Sub-tabs */}
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-[#070b11] border border-white/10">
                    <button
                      type="button"
                      onClick={() => setCutSubMode('slice')}
                      className={`py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                        cutSubMode === 'slice'
                          ? 'bg-[#172334] text-cyan-300 border border-cyan-500/35'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Slice Box
                    </button>
                    <button
                      type="button"
                      onClick={() => setCutSubMode('parts')}
                      className={`py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                        cutSubMode === 'parts'
                          ? 'bg-[#172334] text-rose-300 border border-rose-400/35'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Tap ({selectedFile.parts.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCutSubMode('compress')}
                      className={`py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                        cutSubMode === 'compress'
                          ? 'bg-[#172334] text-amber-300 border border-amber-400/35'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Compress
                    </button>
                  </div>

                  {cutSubMode === 'slice' && (
                    <div className="space-y-2 bg-[#101824] border border-white/10 rounded-xl p-2">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-semibold text-slate-200">Shorten &amp; Slice</span>
                        <span className="font-mono text-cyan-300">
                          {selectedFile.boxSize[0]}×{selectedFile.boxSize[1]}×{selectedFile.boxSize[2]}m
                        </span>
                      </div>

                      {(
                        [
                          ['Width (L / R)', 'minX', 'maxX'],
                          ['Height (B / T)', 'minY', 'maxY'],
                          ['Depth (Back / Front)', 'minZ', 'maxZ'],
                        ] as [string, keyof CropBounds, keyof CropBounds][]
                      ).map(([label, minK, maxK]) => (
                        <div key={minK} className="space-y-0.5">
                          <div className="flex justify-between text-[10px] text-slate-300">
                            <span>{label}</span>
                            <span className="font-mono text-cyan-300">
                              {Math.round(draftCrop[minK] * 100)}% – {Math.round(draftCrop[maxK] * 100)}%
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="range"
                              min={0}
                              max={0.95}
                              step={0.01}
                              value={draftCrop[minK]}
                              onChange={(e) => updateCropAxis(minK, parseFloat(e.target.value))}
                              className="w-full accent-cyan-400"
                            />
                            <input
                              type="range"
                              min={0.05}
                              max={1}
                              step={0.01}
                              value={draftCrop[maxK]}
                              onChange={(e) => updateCropAxis(maxK, parseFloat(e.target.value))}
                              className="w-full accent-cyan-400"
                            />
                          </div>
                        </div>
                      ))}

                      <div className="flex items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          disabled={!draftDiffers}
                          onClick={handleApplyCrop}
                          className="flex-1 h-8 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Scissors className="w-3 h-3" />
                          <span>Apply Cut</span>
                        </button>
                        <button
                          type="button"
                          disabled={!selectedFile.canUndo}
                          onClick={() => engineRef.current?.undoFileEdit(selectedFile.id)}
                          className="h-8 px-2.5 rounded-lg bg-[#142030] disabled:opacity-35 border border-white/10 text-[11px] font-semibold text-slate-200 cursor-pointer"
                          title="Undo"
                        >
                          <Undo2 className="w-3.5 h-3.5 text-cyan-400" />
                        </button>
                        <button
                          type="button"
                          disabled={!selectedFile.canReset && isFullCropBounds(draftCrop)}
                          onClick={() => {
                            setDraftCrop({ ...DEFAULT_CROP_BOUNDS });
                            engineRef.current?.previewCropBox(selectedFile.id, DEFAULT_CROP_BOUNDS);
                            engineRef.current?.resetFileCuts(selectedFile.id);
                          }}
                          className="h-8 px-2.5 rounded-lg bg-[#142030] disabled:opacity-35 border border-white/10 text-[11px] font-semibold text-slate-200 cursor-pointer"
                          title="Reset All"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                        </button>
                      </div>
                    </div>
                  )}

                  {cutSubMode === 'parts' && (
                    <div className="space-y-2 bg-[#101824] border border-white/10 rounded-xl p-2">
                      {selectedPart && selectedPart.visible && (
                        <div className="p-2 rounded-lg bg-[#09111b] border border-cyan-400/40 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-white truncate">
                              {selectedPart.name}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                engineRef.current?.removeSubPart(selectedFile.id, selectedPart.partId)
                              }
                              className="px-2 py-1 rounded bg-rose-500 hover:bg-rose-400 text-white text-[10px] font-bold shrink-0 cursor-pointer"
                            >
                              Cut Part
                            </button>
                          </div>

                          <div className="flex items-center gap-1 flex-wrap">
                            <input
                              type="color"
                              defaultValue="#cbd5e1"
                              onChange={(e) =>
                                engineRef.current?.updatePartMaterial(
                                  selectedFile.id,
                                  selectedPart.partId,
                                  { color: e.target.value },
                                )
                              }
                              className="w-6 h-6 rounded bg-transparent border border-white/20 cursor-pointer shrink-0"
                            />
                            {[
                              { label: 'Gloss', metalness: 0.55, roughness: 0.16, emissive: 0 },
                              { label: 'Chrome', metalness: 0.96, roughness: 0.12, emissive: 0 },
                              { label: 'Matte', metalness: 0.08, roughness: 0.85, emissive: 0 },
                              { label: 'Glow', metalness: 0.2, roughness: 0.2, emissive: 1.5 },
                            ].map((finish) => (
                              <button
                                key={finish.label}
                                type="button"
                                onClick={() =>
                                  engineRef.current?.updatePartMaterial(
                                    selectedFile.id,
                                    selectedPart.partId,
                                    {
                                      metalness: finish.metalness,
                                      roughness: finish.roughness,
                                      emissiveIntensity: finish.emissive,
                                    },
                                  )
                                }
                                className="px-1.5 py-0.5 rounded bg-[#152234] border border-white/10 text-[10px] font-semibold text-slate-200 cursor-pointer"
                              >
                                {finish.label}
                              </button>
                            ))}
                          </div>

                          <div className="grid grid-cols-4 gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                engineRef.current?.nudgeSubPartPosition(
                                  selectedFile.id,
                                  selectedPart.partId,
                                  0,
                                  0.08,
                                  0,
                                )
                              }
                              className="py-1 rounded bg-[#142030] text-[10px] font-semibold text-cyan-200 cursor-pointer"
                            >
                              ↑ Up
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                engineRef.current?.nudgeSubPartPosition(
                                  selectedFile.id,
                                  selectedPart.partId,
                                  0,
                                  -0.08,
                                  0,
                                )
                              }
                              className="py-1 rounded bg-[#142030] text-[10px] font-semibold text-amber-200 cursor-pointer"
                            >
                              ↓ Down
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                engineRef.current?.nudgeSubPartPosition(
                                  selectedFile.id,
                                  selectedPart.partId,
                                  -0.08,
                                  0,
                                  0,
                                )
                              }
                              className="py-1 rounded bg-[#142030] text-[10px] font-semibold text-slate-200 cursor-pointer"
                            >
                              ← Left
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                engineRef.current?.nudgeSubPartPosition(
                                  selectedFile.id,
                                  selectedPart.partId,
                                  0.08,
                                  0,
                                  0,
                                )
                              }
                              className="py-1 rounded bg-[#142030] text-[10px] font-semibold text-slate-200 cursor-pointer"
                            >
                              Right →
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="max-h-40 overflow-y-auto space-y-1">
                        {selectedFile.parts.map((part) => (
                          <div
                            key={part.partId}
                            onClick={() =>
                              part.visible &&
                              engineRef.current?.selectPart(selectedFile.id, part.partId)
                            }
                            className={`flex items-center justify-between gap-2 px-2 py-1 rounded-lg border text-[11px] cursor-pointer ${
                              !part.visible
                                ? 'bg-[#0b1018] border-white/5 text-slate-500 opacity-60'
                                : part.partId === selectedPartId
                                  ? 'bg-rose-500/18 border-rose-400/60 text-white'
                                  : 'bg-[#0c131e] border-white/8 text-slate-200'
                            }`}
                          >
                            <span className={`truncate ${!part.visible ? 'line-through' : ''}`}>
                              {part.name}
                            </span>
                            {part.visible ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  engineRef.current?.removeSubPart(selectedFile.id, part.partId);
                                }}
                                className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-bold shrink-0 cursor-pointer"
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
                                className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold shrink-0 cursor-pointer"
                              >
                                Restore
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {cutSubMode === 'compress' && (
                    <div className="space-y-2 bg-[#101824] border border-white/10 rounded-xl p-2.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                        <Minimize2 className="w-3.5 h-3.5" />
                        <span>Compress &amp; Reduce Mesh Weight</span>
                      </div>
                      <p className="text-[10px] text-slate-400 leading-relaxed">
                        Welds duplicate vertices &amp; optimizes triangles before downloading `.GLB` so your model loads faster on mobile.
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            ['light', 'Light (Safe)'],
                            ['medium', 'Balanced'],
                            ['heavy', 'Compact'],
                          ] as [CompressionLevel, string][]
                        ).map(([lvl, label]) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => handleCompress(lvl)}
                            className="py-1.5 px-1 rounded-lg bg-[#162232] hover:bg-amber-500 hover:text-slate-950 border border-white/10 text-[10px] font-bold text-slate-200 cursor-pointer transition-colors"
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      {compressResult && (
                        <div className="px-2 py-1 rounded bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-mono text-emerald-200">
                          {compressResult}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                /* Join & Position Tab */
                <div className="space-y-2">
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
                        className={`py-1 rounded-lg border text-[10px] font-semibold flex flex-col items-center gap-0.5 cursor-pointer ${
                          tool === id
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                            : 'bg-[#101824] border-white/10 text-slate-300'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="bg-[#101824] border border-white/10 rounded-xl p-2 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold text-slate-300">
                        Nudge #{selectedFile.fileNumber}
                      </span>
                      <div className="flex items-center gap-1">
                        {[0.1, 0.5, 1].map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setNudgeStep(s)}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-mono cursor-pointer ${
                              nudgeStep === s ? 'bg-cyan-500 text-slate-950 font-bold' : 'bg-[#162131] text-slate-300'
                            }`}
                          >
                            {s}m
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          engineRef.current?.nudgeFilePosition(selectedFile.id, 0, nudgeStep, 0)
                        }
                        className="h-7 rounded bg-[#162232] text-[10px] font-semibold text-cyan-200 flex items-center justify-center gap-0.5 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" /> Up
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          engineRef.current?.nudgeFilePosition(selectedFile.id, 0, 0, -nudgeStep)
                        }
                        className="h-7 rounded bg-[#162232] text-[10px] font-semibold text-slate-200 cursor-pointer"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          engineRef.current?.nudgeFilePosition(selectedFile.id, 0, -nudgeStep, 0)
                        }
                        className="h-7 rounded bg-[#162232] text-[10px] font-semibold text-amber-200 flex items-center justify-center gap-0.5 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" /> Down
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          engineRef.current?.nudgeFilePosition(selectedFile.id, -nudgeStep, 0, 0)
                        }
                        className="h-7 rounded bg-[#162232] text-[10px] font-semibold text-slate-200 flex items-center justify-center gap-0.5 cursor-pointer"
                      >
                        <ArrowLeft className="w-3 h-3" /> Left
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          engineRef.current?.nudgeFilePosition(selectedFile.id, 0, 0, nudgeStep)
                        }
                        className="h-7 rounded bg-[#162232] text-[10px] font-semibold text-slate-200 cursor-pointer"
                      >
                        Front
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          engineRef.current?.nudgeFilePosition(selectedFile.id, nudgeStep, 0, 0)
                        }
                        className="h-7 rounded bg-[#162232] text-[10px] font-semibold text-slate-200 flex items-center justify-center gap-0.5 cursor-pointer"
                      >
                        Right <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => engineRef.current?.rotateFile90(selectedFile.id)}
                        className="h-7 rounded bg-[#162232] text-[10px] font-semibold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <RotateCw className="w-3 h-3 text-cyan-400" /> Turn 90°
                      </button>
                      <button
                        type="button"
                        onClick={() => engineRef.current?.snapFileToFloor(selectedFile.id)}
                        className="h-7 rounded bg-[#162232] text-[10px] font-semibold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <ArrowDownToLine className="w-3 h-3 text-emerald-400" /> Floor
                      </button>
                    </div>
                  </div>

                  {files.length > 1 && (
                    <div className="bg-[#101824] border border-white/10 rounded-xl p-2 space-y-1.5">
                      <span className="text-[10px] font-semibold text-slate-200 flex items-center gap-1">
                        <Magnet className="w-3 h-3 text-cyan-400" /> Bring Near Another File
                      </span>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={anchorTargetId}
                          onChange={(e) => setAnchorTargetId(e.target.value)}
                          className="flex-1 h-7 rounded bg-[#080e16] border border-white/12 px-1.5 text-[11px] text-slate-200"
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
                          className="h-7 px-2.5 rounded bg-cyan-500 text-slate-950 text-[10px] font-bold cursor-pointer shrink-0"
                        >
                          Snap Near
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Compact Export Footer inside Cut & Join */}
            <div className="p-2 border-t border-white/10 bg-[#0d1520] space-y-1.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-0.5 bg-[#080d14] p-0.5 rounded border border-white/10">
                  {(['glb', 'obj', 'stl'] as ExportModelFormat[]).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setExportFormat(fmt)}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase cursor-pointer ${
                        exportFormat === fmt ? 'bg-cyan-500 text-slate-950 font-bold' : 'text-slate-400'
                      }`}
                    >
                      .{fmt}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={isBusy || visibleCount === 0}
                  onClick={() => void handleExportDownload(false)}
                  className="flex-1 h-7 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {visibleCount > 1
                      ? `Join ${visibleCount} & Download`
                      : `Download .${exportFormat.toUpperCase()}`}
                  </span>
                </button>
              </div>

              {visibleCount > 0 && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleSendCombinedToBuilder()}
                  className="w-full h-7 rounded-lg bg-[#142233] hover:bg-[#1b2e45] border border-cyan-400/35 text-[11px] font-semibold text-cyan-200 flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Send className="w-3 h-3 text-cyan-400" />
                  <span>Send to Builder Game</span>
                </button>
              )}
            </div>
          </aside>
        )}

        {/* Persistent 3D Workbench Viewport (Mounted once; smoothly shown/hidden without losing WebGL context) */}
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
          className={
            showViewport
              ? 'flex-1 min-w-0 min-h-0 relative bg-[#090d12] overflow-hidden'
              : 'hidden'
          }
        >
          <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

          {/* Clean Compact Empty Banner near Top (Never collides with Bottom-Right Axis Gizmo!) */}
          {files.length === 0 && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 pointer-events-auto max-w-[280px] w-[88%] rounded-xl bg-[#0d1520]/90 border border-cyan-500/30 px-3 py-2.5 text-center space-y-2 shadow-xl">
              <p className="text-[11px] text-slate-200 leading-snug">
                No model loaded yet. Create with AI Chat, download from 3D Vault, or upload a 3D file.
              </p>
              <div className="flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('chat')}
                  className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-[10px] font-bold cursor-pointer"
                >
                  AI Chat
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('vault')}
                  className="px-2.5 py-1 rounded-lg bg-[#162232] border border-cyan-400/35 text-cyan-200 text-[10px] font-bold cursor-pointer"
                >
                  3D Vault
                </button>
                <label
                  htmlFor={CUTTER_UPLOAD_INPUT_ID}
                  className="px-2.5 py-1 rounded-lg bg-cyan-500 text-slate-950 text-[10px] font-bold cursor-pointer"
                >
                  Upload
                </label>
              </div>
            </div>
          )}

          {/* Top-Left Compact Part Switcher on Full Preview */}
          {activeTab === 'preview' && files.length > 0 && (
            <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1 max-w-[65%] overflow-x-auto">
              {files.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => engineRef.current?.selectFile(f.id)}
                  className={`shrink-0 h-7 px-2 rounded-lg border text-[10px] font-bold cursor-pointer ${
                    f.id === selectedFileId
                      ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                      : 'bg-[#0e1622]/90 border-white/15 text-slate-200'
                  }`}
                >
                  #{f.fileNumber} {f.name}
                </button>
              ))}
            </div>
          )}

          {/* Tap Part Active Banner */}
          {activeTab === 'cut' && cutSubMode === 'parts' && selectedFile && (
            <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0e1824]/92 border border-rose-400/40 text-[11px] shadow-lg">
              <MousePointerClick className="w-3 h-3 text-rose-400 shrink-0" />
              <span className="text-slate-200 truncate max-w-[160px]">
                {selectedPart && selectedPart.visible
                  ? selectedPart.name
                  : 'Tap part in 3D to cut or paint'}
              </span>
            </div>
          )}

          {/* Bottom-Left Compact Rig & Style Bar */}
          {selectedFile && (
            <div className="absolute bottom-2.5 left-2.5 z-10 flex items-center gap-1 flex-wrap max-w-[calc(100%-160px)]">
              <button
                type="button"
                onClick={() =>
                  engineRef.current?.setAnimeStyle(selectedFile.id, !selectedFile.animeStyle)
                }
                className={`h-7 px-2 rounded-lg border text-[10px] font-bold flex items-center gap-1 shadow-lg cursor-pointer ${
                  selectedFile.animeStyle
                    ? 'bg-fuchsia-500/25 border-fuchsia-400/60 text-fuchsia-200'
                    : 'bg-[#0e1622]/92 border-white/15 text-slate-200'
                }`}
              >
                <Flame className="w-3 h-3" />
                <span>{selectedFile.animeStyle ? 'Anime' : 'Realistic'}</span>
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
                    className={`h-7 px-2 rounded-lg border text-[10px] font-bold flex items-center gap-1 shadow-lg cursor-pointer ${
                      selectedFile.spinActive
                        ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                        : 'bg-[#0e1622]/92 border-white/15 text-slate-200'
                    }`}
                  >
                    {selectedFile.spinActive ? (
                      <Pause className="w-3 h-3" />
                    ) : (
                      <Play className="w-3 h-3" />
                    )}
                    <span>
                      {selectedFile.rigKind === 'human'
                        ? 'Walk'
                        : selectedFile.rigKind === 'house'
                          ? 'Fan'
                          : selectedFile.rigKind === 'custom'
                            ? 'Animate'
                            : 'Spin'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      engineRef.current?.setRigAnimationState(selectedFile.id, {
                        doorsOpen: !selectedFile.doorsOpen,
                      })
                    }
                    className={`h-7 px-2 rounded-lg border text-[10px] font-bold flex items-center gap-1 shadow-lg cursor-pointer ${
                      selectedFile.doorsOpen
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-[#0e1622]/92 border-white/15 text-slate-200'
                    }`}
                  >
                    <DoorOpen className="w-3 h-3" />
                    <span>
                      {selectedFile.rigKind === 'human'
                        ? 'Arms'
                        : selectedFile.rigKind === 'house'
                          ? 'Door'
                          : 'Doors'}
                    </span>
                  </button>

                  {(selectedFile.rigKind === 'vehicle' ||
                    selectedFile.rigKind === 'house' ||
                    selectedFile.rigKind === 'human') && (
                    <button
                      type="button"
                      onClick={() =>
                        engineRef.current?.setRigAnimationState(selectedFile.id, {
                          bonnetOpen: !selectedFile.bonnetOpen,
                        })
                      }
                      className={`h-7 px-2 rounded-lg border text-[10px] font-bold flex items-center gap-1 shadow-lg cursor-pointer ${
                        selectedFile.bonnetOpen
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-[#0e1622]/92 border-white/15 text-slate-200'
                      }`}
                    >
                      <Wrench className="w-3 h-3" />
                      <span>
                        {selectedFile.rigKind === 'human'
                          ? 'Head'
                          : selectedFile.rigKind === 'house'
                            ? 'Roof'
                            : 'Bonnet'}
                      </span>
                    </button>
                  )}

                  {(selectedFile.rigKind === 'vehicle' || selectedFile.rigKind === 'house') && (
                    <button
                      type="button"
                      onClick={() =>
                        engineRef.current?.setRigAnimationState(selectedFile.id, {
                          bootOpen: !selectedFile.bootOpen,
                        })
                      }
                      className={`h-7 px-2 rounded-lg border text-[10px] font-bold flex items-center gap-1 shadow-lg cursor-pointer ${
                        selectedFile.bootOpen
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-[#0e1622]/92 border-white/15 text-slate-200'
                      }`}
                    >
                      <CarFront className="w-3 h-3" />
                      <span>{selectedFile.rigKind === 'house' ? 'Garage' : 'Boot'}</span>
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {/* Bottom-Right Compact Zoom & Axis Orientation Gizmo */}
          <div className="absolute bottom-2.5 right-2.5 z-10 flex items-end gap-1.5 pointer-events-none">
            <span className="px-1.5 py-0.5 rounded bg-[#0e1622]/90 border border-white/10 text-[10px] font-mono text-slate-300">
              {zoomPct}%
            </span>
            <div className="flex flex-col gap-1 pointer-events-auto">
              <button
                type="button"
                onClick={() => engineRef.current?.zoomBy(0.65)}
                className="w-7 h-7 rounded-lg bg-[#0e1622]/92 hover:bg-[#172334] border border-white/12 text-slate-200 flex items-center justify-center shadow cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.zoomBy(1.45)}
                className="w-7 h-7 rounded-lg bg-[#0e1622]/92 hover:bg-[#172334] border border-white/12 text-slate-200 flex items-center justify-center shadow cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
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

          {isDraggingOver && (
            <div className="absolute inset-0 z-30 bg-[#080d14]/82 border-2 border-dashed border-cyan-400 flex items-center justify-center pointer-events-none">
              <div className="px-4 py-2.5 rounded-xl bg-[#0e1824] border border-cyan-400/35 text-center">
                <p className="text-xs font-bold text-white">Drop 3D files into Studio</p>
              </div>
            </div>
          )}
        </div>

        {/* Global Non-Blocking Toast Notice */}
        {notice && (
          <div className="absolute top-2.5 right-2.5 z-40 max-w-[85%] px-3 py-1.5 rounded-lg bg-[#0e1724]/95 border border-cyan-400/45 text-[11px] text-cyan-200 shadow-xl pointer-events-none">
            {notice}
          </div>
        )}
      </div>

      {/* 5-Button Bottom Navigation Dock (Safe-Area Bottom Aware!) */}
      <nav
        style={{
          paddingBottom: 'var(--sab)',
          paddingLeft: 'var(--sal)',
          paddingRight: 'var(--sar)',
        }}
        className="shrink-0 bg-[#0b131e] border-t border-white/12 z-20"
      >
        <div className="h-12 grid grid-cols-5 items-center max-w-4xl mx-auto">
          {(
            [
              { id: 'preview', label: 'Preview', Icon: Eye },
              { id: 'chat', label: 'AI Chat', Icon: Sparkles },
              { id: 'vault', label: '3D Vault', Icon: Search },
              { id: 'cut', label: 'Cut', Icon: Scissors },
              { id: 'join', label: 'Join', Icon: Layers },
            ] as { id: StudioDockTab; label: string; Icon: React.FC<{ className?: string }> }[]
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors relative ${
                  active
                    ? id === 'chat'
                      ? 'text-amber-400'
                      : 'text-cyan-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {active && (
                  <span
                    className={`absolute top-0 w-7 h-0.5 rounded-full ${
                      id === 'chat' ? 'bg-amber-400' : 'bg-cyan-400'
                    }`}
                  />
                )}
                <Icon className="w-4 h-4" />
                <span className="text-[10px] font-semibold leading-none">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
