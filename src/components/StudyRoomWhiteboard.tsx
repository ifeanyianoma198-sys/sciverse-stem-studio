import React, { useEffect, useRef, useState } from 'react';
import {
  PenTool,
  Eraser,
  Minus,
  Square,
  Circle,
  Type,
  Undo2,
  Trash2,
  ImagePlus,
  Download,
  X,
  Loader2,
} from 'lucide-react';
import {
  addWhiteboardStroke,
  clearWhiteboardStrokes,
  compressImageToDataUrl,
  deleteWhiteboardStroke,
  removeBoardBackground,
  uploadBoardBackground,
  type BoardBackgroundAsset,
  type RoomUserIdentity,
  type WhiteboardStroke,
  type WhiteboardTool,
} from '../services/studyRoomFirestoreService';

interface StudyRoomWhiteboardProps {
  roomId: string;
  user: RoomUserIdentity;
  strokes: WhiteboardStroke[];
  background: BoardBackgroundAsset | null;
  isMod: boolean;
  isMuted: boolean;
  whiteboardLocked: boolean;
  roomClosed: boolean;
  onError: (msg: string) => void;
}

const COLORS = ['#22C55E', '#38BDF8', '#F59E0B', '#F43F5E', '#FFFFFF'];
const WIDTHS = [2, 4, 8];

function drawStroke(ctx: CanvasRenderingContext2D, st: {
  tool: WhiteboardTool;
  color: string;
  width: number;
  points: number[];
  text?: string;
}) {
  if (!Array.isArray(st.points) || st.points.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (st.tool === 'text') {
    if (st.text) {
      ctx.fillStyle = st.color || '#FFFFFF';
      const fontSize = Math.max(14, Math.min(28, 12 + (st.width || 3) * 2));
      ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
      ctx.fillText(st.text, st.points[0], st.points[1]);
    }
    ctx.restore();
    return;
  }

  ctx.strokeStyle = st.tool === 'eraser' ? '#0B1117' : st.color || '#22C55E';
  ctx.lineWidth = st.tool === 'eraser' ? Math.max(16, (st.width || 3) * 4) : st.width || 3;

  if (st.tool === 'line' && st.points.length >= 4) {
    ctx.beginPath();
    ctx.moveTo(st.points[0], st.points[1]);
    ctx.lineTo(st.points[2], st.points[3]);
    ctx.stroke();
  } else if (st.tool === 'rect' && st.points.length >= 4) {
    const x = st.points[0];
    const y = st.points[1];
    const w = st.points[2] - x;
    const h = st.points[3] - y;
    ctx.strokeRect(x, y, w, h);
  } else if (st.tool === 'circle' && st.points.length >= 4) {
    const cx = (st.points[0] + st.points[2]) / 2;
    const cy = (st.points[1] + st.points[3]) / 2;
    const rx = Math.abs(st.points[2] - st.points[0]) / 2;
    const ry = Math.abs(st.points[3] - st.points[1]) / 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(st.points[0], st.points[1]);
    for (let i = 2; i < st.points.length; i += 2) {
      ctx.lineTo(st.points[i], st.points[i + 1]);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export const StudyRoomWhiteboard: React.FC<StudyRoomWhiteboardProps> = ({
  roomId,
  user,
  strokes,
  background,
  isMod,
  isMuted,
  whiteboardLocked,
  roomClosed,
  onError,
}) => {
  const boardRef = useRef<HTMLCanvasElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tool, setTool] = useState<WhiteboardTool>('pen');
  const [color, setColor] = useState('#22C55E');
  const [width, setWidth] = useState(3);
  const [uploadingBg, setUploadingBg] = useState(false);
  const [bgLoadedKey, setBgLoadedKey] = useState('');

  // Draft text overlay (in-canvas, no window.prompt)
  const [pendingText, setPendingText] = useState<{
    x: number;
    y: number;
    pctX: number;
    pctY: number;
    value: string;
  } | null>(null);

  // Drawing refs
  const isDrawingRef = useRef(false);
  const startPtRef = useRef<[number, number]>([0, 0]);
  const ptsRef = useRef<number[]>([]);

  const blocked = (whiteboardLocked && !isMod) || roomClosed || isMuted;

  // Load background image object when synced background changes
  useEffect(() => {
    const src = background?.imageDataUrl || '';
    if (!src) {
      bgImgRef.current = null;
      setBgLoadedKey('');
      return;
    }
    const img = new Image();
    img.onload = () => {
      bgImgRef.current = img;
      setBgLoadedKey(src.slice(0, 64) + src.length);
    };
    img.onerror = () => {
      bgImgRef.current = null;
      setBgLoadedKey('');
    };
    img.src = src;
  }, [background?.imageDataUrl]);

  const paintBaseAndStrokes = (draft?: {
    tool: WhiteboardTool;
    color: string;
    width: number;
    points: number[];
  }) => {
    const c = boardRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0B1117';
    ctx.fillRect(0, 0, c.width, c.height);

    // Subtle grid
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let x = 40; x < c.width; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, c.height);
      ctx.stroke();
    }
    for (let y = 40; y < c.height; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(c.width, y);
      ctx.stroke();
    }

    // Background question photo (contain fit)
    const img = bgImgRef.current;
    if (img && img.width > 0 && img.height > 0) {
      const scale = Math.min(c.width / img.width, c.height / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      const dx = (c.width - dw) / 2;
      const dy = (c.height - dh) / 2;
      ctx.save();
      ctx.globalAlpha = 0.92;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    }

    strokes.forEach((st) => drawStroke(ctx, st));
    if (draft) drawStroke(ctx, draft);
  };

  useEffect(() => {
    paintBaseAndStrokes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes, bgLoadedKey]);

  const getPt = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const c = boardRef.current!;
    const rect = c.getBoundingClientRect();
    return [
      Math.round(((e.clientX - rect.left) / rect.width) * c.width),
      Math.round(((e.clientY - rect.top) / rect.height) * c.height),
    ];
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (blocked || !boardRef.current) return;
    const c = boardRef.current;
    const [x, y] = getPt(e);

    if (tool === 'text') {
      const rect = c.getBoundingClientRect();
      setPendingText({
        x,
        y,
        pctX: Math.min(82, Math.max(2, ((e.clientX - rect.left) / rect.width) * 100)),
        pctY: Math.min(88, Math.max(6, ((e.clientY - rect.top) / rect.height) * 100)),
        value: '',
      });
      return;
    }

    c.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    startPtRef.current = [x, y];
    ptsRef.current = [x, y];
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || blocked || !boardRef.current) return;
    const [x, y] = getPt(e);

    if (tool === 'line' || tool === 'rect' || tool === 'circle') {
      const [sx, sy] = startPtRef.current;
      ptsRef.current = [sx, sy, x, y];
      paintBaseAndStrokes({ tool, color, width, points: ptsRef.current });
      return;
    }

    const pts = ptsRef.current;
    if (pts.length >= 380) return;
    pts.push(x, y);
    paintBaseAndStrokes({ tool, color, width, points: pts });
  };

  const onUp = async (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    try {
      boardRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const pts = ptsRef.current;
    ptsRef.current = [];
    if (blocked || pts.length < 2) return;

    try {
      onError('');
      await addWhiteboardStroke(roomId, user, {
        tool,
        color,
        width,
        points: pts,
      });
    } catch (err: any) {
      onError(err?.message || 'Unable to sync whiteboard drawing.');
    }
  };

  const commitText = async () => {
    if (!pendingText) return;
    const trimmed = pendingText.value.trim();
    const { x, y } = pendingText;
    setPendingText(null);
    if (!trimmed || blocked) return;
    try {
      onError('');
      await addWhiteboardStroke(roomId, user, {
        tool: 'text',
        color,
        width,
        points: [x, y],
        text: trimmed,
      });
    } catch (err: any) {
      onError(err?.message || 'Unable to add text label.');
    }
  };

  const handleUndo = async () => {
    if (blocked) return;
    const candidate = [...strokes]
      .reverse()
      .find((s) => (isMod ? true : s.authorId === user.uid));
    if (!candidate) return;
    try {
      onError('');
      await deleteWhiteboardStroke(roomId, candidate.id);
    } catch (err: any) {
      onError(err?.message || 'Unable to undo stroke.');
    }
  };

  const handleClear = async () => {
    if (!isMod) return;
    try {
      onError('');
      await clearWhiteboardStrokes(roomId);
    } catch (err: any) {
      onError(err?.message || 'Unable to clear whiteboard.');
    }
  };

  const handleBgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || blocked) return;
    setUploadingBg(true);
    try {
      onError('');
      const dataUrl = await compressImageToDataUrl(file, 1080, 480000);
      await uploadBoardBackground(roomId, user, dataUrl);
    } catch (err: any) {
      onError(err?.message || 'Could not upload question image.');
    } finally {
      setUploadingBg(false);
    }
  };

  const handleRemoveBg = async () => {
    if (!background) return;
    if (!isMod && background.uploadedBy !== user.uid) return;
    try {
      onError('');
      await removeBoardBackground(roomId);
    } catch (err: any) {
      onError(err?.message || 'Unable to remove background image.');
    }
  };

  const handleSavePng = () => {
    const c = boardRef.current;
    if (!c) return;
    paintBaseAndStrokes();
    const link = document.createElement('a');
    link.download = `sciverse-whiteboard-${Date.now()}.png`;
    link.href = c.toDataURL('image/png');
    link.click();
  };

  const canUndo =
    !blocked && strokes.some((s) => (isMod ? true : s.authorId === user.uid));

  const tools: { id: WhiteboardTool; label: string; icon: React.ReactNode }[] = [
    { id: 'pen', label: 'Pen', icon: <PenTool className="w-3.5 h-3.5" /> },
    { id: 'eraser', label: 'Eraser', icon: <Eraser className="w-3.5 h-3.5" /> },
    { id: 'line', label: 'Line', icon: <Minus className="w-3.5 h-3.5 -rotate-45" /> },
    { id: 'rect', label: 'Rect', icon: <Square className="w-3.5 h-3.5" /> },
    { id: 'circle', label: 'Circle', icon: <Circle className="w-3.5 h-3.5" /> },
    { id: 'text', label: 'Text', icon: <Type className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-3">
      {/* Tool Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {tools.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTool(t.id);
                setPendingText(null);
              }}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                tool === t.id
                  ? 'bg-[#22C55E] text-white'
                  : 'border border-slate-200 dark:border-[#27272A] text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#18181B]'
              }`}
              title={t.label}
            >
              {t.icon}
              <span className="hidden sm:inline">{t.label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={`Color ${c}`}
              className={`w-5 h-5 rounded-full border cursor-pointer ${
                color === c ? 'ring-2 ring-[#22C55E] scale-110' : 'border-slate-400'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
          <div className="flex items-center gap-1 ml-1 pl-2 border-l border-slate-200 dark:border-[#27272A]">
            {WIDTHS.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWidth(w)}
                title={`Size ${w}px`}
                className={`w-6 h-6 rounded-md flex items-center justify-center cursor-pointer ${
                  width === w
                    ? 'bg-[#22C55E]/20 border border-[#22C55E]'
                    : 'border border-slate-200 dark:border-[#27272A]'
                }`}
              >
                <span
                  className="rounded-full bg-slate-700 dark:bg-zinc-200"
                  style={{ width: w + 3, height: w + 3 }}
                />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!canUndo}
            onClick={handleUndo}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] disabled:opacity-40 font-semibold flex items-center gap-1 cursor-pointer hover:bg-slate-100 dark:hover:bg-[#18181B]"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleBgUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={blocked || uploadingBg}
            onClick={() => fileInputRef.current?.click()}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] disabled:opacity-40 font-semibold flex items-center gap-1 cursor-pointer hover:bg-slate-100 dark:hover:bg-[#18181B]"
          >
            {uploadingBg ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#22C55E]" />
            ) : (
              <ImagePlus className="w-3.5 h-3.5 text-[#22C55E]" />
            )}
            <span>Question Photo</span>
          </button>

          {background && (isMod || background.uploadedBy === user.uid) && (
            <button
              type="button"
              onClick={handleRemoveBg}
              className="px-2.5 py-1.5 rounded-lg border border-amber-500/30 text-amber-500 font-semibold flex items-center gap-1 cursor-pointer hover:bg-amber-500/10"
            >
              <X className="w-3.5 h-3.5" />
              <span>Remove Photo</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSavePng}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] font-semibold flex items-center gap-1 cursor-pointer hover:bg-slate-100 dark:hover:bg-[#18181B]"
          >
            <Download className="w-3.5 h-3.5 text-[#22C55E]" />
            <span>Save PNG</span>
          </button>
          {isMod && (
            <button
              type="button"
              onClick={handleClear}
              className="text-xs font-semibold text-rose-500 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Canvas */}
      <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-[#27272A] relative bg-[#0B1117]">
        <canvas
          ref={boardRef}
          width={760}
          height={420}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          className={`w-full h-auto block touch-none ${
            blocked ? 'cursor-not-allowed' : tool === 'text' ? 'cursor-text' : 'cursor-crosshair'
          }`}
        />

        {pendingText && (
          <div
            className="absolute z-10 flex items-center gap-1 bg-slate-900/95 border border-[#22C55E] rounded-lg p-1 shadow-lg"
            style={{ left: `${pendingText.pctX}%`, top: `${pendingText.pctY}%` }}
          >
            <input
              autoFocus
              type="text"
              maxLength={120}
              value={pendingText.value}
              onChange={(e) => setPendingText({ ...pendingText, value: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void commitText();
                if (e.key === 'Escape') setPendingText(null);
              }}
              placeholder="Type label..."
              className="bg-transparent text-white text-xs px-2 py-1 outline-none w-36"
            />
            <button
              type="button"
              onClick={() => void commitText()}
              className="px-2 py-1 rounded bg-[#22C55E] text-white text-[11px] font-bold cursor-pointer"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => setPendingText(null)}
              className="p-1 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#A1A1AA]">
        <span>
          {roomClosed
            ? 'This room is closed (read-only archive).'
            : whiteboardLocked && !isMod
            ? 'Whiteboard is locked by the host/moderator.'
            : isMuted
            ? 'You are muted by a moderator.'
            : `Live Synced Canvas · ${strokes.length} items${background ? ' · Question photo attached' : ''}`}
        </span>
        {tool === 'text' && !blocked && (
          <span className="text-[#22C55E]">Click anywhere on the board to place text</span>
        )}
      </div>
    </div>
  );
};
