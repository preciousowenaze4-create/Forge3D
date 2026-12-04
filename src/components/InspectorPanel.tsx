import React from 'react';
import {
  ArrowDownToLine,
  RotateCcw,
  Code2,
  Volume2,
  Video,
} from 'lucide-react';
import {
  CameraTrackMode,
  EnvironmentSettings,
  ObjectRole,
  ObjectScriptConfig,
  SceneObjectRecord,
  ScriptPreset,
  SkyPreset,
  SoundProfile,
} from '../types/scene';

interface InspectorPanelProps {
  selectedObject: SceneObjectRecord | null;
  environment: EnvironmentSettings;
  trackingTargetId: string | null;
  trackingMode: CameraTrackMode;
  onUpdateObject: (id: string, patch: Partial<SceneObjectRecord>) => void;
  onSnapToGround: (id: string) => void;
  onRotate90: (id: string) => void;
  onSetFacingDeg: (id: string, yawDeg: number) => void;
  onLevelFlat: (id: string) => void;
  onTrackObject: (id: string | null, mode: CameraTrackMode) => void;
  onUpdateEnvironment: (patch: Partial<EnvironmentSettings>) => void;
}

const AXES = ['X', 'Y', 'Z'] as const;

const DEFAULT_SCRIPT: ObjectScriptConfig = {
  enabled: false,
  preset: 'none',
  speed: 6,
  radius: 8,
  soundProfile: 'none',
};

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  selectedObject,
  environment,
  trackingTargetId,
  trackingMode,
  onUpdateObject,
  onSnapToGround,
  onRotate90,
  onSetFacingDeg,
  onLevelFlat,
  onTrackObject,
  onUpdateEnvironment,
}) => {
  const handleVecChange = (
    field: 'position' | 'rotation' | 'scale',
    axisIdx: 0 | 1 | 2,
    raw: string,
  ) => {
    if (!selectedObject) return;
    const val = Number(raw);
    if (Number.isNaN(val)) return;
    const next: [number, number, number] = [...selectedObject[field]];
    if (field === 'scale') {
      next[axisIdx] = Math.max(0.02, val);
    } else if (field === 'position' && axisIdx === 1 && environment.floorLock) {
      next[axisIdx] = Math.max(0, val);
    } else {
      next[axisIdx] = val;
    }
    onUpdateObject(selectedObject.id, { [field]: next });
  };

  const applyScaleFactor = (factor: number) => {
    if (!selectedObject) return;
    const next: [number, number, number] = [
      Number((selectedObject.scale[0] * factor).toFixed(2)),
      Number((selectedObject.scale[1] * factor).toFixed(2)),
      Number((selectedObject.scale[2] * factor).toFixed(2)),
    ];
    onUpdateObject(selectedObject.id, { scale: next });
  };

  const updateScript = (patch: Partial<ObjectScriptConfig>) => {
    if (!selectedObject) return;
    const current = selectedObject.script ?? DEFAULT_SCRIPT;
    onUpdateObject(selectedObject.id, {
      script: { ...current, ...patch },
    });
  };

  const currentScript = selectedObject?.script ?? DEFAULT_SCRIPT;
  const isTrackingThis = selectedObject ? trackingTargetId === selectedObject.id : false;
  const normalizedYaw = selectedObject
    ? Math.round(((selectedObject.rotation[1] % 360) + 360) % 360)
    : 0;

  return (
    <div className="flex flex-col h-full bg-[#10141d] text-slate-200 overflow-y-auto">
      <div className="px-3 py-2 border-b border-white/10 flex items-center justify-between shrink-0">
        <span className="text-xs font-semibold tracking-wide text-slate-300">
          Inspector
        </span>
        {selectedObject?.kind === 'glb' && selectedObject.fileNumber !== undefined && (
          <span className="text-xs font-mono font-semibold text-amber-400">
            File #{selectedObject.fileNumber}
          </span>
        )}
      </div>

      {selectedObject ? (
        <div className="p-3 space-y-4">
          {/* Name */}
          <div className="space-y-1.5">
            <label className="block text-[11px] text-slate-400">Object Name</label>
            <input
              type="text"
              value={selectedObject.name}
              onChange={(e) => onUpdateObject(selectedObject.id, { name: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-md bg-[#0b0e14] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          {/* Transform Section */}
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">Transform</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onSnapToGround(selectedObject.id)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#181f2c] hover:bg-[#222b3d] border border-white/10 text-[11px] text-slate-200 cursor-pointer"
                  title="Place squarely on top of floor or road below"
                >
                  <ArrowDownToLine className="w-3 h-3 text-amber-400" />
                  <span>Land</span>
                </button>
                <button
                  type="button"
                  onClick={() => onLevelFlat(selectedObject.id)}
                  className="px-2 py-1 rounded bg-[#181f2c] hover:bg-[#222b3d] border border-white/10 text-[11px] text-slate-200 cursor-pointer"
                  title="Flatten tilt so tires/base rest level on the floor"
                >
                  Level
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateObject(selectedObject.id, {
                      position: [0, 0, 0],
                      rotation: [0, 0, 0],
                      scale: [1, 1, 1],
                    })
                  }
                  className="p-1 rounded bg-[#181f2c] hover:bg-[#222b3d] border border-white/10 text-slate-300 cursor-pointer"
                  title="Reset Transform"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* 4-Corner Quick Facing Controls */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-slate-400">4-Corner Facing</span>
                <button
                  type="button"
                  onClick={() => onRotate90(selectedObject.id)}
                  className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-[10px] font-semibold text-amber-300 cursor-pointer"
                >
                  ↻ +90°
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#0b0e14] border border-white/5">
                {[
                  { deg: 0, label: '0°' },
                  { deg: 90, label: '90°' },
                  { deg: 180, label: '180°' },
                  { deg: 270, label: '270°' },
                ].map(({ deg, label }) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => onSetFacingDeg(selectedObject.id, deg)}
                    className={`py-1 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                      normalizedYaw === deg
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {(['position', 'rotation', 'scale'] as const).map((field) => (
              <div key={field} className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] capitalize text-slate-400">
                    {field === 'rotation' ? 'Rotation (deg)' : field}
                  </span>
                  {field === 'scale' && (
                    <div className="flex items-center gap-1">
                      {[0.5, 2, 5, 10].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => applyScaleFactor(m)}
                          className="px-1.5 py-0.5 rounded bg-[#181f2c] hover:bg-[#222b3d] text-[10px] font-mono text-amber-300 cursor-pointer"
                        >
                          {m}×
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {AXES.map((axis, idx) => (
                    <label
                      key={axis}
                      className="flex items-center gap-1 px-2 py-1 rounded bg-[#0b0e14] border border-white/10 focus-within:border-amber-400"
                    >
                      <span
                        className={`text-[10px] font-mono font-bold ${
                          idx === 0
                            ? 'text-red-400'
                            : idx === 1
                              ? 'text-emerald-400'
                              : 'text-sky-400'
                        }`}
                      >
                        {axis}
                      </span>
                      <input
                        type="number"
                        step={field === 'rotation' ? 5 : 0.25}
                        value={selectedObject[field][idx as 0 | 1 | 2]}
                        onChange={(e) =>
                          handleVecChange(field, idx as 0 | 1 | 2, e.target.value)
                        }
                        className="w-full bg-transparent text-xs font-mono tabular-nums text-white focus:outline-none"
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Game Role */}
          {selectedObject.kind !== 'light' && (
            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <span className="block text-xs font-semibold text-slate-200">
                Object Role
              </span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0b0e14] border border-white/5">
                {(['static', 'drivable', 'track'] as ObjectRole[]).map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => onUpdateObject(selectedObject.id, { role })}
                    className={`py-1 rounded text-[11px] capitalize font-medium transition-colors cursor-pointer ${
                      selectedObject.role === role
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {role}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Camera Tracking */}
          <div className="space-y-1.5 pt-2 border-t border-white/10">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <Video className="w-3.5 h-3.5 text-sky-400" />
              <span>Track Camera</span>
            </div>
            <div className="grid grid-cols-5 gap-1 p-1 rounded-lg bg-[#0b0e14] border border-white/5">
              {(['off', 'chase', 'side', 'top', 'orbit'] as CameraTrackMode[]).map((tm) => {
                const active = isTrackingThis ? trackingMode === tm : tm === 'off';
                return (
                  <button
                    key={tm}
                    type="button"
                    onClick={() =>
                      onTrackObject(tm === 'off' ? null : selectedObject.id, tm)
                    }
                    className={`py-1 rounded text-[10px] capitalize font-medium cursor-pointer ${
                      active
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tm}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Script & Sound Section */}
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Code2 className="w-3.5 h-3.5 text-amber-400" />
                <span>Behavior Script &amp; Sound</span>
              </div>
              <button
                type="button"
                onClick={() => updateScript({ enabled: !currentScript.enabled })}
                className={`px-2 py-0.5 rounded text-[11px] font-semibold border cursor-pointer ${
                  currentScript.enabled
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                    : 'bg-[#0b0e14] border-white/10 text-slate-400'
                }`}
              >
                {currentScript.enabled ? 'Active' : 'Off'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="block text-[10px] text-slate-400">Motion Script</span>
                <select
                  value={currentScript.preset}
                  onChange={(e) =>
                    updateScript({
                      enabled: e.target.value !== 'none',
                      preset: e.target.value as ScriptPreset,
                    })
                  }
                  className="w-full px-2 py-1.5 rounded bg-[#0b0e14] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="none">None</option>
                  <option value="patrol_loop">Patrol Loop</option>
                  <option value="circle_orbit">Circle Orbit</option>
                  <option value="hover_bob">Hover / Drone</option>
                  <option value="turntable">Turntable Spin</option>
                  <option value="follow_target">Follow File #N</option>
                  <option value="custom_code">Custom JS Code</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="flex items-center gap-1 text-[10px] text-slate-400">
                  <Volume2 className="w-3 h-3" /> Sound Synth
                </span>
                <select
                  value={currentScript.soundProfile}
                  onChange={(e) =>
                    updateScript({
                      enabled: true,
                      soundProfile: e.target.value as SoundProfile,
                    })
                  }
                  className="w-full px-2 py-1.5 rounded bg-[#0b0e14] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="none">Silent</option>
                  <option value="sports_engine">Sports Engine</option>
                  <option value="muscle_v8">Muscle V8</option>
                  <option value="ev_hum">EV Motor</option>
                  <option value="drone_rotor">Drone Rotor</option>
                  <option value="robot_servo">Robot Servo</option>
                  <option value="ambient_wind">Ambient Wind</option>
                </select>
              </label>
            </div>

            {(currentScript.preset !== 'none' || currentScript.enabled) && (
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="block text-[10px] text-slate-400">Speed</span>
                  <input
                    type="number"
                    step={0.5}
                    value={currentScript.speed}
                    onChange={(e) =>
                      updateScript({ speed: Number(e.target.value) || 1 })
                    }
                    className="w-full px-2 py-1 rounded bg-[#0b0e14] border border-white/10 text-xs font-mono text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[10px] text-slate-400">Radius (m)</span>
                  <input
                    type="number"
                    step={1}
                    value={currentScript.radius}
                    onChange={(e) =>
                      updateScript({ radius: Number(e.target.value) || 4 })
                    }
                    className="w-full px-2 py-1 rounded bg-[#0b0e14] border border-white/10 text-xs font-mono text-white"
                  />
                </label>
              </div>
            )}

            {currentScript.preset === 'custom_code' && (
              <div className="space-y-1">
                <span className="block text-[10px] text-slate-400">
                  Live Frame Script (vars: obj, dt, t, speed, radius)
                </span>
                <textarea
                  rows={3}
                  value={
                    currentScript.scriptCode ??
                    'obj.position.x = startPos.x + Math.sin(t) * radius;\nobj.rotationDeg.y += dt * speed * 12;'
                  }
                  onChange={(e) => updateScript({ scriptCode: e.target.value })}
                  className="w-full px-2 py-1.5 rounded bg-[#0b0e14] border border-white/10 text-[11px] font-mono text-amber-200 focus:outline-none focus:border-amber-400"
                />
              </div>
            )}
          </div>

          {/* Material Section */}
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">Material</span>
              {selectedObject.kind === 'glb' && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateObject(selectedObject.id, {
                      useOriginalMaterial: !selectedObject.useOriginalMaterial,
                    })
                  }
                  className={`px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer ${
                    selectedObject.useOriginalMaterial
                      ? 'bg-slate-800 border-amber-500/40 text-amber-300'
                      : 'bg-[#0b0e14] border-white/10 text-slate-400'
                  }`}
                >
                  {selectedObject.useOriginalMaterial ? 'Original PBR' : 'Custom Tint'}
                </button>
              )}
            </div>

            {(!selectedObject.useOriginalMaterial || selectedObject.kind !== 'glb') && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">Albedo Color</span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-slate-300">
                      {selectedObject.color}
                    </span>
                    <input
                      type="color"
                      value={selectedObject.color}
                      onChange={(e) =>
                        onUpdateObject(selectedObject.id, { color: e.target.value })
                      }
                      className="w-7 h-6 rounded bg-transparent border border-white/15 cursor-pointer"
                    />
                  </div>
                </div>

                {selectedObject.kind !== 'light' && (
                  <>
                    <label className="block space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span>Metalness</span>
                        <span className="font-mono tabular-nums">{selectedObject.metalness}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={selectedObject.metalness}
                        onChange={(e) =>
                          onUpdateObject(selectedObject.id, {
                            metalness: Number(e.target.value),
                          })
                        }
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </label>

                    <label className="block space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span>Roughness</span>
                        <span className="font-mono tabular-nums">{selectedObject.roughness}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={selectedObject.roughness}
                        onChange={(e) =>
                          onUpdateObject(selectedObject.id, {
                            roughness: Number(e.target.value),
                          })
                        }
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </label>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="p-3 text-xs text-slate-400 border-b border-white/10">
          Select any object in the 3D scene or Hierarchy to edit position, scripts, sound, camera tracking, or materials.
        </div>
      )}

      {/* World & Lighting Settings */}
      <div className="p-3 space-y-3 border-t border-white/10 mt-auto">
        <span className="block text-xs font-semibold text-slate-200">
          World, Floor &amp; Lighting
        </span>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0b0e14] border border-white/5">
          {(['studio', 'daylight', 'sunset', 'night'] as SkyPreset[]).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => onUpdateEnvironment({ skyPreset: preset })}
              className={`py-1 rounded text-[11px] capitalize font-medium transition-colors cursor-pointer ${
                environment.skyPreset === preset
                  ? 'bg-slate-800 text-amber-300 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>

        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>Sun Intensity</span>
            <span className="font-mono tabular-nums">{environment.sunIntensity}</span>
          </div>
          <input
            type="range"
            min={0.3}
            max={3.5}
            step={0.1}
            value={environment.sunIntensity}
            onChange={(e) =>
              onUpdateEnvironment({ sunIntensity: Number(e.target.value) })
            }
            className="w-full accent-amber-500 cursor-pointer"
          />
        </label>

        <div className="grid grid-cols-3 gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => onUpdateEnvironment({ floorLock: !environment.floorLock })}
            className={`py-1.5 rounded-md border text-[11px] font-medium cursor-pointer ${
              environment.floorLock
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-[#0b0e14] border-white/10 text-slate-400'
            }`}
            title="Prevents any object from sinking below the ground floor"
          >
            {environment.floorLock ? 'Floor: Lock' : 'Floor: Free'}
          </button>
          <button
            type="button"
            onClick={() => onUpdateEnvironment({ showGrid: !environment.showGrid })}
            className={`py-1.5 rounded-md border text-[11px] font-medium cursor-pointer ${
              environment.showGrid
                ? 'bg-slate-800 border-amber-500/40 text-white'
                : 'bg-[#0b0e14] border-white/10 text-slate-400'
            }`}
          >
            {environment.showGrid ? 'Grid: On' : 'Grid: Off'}
          </button>
          <button
            type="button"
            onClick={() => onUpdateEnvironment({ snapToGrid: !environment.snapToGrid })}
            className={`py-1.5 rounded-md border text-[11px] font-medium cursor-pointer ${
              environment.snapToGrid
                ? 'bg-slate-800 border-amber-500/40 text-amber-300'
                : 'bg-[#0b0e14] border-white/10 text-slate-400'
            }`}
          >
            {environment.snapToGrid ? 'Snap: 0.5' : 'Snap: Off'}
          </button>
        </div>
      </div>
    </div>
  );
};
