import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Monitor, Video } from 'lucide-react';
import type { RemoteVideoStream } from '../hooks/useRoomVoice';

interface StudyRoomVideoGridProps {
  localStream: MediaStream | null;
  localDisplayName: string;
  localCameraOn: boolean;
  localScreenSharing: boolean;
  localFacingMode: 'user' | 'environment';
  remoteVideos: RemoteVideoStream[];
}

const VideoTile: React.FC<{
  stream: MediaStream;
  label: string;
  isLocal?: boolean;
  isScreen?: boolean;
  mirror?: boolean;
  spotlight?: boolean;
  onToggleSpotlight: () => void;
}> = ({ stream, label, isLocal, isScreen, mirror, spotlight, onToggleSpotlight }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    void el.play().catch(() => {
      // autoplay handled by muted attribute
    });
  }, [stream]);

  return (
    <div
      className={`relative rounded-xl overflow-hidden border border-slate-200 dark:border-[#27272A] bg-[#0B1117] ${
        spotlight ? 'col-span-full aspect-video max-h-[460px]' : 'aspect-video max-h-[240px]'
      }`}
    >
      {/* Keep video strictly muted — all remote audio flows through the single AEC audio sink */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`w-full h-full ${isScreen ? 'object-contain' : 'object-cover'} ${
          mirror ? '-scale-x-100' : ''
        }`}
      />
      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 pointer-events-none">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/70 text-white text-[11px] font-semibold backdrop-blur-sm">
          {isScreen ? (
            <Monitor className="w-3 h-3 text-[#22C55E]" />
          ) : (
            <Video className="w-3 h-3 text-[#22C55E]" />
          )}
          <span className="truncate max-w-[180px]">
            {label}
            {isLocal ? ' (You)' : ''}
            {isScreen ? ' · Screen' : ''}
          </span>
        </span>
        <button
          type="button"
          onClick={onToggleSpotlight}
          className="pointer-events-auto p-1.5 rounded-lg bg-black/70 hover:bg-black/90 text-white cursor-pointer"
          title={spotlight ? 'Exit full view' : 'Expand view'}
        >
          {spotlight ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
};

export const StudyRoomVideoGrid: React.FC<StudyRoomVideoGridProps> = ({
  localStream,
  localDisplayName,
  localCameraOn,
  localScreenSharing,
  localFacingMode,
  remoteVideos,
}) => {
  const [spotlightId, setSpotlightId] = useState<string | null>(null);
  const showLocal = Boolean(localStream && (localCameraOn || localScreenSharing));

  if (!showLocal && remoteVideos.length === 0) return null;

  const totalTiles = (showLocal ? 1 : 0) + remoteVideos.length;

  return (
    <div
      className={`grid gap-3 ${
        totalTiles === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
      }`}
    >
      {showLocal && localStream && (
        <VideoTile
          stream={localStream}
          label={localDisplayName}
          isLocal
          isScreen={localScreenSharing}
          mirror={localCameraOn && !localScreenSharing && localFacingMode === 'user'}
          spotlight={spotlightId === '__local__'}
          onToggleSpotlight={() =>
            setSpotlightId((prev) => (prev === '__local__' ? null : '__local__'))
          }
        />
      )}
      {remoteVideos.map((rv) => (
        <VideoTile
          key={rv.uid}
          stream={rv.stream}
          label={rv.displayName}
          isScreen={rv.screenSharing}
          spotlight={spotlightId === rv.uid}
          onToggleSpotlight={() =>
            setSpotlightId((prev) => (prev === rv.uid ? null : rv.uid))
          }
        />
      ))}
    </div>
  );
};
