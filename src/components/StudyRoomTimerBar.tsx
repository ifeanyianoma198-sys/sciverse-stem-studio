import React, { useEffect, useRef, useState } from 'react';
import { Timer, Play, Pause, RotateCcw, Coffee, Brain } from 'lucide-react';
import {
  updateRoomMeta,
  type RoomTimerState,
} from '../services/studyRoomFirestoreService';

interface StudyRoomTimerBarProps {
  roomId: string;
  timer?: RoomTimerState;
  isMod: boolean;
  roomClosed: boolean;
}

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.25);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.85);
  } catch {
    // ignore audio block
  }
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const StudyRoomTimerBar: React.FC<StudyRoomTimerBarProps> = ({
  roomId,
  timer,
  isMod,
  roomClosed,
}) => {
  const current: RoomTimerState = timer || {
    mode: 'focus',
    running: false,
    durationSec: 25 * 60,
    endAtMs: 0,
    remainingSec: 25 * 60,
  };

  const [displaySec, setDisplaySec] = useState(current.remainingSec);
  const chimedEndRef = useRef<number>(0);

  useEffect(() => {
    const compute = () => {
      if (current.running && current.endAtMs > 0) {
        const rem = Math.max(0, Math.ceil((current.endAtMs - Date.now()) / 1000));
        setDisplaySec(rem);
        if (rem === 0 && chimedEndRef.current !== current.endAtMs) {
          chimedEndRef.current = current.endAtMs;
          playGentleChime();
        }
      } else {
        setDisplaySec(current.remainingSec);
      }
    };
    compute();
    if (!current.running) return;
    const id = window.setInterval(compute, 500);
    return () => window.clearInterval(id);
  }, [current.running, current.endAtMs, current.remainingSec]);

  const setPreset = async (mode: 'focus' | 'break', minutes: number) => {
    if (!isMod || roomClosed) return;
    const durationSec = minutes * 60;
    await updateRoomMeta(roomId, {
      timer: {
        mode,
        running: false,
        durationSec,
        endAtMs: 0,
        remainingSec: durationSec,
      },
    });
  };

  const toggleStartPause = async () => {
    if (!isMod || roomClosed) return;
    if (current.running) {
      const remainingSec = Math.max(0, Math.ceil((current.endAtMs - Date.now()) / 1000));
      await updateRoomMeta(roomId, {
        timer: {
          ...current,
          running: false,
          endAtMs: 0,
          remainingSec: remainingSec || current.durationSec,
        },
      });
    } else {
      const startSec = displaySec > 0 ? displaySec : current.durationSec;
      await updateRoomMeta(roomId, {
        timer: {
          ...current,
          running: true,
          endAtMs: Date.now() + startSec * 1000,
          remainingSec: startSec,
        },
      });
    }
  };

  const handleReset = async () => {
    if (!isMod || roomClosed) return;
    await updateRoomMeta(roomId, {
      timer: {
        ...current,
        running: false,
        endAtMs: 0,
        remainingSec: current.durationSec,
      },
    });
  };

  const isDone = current.running && displaySec === 0;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <div
          className={`w-8 h-8 rounded-lg flex items-center justify-center ${
            current.mode === 'break'
              ? 'bg-sky-500/15 text-sky-500'
              : 'bg-[#22C55E]/15 text-[#22C55E]'
          }`}
        >
          {current.mode === 'break' ? <Coffee className="w-4 h-4" /> : <Brain className="w-4 h-4" />}
        </div>
        <div>
          <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 flex items-center gap-1">
            <Timer className="w-3 h-3" />
            <span>
              {current.mode === 'break' ? 'Break Timer' : 'Focus Sprint'}{' '}
              {isDone ? '· Time is up!' : current.running ? '· Running' : '· Paused'}
            </span>
          </div>
          <div
            className={`text-lg font-mono font-bold tabular-nums leading-tight ${
              isDone
                ? 'text-amber-500'
                : current.mode === 'break'
                ? 'text-sky-500'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {formatClock(displaySec)}
          </div>
        </div>
      </div>

      {isMod && !roomClosed ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { mode: 'focus' as const, min: 25, label: '25m' },
            { mode: 'focus' as const, min: 45, label: '45m' },
            { mode: 'break' as const, min: 5, label: '5m Break' },
            { mode: 'break' as const, min: 10, label: '10m Break' },
          ].map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => void setPreset(p.mode, p.min)}
              className="px-2 py-1 rounded-md border border-slate-200 dark:border-[#27272A] text-[11px] font-semibold hover:border-[#22C55E] cursor-pointer"
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void toggleStartPause()}
            className="px-2.5 py-1 rounded-md bg-[#22C55E] hover:bg-[#16A34A] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            {current.running && displaySec > 0 ? (
              <>
                <Pause className="w-3 h-3" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3" />
                <span>Start</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleReset()}
            title="Reset timer"
            className="p-1.5 rounded-md border border-slate-200 dark:border-[#27272A] hover:bg-slate-200 dark:hover:bg-[#18181B] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      ) : (
        <span className="text-[11px] text-slate-500">Synced by host</span>
      )}
    </div>
  );
};
