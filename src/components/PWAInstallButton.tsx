import React, { useState } from 'react';
import { Download, Share, X, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#1b2230] hover:bg-[#232c3d] border border-amber-500/35 text-xs font-medium text-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
        title="Install Forge3D Studio to Home Screen"
      >
        <Download className="w-3.5 h-3.5" />
        {!compact && <span>Install</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#1b2230] hover:bg-[#232c3d] border border-amber-500/35 text-xs font-medium text-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
          title="Add Forge3D Studio to iPhone Home Screen"
        >
          <Download className="w-3.5 h-3.5" />
          {!compact && <span>Add App</span>}
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#131823] border border-white/15 p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <img
                    src="/pwa-192x192.png"
                    alt="Forge3D Studio Logo"
                    className="w-11 h-11 rounded-xl border border-amber-500/40"
                  />
                  <div>
                    <h3
                      className="text-sm font-bold text-white"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Install Forge3D Studio
                    </h3>
                    <p className="text-[11px] text-slate-400">Add to iPhone / iPad Home Screen</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2.5 text-xs text-slate-200 bg-[#0d1017] rounded-xl p-3.5 border border-white/10">
                <p className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-amber-500 text-slate-950 font-bold flex items-center justify-center shrink-0 text-[11px]">
                    1
                  </span>
                  <span>
                    Tap the <Share className="w-3.5 h-3.5 inline text-sky-400 mx-0.5" />{' '}
                    <strong>Share</strong> button in Safari.
                  </span>
                </p>
                <p className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-amber-500 text-slate-950 font-bold flex items-center justify-center shrink-0 text-[11px]">
                    2
                  </span>
                  <span>
                    Scroll down and tap <strong>Add to Home Screen</strong>.
                  </span>
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-3 left-3 z-50 flex items-center gap-2 rounded-lg bg-[#161b26] border border-amber-500/40 px-3 py-1.5 text-xs font-medium text-amber-200 shadow-lg">
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span>Offline Mode — Local 3D workspace active</span>
    </div>
  );
};
