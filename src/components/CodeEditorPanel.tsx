import React from 'react';
import { Play, Code2, Volume2 } from 'lucide-react';
import { SceneObjectRecord, ScriptPreset, SoundProfile } from '../types/scene';

interface CodeEditorPanelProps {
  selectedObject: SceneObjectRecord | null;
  objects: SceneObjectRecord[];
  onSelectObject: (id: string) => void;
  onUpdateObject: (id: string, patch: Partial<SceneObjectRecord>) => void;
  onRunPreview: () => void;
}

export const CodeEditorPanel: React.FC<CodeEditorPanelProps> = ({
  selectedObject,
  objects,
  onSelectObject,
  onUpdateObject,
  onRunPreview,
}) => {
  const target = selectedObject ?? objects[0] ?? null;
  const script = target?.script ?? {
    enabled: false,
    preset: 'custom_code' as ScriptPreset,
    speed: 6,
    radius: 8,
    soundProfile: 'none' as SoundProfile,
    scriptCode:
      'obj.position.x = startPos.x + Math.sin(t) * radius;\nobj.rotationDeg.y += dt * speed * 12;',
  };

  const updateScript = (patch: Partial<typeof script>) => {
    if (!target) return;
    onUpdateObject(target.id, {
      script: { ...script, ...patch },
    });
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#0d1017] text-slate-100 p-3 sm:p-4 gap-3 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Code2 className="w-4 h-4 text-amber-400" />
          <span
            className="text-sm font-bold text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Live Script &amp; Audio Code
          </span>
        </div>

        <div className="flex items-center gap-2">
          {objects.length > 0 && (
            <select
              value={target?.id ?? ''}
              onChange={(e) => onSelectObject(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[#161a24] border border-white/12 text-xs text-white focus:outline-none focus:border-amber-400"
            >
              {objects.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.fileNumber ? `#${o.fileNumber} ` : ''}
                  {o.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={onRunPreview}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Run Live</span>
          </button>
        </div>
      </div>

      {!target ? (
        <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
          Upload a 3D file or add a car/robot/drone first to attach a live script.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <label className="space-y-1">
              <span className="block text-[10px] text-slate-400">Behavior</span>
              <select
                value={script.preset}
                onChange={(e) =>
                  updateScript({
                    enabled: e.target.value !== 'none',
                    preset: e.target.value as ScriptPreset,
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#161a24] border border-white/12 text-xs text-white"
              >
                <option value="none">None</option>
                <option value="custom_code">Custom JS</option>
                <option value="patrol_loop">Patrol Loop</option>
                <option value="circle_orbit">Circle Orbit</option>
                <option value="hover_bob">Hover / Drone</option>
                <option value="turntable">Turntable</option>
                <option value="follow_target">Follow #N</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="flex items-center gap-1 text-[10px] text-slate-400">
                <Volume2 className="w-3 h-3" /> Sound Synth
              </span>
              <select
                value={script.soundProfile}
                onChange={(e) =>
                  updateScript({
                    enabled: true,
                    soundProfile: e.target.value as SoundProfile,
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#161a24] border border-white/12 text-xs text-white"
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

            <label className="space-y-1">
              <span className="block text-[10px] text-slate-400">Speed</span>
              <input
                type="number"
                step={0.5}
                value={script.speed}
                onChange={(e) => updateScript({ speed: Number(e.target.value) || 1 })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#161a24] border border-white/12 text-xs font-mono text-white"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-[10px] text-slate-400">Radius (m)</span>
              <input
                type="number"
                step={1}
                value={script.radius}
                onChange={(e) => updateScript({ radius: Number(e.target.value) || 4 })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#161a24] border border-white/12 text-xs font-mono text-white"
              />
            </label>
          </div>

          <div className="flex-1 min-h-[160px] flex flex-col gap-1.5">
            <span className="text-[11px] text-slate-400 font-mono">
              // Frame Script (obj.position, obj.rotationDeg, dt, t, speed, radius, startPos)
            </span>
            <textarea
              value={
                script.scriptCode ??
                'obj.position.x = startPos.x + Math.sin(t) * radius;\nobj.rotationDeg.y += dt * speed * 12;'
              }
              onChange={(e) =>
                updateScript({
                  enabled: true,
                  preset: 'custom_code',
                  scriptCode: e.target.value,
                })
              }
              spellCheck={false}
              className="flex-1 w-full p-3 rounded-xl bg-[#11141c] border border-white/12 text-xs font-mono text-amber-200 focus:outline-none focus:border-amber-400 resize-none leading-relaxed"
            />
          </div>
        </>
      )}
    </div>
  );
};
