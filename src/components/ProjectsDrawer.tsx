import React, { useState } from 'react';
import {
  X,
  FolderPlus,
  Check,
  Trash2,
  Pencil,
  Layers,
} from 'lucide-react';
import { ProjectMeta } from '../types/scene';
import { PWAInstallButton } from './PWAInstallButton';

interface ProjectsDrawerProps {
  open: boolean;
  projects: ProjectMeta[];
  activeProjectId: string;
  activeProjectName: string;
  onClose: () => void;
  onCreateProject: (name: string) => void;
  onSwitchProject: (id: string) => void;
  onRenameActiveProject: (name: string) => void;
  onDeleteProject: (id: string) => void;
}

export const ProjectsDrawer: React.FC<ProjectsDrawerProps> = ({
  open,
  projects,
  activeProjectId,
  activeProjectName,
  onClose,
  onCreateProject,
  onSwitchProject,
  onRenameActiveProject,
  onDeleteProject,
}) => {
  const [newName, setNewName] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [renameDraft, setRenameDraft] = useState(activeProjectName);

  if (!open) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newName.trim() || `Project ${projects.length + 1}`;
    setNewName('');
    onCreateProject(label);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-start"
      onClick={onClose}
    >
      <div
        className="w-80 max-w-[88vw] h-full bg-[#11141c] border-r border-white/12 flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between bg-[#151923]">
          <div className="flex items-center gap-2">
            <img src="/icon.svg" alt="Forge3D" className="w-5 h-5 rounded" />
            <span
              className="text-sm font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Projects
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Rename Active Project */}
        <div className="p-3.5 border-b border-white/10 space-y-2 bg-[#131720]">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Current Project
          </div>
          {editingName ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (renameDraft.trim()) onRenameActiveProject(renameDraft.trim());
                setEditingName(false);
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                autoFocus
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#0b0d12] border border-amber-400 text-xs text-white focus:outline-none"
              />
              <button
                type="submit"
                className="p-1.5 rounded-lg bg-amber-500 text-slate-950 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white truncate">
                {activeProjectName}
              </span>
              <button
                type="button"
                onClick={() => {
                  setRenameDraft(activeProjectName);
                  setEditingName(true);
                }}
                className="p-1 rounded text-slate-400 hover:text-amber-300 cursor-pointer"
                title="Rename Project"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Start New Project */}
        <form onSubmit={handleCreate} className="p-3.5 border-b border-white/10 space-y-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Start New Separate Project
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New project name..."
              className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-[#0b0d12] border border-white/12 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shrink-0 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>
        </form>

        {/* Saved Projects List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-1.5">
          {projects.map((p) => {
            const isActive = p.id === activeProjectId;
            return (
              <div
                key={p.id}
                onClick={() => {
                  if (!isActive) {
                    onSwitchProject(p.id);
                    onClose();
                  }
                }}
                className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-amber-500/15 border-amber-500/40 text-white'
                    : 'bg-[#161a24] hover:bg-[#1c212e] border-white/5 text-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Layers
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-amber-400' : 'text-slate-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{p.name}</div>
                    <div className="text-[10px] text-slate-400 font-mono">
                      v{p.versionNumber} · {p.objectCount} objects
                    </div>
                  </div>
                </div>

                {projects.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteProject(p.id);
                    }}
                    className="p-1.5 rounded text-slate-500 hover:text-red-400 hover:bg-white/5 cursor-pointer"
                    title="Delete Project"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer with PWA Home Screen Install */}
        <div className="p-3 border-t border-white/10 flex items-center justify-between bg-[#131720]">
          <span className="text-[11px] text-slate-400">Saved locally per project</span>
          <PWAInstallButton />
        </div>
      </div>
    </div>
  );
};
