import React, { useState, useRef, useEffect } from 'react';
import {
  Check,
  ChevronDown,
  Hand,
  LogOut,
  Maximize2,
  MessageSquare,
  Move,
  PanelLeft,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  Scissors,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  Video,
} from 'lucide-react';
import {
  CameraTrackMode,
  EditorMode,
  TransformTool,
} from '../types/scene';
import { PWAInstallButton } from './PWAInstallButton';

interface TopToolbarProps {
  mode: EditorMode;
  tool: TransformTool;
  sidebarOpen: boolean;
  zoomPercent: number;
  justSaved: boolean;
  muted: boolean;
  trackingLabel: string | null;
  trackingMode: CameraTrackMode;
  uploadInputId: string;
  userEmail?: string;
  onSetMode: (mode: EditorMode) => void;
  onToggleSidebar: () => void;
  onOpenAgentChat: () => void;
  onSelectTool: (tool: TransformTool) => void;
  onResetZoom: () => void;
  onToggleMute: () => void;
  onStopTracking: () => void;
  onSaveNow: () => void;
  onSignOut?: () => void;
}

const TOOL_BUTTONS: {
  id: TransformTool;
  label: string;
  shortLabel: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'hand', label: 'Orbit (Q)', shortLabel: 'Orbit', Icon: Hand },
  { id: 'move', label: 'Move (W)', shortLabel: 'Move', Icon: Move },
  { id: 'rotate', label: 'Rotate (E)', shortLabel: 'Rotate', Icon: RotateCw },
  { id: 'scale', label: 'Scale (R)', shortLabel: 'Scale', Icon: Maximize2 },
];

export const TopToolbar: React.FC<TopToolbarProps> = ({
  mode,
  tool,
  sidebarOpen,
  zoomPercent,
  justSaved,
  muted,
  trackingLabel,
  trackingMode,
  uploadInputId,
  userEmail,
  onSetMode,
  onToggleSidebar,
  onOpenAgentChat,
  onSelectTool,
  onResetZoom,
  onToggleMute,
  onStopTracking,
  onSaveNow,
  onSignOut,
}) => {
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const headerRef = useRef<HTMLDivElement | null>(null);

  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setToolsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  return (
    <header
      ref={headerRef}
      onTouchStart={(e) => {
        const t = e.touches[0];
        swipeStartRef.current = { x: t.clientX, y: t.clientY };
      }}
      onTouchEnd={(e) => {
        if (!swipeStartRef.current) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - swipeStartRef.current.x;
        const dy = Math.abs(t.clientY - swipeStartRef.current.y);
        swipeStartRef.current = null;
        if (dx < -90 && dy < 50) {
          onSetMode('cutter');
        }
      }}
      style={{ paddingRight: 'max(0.625rem, var(--sar))' }}
      className="h-11 shrink-0 bg-[#11141c] border-b border-white/10 px-2.5 flex items-center justify-between gap-2 z-20 relative"
    >
      {/* Left: Sidebar Toggle + Preview | Edit | Code Segmented Bar */}
      <div className="flex items-center gap-2 min-w-0">
        {!sidebarOpen && (
          <button
            type="button"
            onClick={onToggleSidebar}
            className="w-8 h-8 rounded-lg bg-[#181c27] hover:bg-[#212737] border border-white/10 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
            title="Show Left Studio Panel"
          >
            <PanelLeft className="w-4 h-4 text-amber-400" />
          </button>
        )}

        <div className="flex items-center gap-0.5 p-0.5 rounded-xl bg-[#0b0d11] border border-white/10 shrink-0">
          {(
            [
              { id: 'play', label: 'Preview' },
              { id: 'edit', label: 'Edit' },
              { id: 'code', label: 'Code' },
            ] as { id: EditorMode; label: string }[]
          ).map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSetMode(item.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onSetMode('cutter')}
          className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-xs font-semibold text-cyan-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          title="Swipe to separate 3D Cutter & Joiner Workshop (cut, shorten & join up to 20 files)"
        >
          <Scissors className="w-3.5 h-3.5 text-cyan-300" />
          <span className="hidden sm:inline">Cutter &amp; Join</span>
          <span className="sm:hidden">Cut</span>
        </button>

        {trackingLabel && trackingMode !== 'off' && (
          <button
            type="button"
            onClick={onStopTracking}
            className="hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500/15 border border-sky-400/35 text-[11px] font-medium text-sky-300 whitespace-nowrap shrink-0 cursor-pointer"
            title="Click to stop camera tracking"
          >
            <Video className="w-3 h-3" />
            <span>{trackingLabel}</span>
          </button>
        )}
      </div>

      {/* Right: Uncluttered Save + Zoom% + Single Consolidated Tools Menu */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onSaveNow}
          className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            justSaved
              ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
              : 'bg-[#191e2a] hover:bg-[#232a3b] border-white/12 text-slate-100'
          }`}
          title="Save project & lock changes"
        >
          {justSaved ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>Saved</span>
            </>
          ) : (
            <>
              <Save className="w-3.5 h-3.5 text-amber-400" />
              <span>Save</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onResetZoom}
          className="px-2 h-8 rounded-lg hover:bg-white/8 text-xs font-mono tabular-nums text-slate-300 shrink-0 cursor-pointer"
          title="Live camera zoom percentage (tap to reset to Hero 100%)"
        >
          {zoomPercent}%
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setToolsMenuOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              toolsMenuOpen
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-[#191e2a] hover:bg-[#232a3b] border-white/12 text-slate-100'
            }`}
            title="Upload, Gizmos, Agent Chat, Sound & Account"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Tools</span>
            <ChevronDown className="w-3 h-3 opacity-80" />
          </button>

          {toolsMenuOpen && (
            <div className="absolute right-0 mt-1.5 w-64 rounded-2xl bg-[#151923] border border-white/15 shadow-2xl p-2 z-50 space-y-2">
              {/* Upload File */}
              <label
                htmlFor={uploadInputId}
                onClick={() => setToolsMenuOpen(false)}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Upload 3D / Image File</span>
              </label>

              {/* Gizmo Mode Grid */}
              {mode !== 'code' && (
                <div className="space-y-1 pt-1">
                  <span className="block px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Transform Gizmo
                  </span>
                  <div className="grid grid-cols-4 gap-1">
                    {TOOL_BUTTONS.map(({ id, shortLabel, label, Icon }) => {
                      const active = tool === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            onSelectTool(id);
                            setToolsMenuOpen(false);
                          }}
                          title={label}
                          className={`flex flex-col items-center gap-1 py-1.5 px-1 rounded-lg text-[10px] font-medium cursor-pointer border ${
                            active
                              ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                              : 'bg-[#0e121a] border-white/8 text-slate-300 hover:text-white'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="border-t border-white/10 pt-1.5 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    onSetMode('cutter');
                    setToolsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl hover:bg-cyan-500/15 text-xs text-cyan-200 flex items-center gap-2.5 cursor-pointer"
                >
                  <Scissors className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>Open 3D Cutter &amp; Joiner</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onOpenAgentChat();
                    setToolsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl hover:bg-white/6 text-xs text-slate-200 flex items-center gap-2.5 cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Open Gemini Agent Chat</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onToggleMute();
                  }}
                  className="w-full px-2.5 py-2 rounded-xl hover:bg-white/6 text-xs text-slate-200 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    {muted ? (
                      <VolumeX className="w-4 h-4 text-slate-500 shrink-0" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                    <span>3D Sound Synth</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    {muted ? 'Muted' : 'On'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onResetZoom();
                    setToolsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl hover:bg-white/6 text-xs text-slate-200 flex items-center gap-2.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>Reset Camera View (100%)</span>
                </button>

                <div className="px-1 pt-0.5">
                  <PWAInstallButton />
                </div>
              </div>

              {onSignOut && (
                <div className="border-t border-white/10 pt-1.5">
                  {userEmail && (
                    <div className="px-2.5 py-1 text-[10px] text-slate-400 truncate">
                      Signed in as <span className="text-slate-200">{userEmail}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full px-2.5 py-2 rounded-xl hover:bg-red-500/15 text-xs text-red-300 flex items-center gap-2.5 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
