import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowUp,
  Bot,
  Camera,
  ChevronDown,
  ExternalLink,
  ImagePlus,
  MessageSquare,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AgentMethod,
  AiModelChoice,
  ChatImageAttachment,
  ChatThread,
  SceneObjectRecord,
} from '../types/scene';

interface AiArchitectPanelProps {
  threads: ChatThread[];
  activeThread: ChatThread;
  showHistory: boolean;
  objects: SceneObjectRecord[];
  isSending: boolean;
  method: AgentMethod;
  modelChoice: AiModelChoice;
  compactMode?: boolean;
  onCloseHistory: () => void;
  onSelectThread: (id: string) => void;
  onCreateThread: () => void;
  onDeleteThread: (id: string) => void;
  onChangeMethod: (method: AgentMethod) => void;
  onChangeModelChoice: (model: AiModelChoice) => void;
  onCapturePreviewScreenshot: () => ChatImageAttachment | null;
  onSendMessage: (text: string, images: ChatImageAttachment[]) => void;
  onQuickAddCar?: () => void;
}

const SLASH_COMMANDS: {
  cmd: string;
  label: string;
  template: string;
}[] = [
  { cmd: '/car', label: 'Add car + road + steering', template: 'Add a drivable car on a road and enable steering wheel HUD' },
  { cmd: '/place', label: 'Place #2 beside #1', template: 'Place #2 cleanly beside #1 on top of the floor' },
  { cmd: '/script', label: 'Write patrol & sound script', template: 'Write a patrol loop script with sports engine sound for #1 and run it live' },
  { cmd: '/sound', label: 'Attach sound profile', template: 'Attach an engine or rotor sound profile to the selected object' },
  { cmd: '/track', label: 'Camera track object', template: 'Track #1 with chase camera' },
  { cmd: '/controls', label: 'Add steering & pedals', template: 'Enable steering wheel, gas/brake pedals, and speedometer for #1' },
  { cmd: '/ground', label: 'Land all models on floor', template: 'Snap all uploaded models cleanly onto the top of the ground floor' },
  { cmd: '/search', label: 'Search real-world car specs', template: 'Search real Porsche 911 GT3 dimensions and scale #1 accurately' },
];

function fileToAttachment(file: File): Promise<ChatImageAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const base64 = result.replace(/^data:[^;]+;base64,/, '');
      resolve({
        mimeType: file.type || 'image/png',
        data: base64,
        previewUrl: result,
      });
    };
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });
}

export const AiArchitectPanel: React.FC<AiArchitectPanelProps> = ({
  threads,
  activeThread,
  showHistory,
  objects,
  isSending,
  method,
  modelChoice,
  compactMode = false,
  onCloseHistory,
  onSelectThread,
  onCreateThread,
  onDeleteThread,
  onChangeMethod,
  onChangeModelChoice,
  onCapturePreviewScreenshot,
  onSendMessage,
  onQuickAddCar,
}) => {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatImageAttachment[]>([]);
  const [methodMenuOpen, setMethodMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);

  const messages = activeThread.messages;
  const uploadedFiles = objects.filter((o) => o.kind === 'glb' && o.fileNumber !== undefined);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isSending, activeThread.id]);

  const showSlashMenu = input.startsWith('/') && !input.includes(' ');
  const filteredSlash = showSlashMenu
    ? SLASH_COMMANDS.filter((s) => s.cmd.includes(input.toLowerCase()))
    : [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if ((!trimmed && attachments.length === 0) || isSending) return;
    const imgs = [...attachments];
    setInput('');
    setAttachments([]);
    onSendMessage(trimmed, imgs);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const handleAttachImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 3 - attachments.length);
    e.target.value = '';
    if (files.length === 0) return;
    try {
      const converted = await Promise.all(files.map(fileToAttachment));
      setAttachments((prev) => [...prev, ...converted].slice(0, 3));
    } catch {
      // ignore invalid image
    }
  };

  const handleSnapPreview = () => {
    if (attachments.length >= 3) return;
    const shot = onCapturePreviewScreenshot();
    if (shot) {
      setAttachments((prev) => [...prev, shot].slice(0, 3));
    }
  };

  const methodLabel =
    method === 'script' ? 'Script' : method === 'ask' ? 'Ask' : 'Agent';
  const modelLabel = modelChoice === 'lite' ? 'Lite' : 'Hydrogen';

  return (
    <div className="relative flex flex-col h-full bg-[#11141c] text-slate-100 min-h-0">
      <input
        ref={imgInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        onChange={(e) => void handleAttachImages(e)}
        className="sr-only"
      />

      {/* Selectable Chat Threads History Overlay */}
      {showHistory && (
        <div className="border-b border-white/10 bg-[#151923] p-2.5 space-y-1.5 shrink-0 max-h-52 overflow-y-auto">
          <div className="flex items-center justify-between px-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Chat Threads ({threads.length})
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onCreateThread();
                  onCloseHistory();
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-bold cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>New Chat</span>
              </button>
              <button
                type="button"
                onClick={onCloseHistory}
                className="p-0.5 rounded text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-1">
            {threads.map((t) => {
              const isActive = t.id === activeThread.id;
              return (
                <div
                  key={t.id}
                  onClick={() => {
                    onSelectThread(t.id);
                    onCloseHistory();
                  }}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                    isActive
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                      : 'bg-[#11141c] hover:bg-[#191e2b] border-white/5 text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <MessageSquare className="w-3 h-3 shrink-0 text-amber-400" />
                    <span className="truncate font-medium">{t.title}</span>
                    <span className="text-[10px] text-slate-500 font-mono shrink-0">
                      ({t.messages.length})
                    </span>
                  </div>
                  {threads.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteThread(t.id);
                      }}
                      className="p-1 rounded text-slate-500 hover:text-red-400 cursor-pointer"
                      title="Delete chat thread"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Selectable Multi-Chat Strip when >1 thread */}
      {threads.length > 1 && !showHistory && (
        <div className="px-2.5 py-1.5 border-b border-white/8 flex items-center gap-1 overflow-x-auto shrink-0">
          {threads.map((t) => {
            const isActive = t.id === activeThread.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectThread(t.id)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-[#171b26] text-slate-400 hover:text-white border border-white/5'
                }`}
              >
                {t.title}
              </button>
            );
          })}
        </div>
      )}

      {/* Uploaded File Number Chips */}
      {uploadedFiles.length > 0 && (
        <div className="px-2.5 py-1.5 border-b border-white/8 flex items-center gap-1.5 overflow-x-auto shrink-0">
          <span className="text-[10px] text-slate-400 shrink-0">Files:</span>
          {uploadedFiles.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setInput((prev) => `${prev ? prev + ' ' : ''}#${f.fileNumber} `)}
              className="px-1.5 py-0.5 rounded bg-[#181d29] hover:bg-[#22293a] border border-amber-500/35 text-[11px] font-mono text-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              #{f.fileNumber} {f.name.slice(0, 12)}
            </button>
          ))}
        </div>
      )}

      {/* Chat Messages / Spline Welcome Cards */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5">
        {messages.length === 0 && (
          <div className="space-y-2.5">
            {/* Card 1: Build with the AI Agent */}
            <div className="rounded-xl bg-[#161a24] border border-white/10 px-3.5 py-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">
                  <span className="text-amber-400">Build</span> with the AI agent
                </div>
                {!compactMode && (
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Place #1/#2 models, write physics scripts &amp; HUD controls.
                  </p>
                )}
              </div>
              {onQuickAddCar && (
                <button
                  type="button"
                  onClick={onQuickAddCar}
                  className="px-2.5 py-1.5 rounded-lg bg-[#222736] hover:bg-amber-500 hover:text-slate-950 border border-white/12 text-[11px] font-semibold text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  + Car Demo
                </button>
              )}
            </div>

            {/* Card 2: Connect Live 3D & Code Tools */}
            <button
              type="button"
              onClick={() =>
                onSendMessage(
                  uploadedFiles.length > 0
                    ? `Land #${uploadedFiles[0].fileNumber} cleanly on the floor, add steering controls, and track it`
                    : 'Build a car on a straight road with a ramp, steering wheel HUD, and sports engine sound',
                  [],
                )
              }
              className="w-full text-left rounded-xl bg-[#161a24] hover:bg-[#1c212e] border border-white/10 hover:border-amber-500/40 px-3.5 py-3 flex items-center gap-3 transition-colors cursor-pointer"
            >
              <div className="w-8 h-8 rounded-lg bg-[#212634] border border-white/10 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-amber-400" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">
                  Live 3D Scene &amp; Script Tools
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  Tap to auto-build track, sound synth &amp; driving HUD.
                </div>
              </div>
            </button>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col gap-1 ${
              msg.role === 'user' ? 'items-end' : 'items-start'
            }`}
          >
            <div
              className={`max-w-[92%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-amber-500 text-slate-950 font-medium'
                  : 'bg-[#171b26] border border-white/10 text-slate-200'
              }`}
            >
              {msg.imageUrls && msg.imageUrls.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-1.5">
                  {msg.imageUrls.map((url, idx) => (
                    <img
                      key={`${msg.id}-img-${idx}`}
                      src={url}
                      alt="Scene attachment"
                      className="h-16 w-24 object-cover rounded-lg border border-black/20"
                    />
                  ))}
                </div>
              )}

              {msg.text && <p className="whitespace-pre-wrap">{msg.text}</p>}

              {msg.actions && msg.actions.length > 0 && (
                <div className="mt-1.5 pt-1 border-t border-white/10 flex flex-wrap gap-1.5 text-[10px] font-mono text-amber-300">
                  {msg.actions.map((act, i) => (
                    <span
                      key={`${msg.id}-act-${i}`}
                      className="px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/25"
                    >
                      {act}
                    </span>
                  ))}
                </div>
              )}

              {msg.sources && msg.sources.length > 0 && (
                <div className="mt-1.5 pt-1 border-t border-white/10 space-y-0.5">
                  {msg.sources.slice(0, 3).map((src, i) => (
                    <a
                      key={`${msg.id}-src-${i}`}
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 text-[10px] text-sky-300 hover:text-sky-200 underline truncate"
                    >
                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{src.title}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {isSending && (
          <div className="flex items-start">
            <div className="rounded-xl px-3 py-1.5 bg-[#171b26] border border-white/10 text-xs text-amber-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 animate-pulse" />
              <span>Working on 3D scene…</span>
            </div>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Slash Command Popover */}
      {filteredSlash.length > 0 && (
        <div className="mx-3 mb-1 rounded-xl bg-[#181d2a] border border-white/15 shadow-2xl overflow-hidden shrink-0 max-h-40 overflow-y-auto">
          {filteredSlash.map((item) => (
            <button
              key={item.cmd}
              type="button"
              onClick={() => setInput(item.template)}
              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-amber-500/15 text-xs cursor-pointer border-b border-white/5 last:border-b-0"
            >
              <span className="font-mono font-semibold text-amber-400">{item.cmd}</span>
              <span className="text-[11px] text-slate-300 truncate">{item.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Pending Image Attachments */}
      {attachments.length > 0 && (
        <div className="px-3 pb-1 flex items-center gap-2 overflow-x-auto shrink-0">
          {attachments.map((att, idx) => (
            <div key={`att-${idx}`} className="relative shrink-0">
              <img
                src={att.previewUrl}
                alt="Pending attachment"
                className="h-11 w-16 object-cover rounded-lg border border-amber-500/45"
              />
              <button
                type="button"
                onClick={() =>
                  setAttachments((prev) => prev.filter((_, i) => i !== idx))
                }
                className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-slate-900 border border-white/20 text-white flex items-center justify-center cursor-pointer"
                aria-label="Remove image"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Spline-Inspired Rounded Bottom Composer Card */}
      <form onSubmit={handleSubmit} className="p-2.5 pt-1 shrink-0">
        <div className="rounded-2xl bg-[#161a24] border border-white/12 focus-within:border-amber-500/60 p-2.5 flex flex-col gap-2">
          <textarea
            rows={compactMode ? 1 : 2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type or use / for commands"
            className="w-full bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none resize-none leading-relaxed"
          />

          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1 flex-wrap relative">
              <button
                type="button"
                onClick={() => imgInputRef.current?.click()}
                disabled={attachments.length >= 3}
                className="w-7 h-7 rounded-lg hover:bg-white/10 disabled:opacity-40 text-slate-300 flex items-center justify-center cursor-pointer"
                title="Attach picture or reference"
              >
                <ImagePlus className="w-4 h-4" />
              </button>

              {/* Method Selector: Agent | Script | Ask */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setMethodMenuOpen((v) => !v);
                    setModelMenuOpen(false);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white/8 text-[11px] font-medium text-slate-200 cursor-pointer"
                >
                  <Bot className="w-3.5 h-3.5 text-amber-400" />
                  <span>{methodLabel}</span>
                  <ChevronDown className="w-3 h-3 text-slate-400" />
                </button>
                {methodMenuOpen && (
                  <div className="absolute bottom-8 left-0 w-32 rounded-xl bg-[#1a1f2c] border border-white/15 shadow-2xl py-1 z-30">
                    {(
                      [
                        { id: 'agent', label: 'Agent (Edit 3D)' },
                        { id: 'script', label: 'Script (Code)' },
                        { id: 'ask', label: 'Ask (Search)' },
                      ] as { id: AgentMethod; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          onChangeMethod(m.id);
                          setMethodMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-1.5 text-[11px] cursor-pointer ${
                          method === m.id
                            ? 'bg-amber-500/20 text-amber-300 font-semibold'
                            : 'text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Model Selector: Hydrogen | Lite */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setModelMenuOpen((v) => !v);
                    setMethodMenuOpen(false);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white/8 text-[11px] font-medium text-slate-300 cursor-pointer"
                >
                  <span>{modelLabel}</span>
                  <ChevronDown className="w-3 h-3 text-slate-400" />
                </button>
                {modelMenuOpen && (
                  <div className="absolute bottom-8 left-0 w-36 rounded-xl bg-[#1a1f2c] border border-white/15 shadow-2xl py-1 z-30">
                    {(
                      [
                        { id: 'hydrogen', label: 'Hydrogen (Smart)' },
                        { id: 'lite', label: 'Lite (Fastest)' },
                      ] as { id: AiModelChoice; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          onChangeModelChoice(m.id);
                          setModelMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-1.5 text-[11px] cursor-pointer ${
                          modelChoice === m.id
                            ? 'bg-amber-500/20 text-amber-300 font-semibold'
                            : 'text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleSnapPreview}
                disabled={attachments.length >= 3}
                className="w-7 h-7 rounded-lg hover:bg-white/10 disabled:opacity-40 text-amber-400 flex items-center justify-center cursor-pointer"
                title="Capture 3D Viewport Snapshot"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="submit"
              disabled={(!input.trim() && attachments.length === 0) || isSending}
              className="w-8 h-8 rounded-full bg-amber-500 hover:bg-amber-400 disabled:bg-[#232836] disabled:text-slate-500 text-slate-950 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title="Send to Gemini AI"
            >
              <ArrowUp className="w-4 h-4 stroke-[2.5]" />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
