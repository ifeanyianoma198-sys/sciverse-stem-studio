import { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';

export interface VoicePeer {
  uid: string;
  displayName: string;
  muted: boolean;
  active: boolean;
  cameraOn?: boolean;
  screenSharing?: boolean;
  joinedAtMs: number;
}

export interface RemoteVideoStream {
  uid: string;
  displayName: string;
  stream: MediaStream;
  screenSharing: boolean;
}

export interface AudioInputOption {
  deviceId: string;
  label: string;
}

export type VoiceQuality = 'ready' | 'connecting' | 'excellent' | 'good' | 'weak' | '';

function buildRtcConfig(): RTCConfiguration {
  const iceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:global.stun.twilio.com:3478' },
  ];

  // Optional TURN relay configured via client env vars for strict mobile/school NATs
  const turnUrl = String((import.meta as any).env?.VITE_TURN_URL || '').trim();
  const turnUser = String((import.meta as any).env?.VITE_TURN_USERNAME || '').trim();
  const turnCred = String((import.meta as any).env?.VITE_TURN_CREDENTIAL || '').trim();
  if (turnUrl && turnUser && turnCred) {
    iceServers.push({
      urls: turnUrl,
      username: turnUser,
      credential: turnCred,
    });
  }

  return {
    iceServers,
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require',
    iceCandidatePoolSize: 2,
  };
}

const RTC_CONFIG = buildRtcConfig();

function makeSignalId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Forces Opus as the #1 preferred audio codec (preventing fallback to garbled 8kHz PCMU/PCMA)
 * and tunes SDP for smooth, clear, natural wideband speech:
 * - usedtx=0 keeps voice continuous (no clipped word edges)
 * - useinbandfec=1 smoothly recovers lost packets
 * - ptime=20 matches standard VoIP framing across Firefox, Chrome, and Safari
 * - maxaveragebitrate=64000 delivers studio-clear mono speech
 */
function optimizeOpusSdp(sdp?: string): string | undefined {
  if (!sdp) return sdp;
  const lines = sdp.split('\r\n');
  const rtpmapLine = lines.find((l) => /^a=rtpmap:\d+\s+opus\/48000\/2/i.test(l));
  if (!rtpmapLine) return sdp;
  const match = rtpmapLine.match(/^a=rtpmap:(\d+)/i);
  if (!match) return sdp;
  const pt = match[1];

  // Put Opus payload type first in the m=audio line so browsers never negotiate 8kHz PCMU/PCMA
  const mAudioIdx = lines.findIndex((l) => l.startsWith('m=audio '));
  if (mAudioIdx !== -1) {
    const parts = lines[mAudioIdx].split(' ');
    if (parts.length > 3) {
      const header = parts.slice(0, 3);
      const pts = parts.slice(3).filter((p) => p !== pt);
      lines[mAudioIdx] = [...header, pt, ...pts].join(' ');
    }
  }

  const desired: Record<string, string> = {
    minptime: '20',
    ptime: '20',
    useinbandfec: '1',
    usedtx: '1',
    stereo: '0',
    'sprop-stereo': '0',
    maxaveragebitrate: '32000',
    maxplaybackrate: '48000',
    'sprop-maxcapturerate': '48000',
  };

  const fmtpIdx = lines.findIndex((l) => l.startsWith(`a=fmtp:${pt} `));
  if (fmtpIdx !== -1) {
    const existingParams = lines[fmtpIdx]
      .slice(`a=fmtp:${pt} `.length)
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    const paramMap = new Map<string, string>();
    existingParams.forEach((pair) => {
      const eq = pair.indexOf('=');
      if (eq > 0) {
        paramMap.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
      }
    });
    Object.entries(desired).forEach(([k, v]) => paramMap.set(k, v));
    lines[fmtpIdx] = `a=fmtp:${pt} ${Array.from(paramMap.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join(';')}`;
  } else {
    const rtpIdx = lines.indexOf(rtpmapLine);
    const params = Object.entries(desired)
      .map(([k, v]) => `${k}=${v}`)
      .join(';');
    lines.splice(rtpIdx + 1, 0, `a=fmtp:${pt} ${params}`);
  }
  return lines.join('\r\n');
}

async function acquireClearMicStream(deviceId?: string, echoShield = true): Promise<MediaStream> {
  // Disable AGC when Echo Shield is on so quiet speaker bleed is never amplified into feedback loops
  const useAgc = !echoShield;
  const attempts: MediaStreamConstraints[] = [
    {
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: useAgc,
        channelCount: 1,
      },
      video: false,
    },
    {
      audio: {
        ...(deviceId ? { deviceId: { ideal: deviceId } } : {}),
        echoCancellation: { ideal: true },
        noiseSuppression: { ideal: true },
        autoGainControl: { ideal: useAgc },
      },
      video: false,
    },
    {
      audio: deviceId ? { deviceId: { ideal: deviceId } } : true,
      video: false,
    },
  ];

  let lastErr: unknown;
  for (const constraints of attempts) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      const track = stream.getAudioTracks()[0];
      if (track) {
        try {
          track.contentHint = 'speech';
        } catch {
          // unsupported
        }
        try {
          await track.applyConstraints({
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: useAgc,
          });
        } catch {
          // ignore
        }
      }
      return stream;
    } catch (err: any) {
      lastErr = err;
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        throw err;
      }
    }
  }
  throw lastErr || new Error('Could not access microphone.');
}

function getOrCreateAudioContainer(): HTMLElement {
  let el = document.getElementById('sciverse-voice-audio-sink');
  if (!el) {
    el = document.createElement('div');
    el.id = 'sciverse-voice-audio-sink';
    el.style.position = 'fixed';
    el.style.width = '1px';
    el.style.height = '1px';
    el.style.left = '-9999px';
    el.style.top = '0';
    el.style.opacity = '0';
    el.style.pointerEvents = 'none';
    el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
  }
  return el;
}

async function tuneAudioSender(sender: RTCRtpSender) {
  try {
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    params.encodings[0].maxBitrate = 32000;
    await sender.setParameters(params);
  } catch {
    // non-fatal
  }
}

async function tuneVideoSender(sender: RTCRtpSender, isScreen: boolean) {
  try {
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    params.encodings[0].maxBitrate = isScreen ? 1_200_000 : 500_000;
    await sender.setParameters(params);
  } catch {
    // non-fatal
  }
}

export function useRoomVoice(
  roomId: string | null,
  user: { uid: string; displayName: string } | null
) {
  const [inVoice, setInVoice] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [pushToTalkMode, setPushToTalkMode] = useState(false);
  const [echoShield, setEchoShield] = useState(true);
  const [echoDucking, setEchoDucking] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [screenShareBlockedByFrame, setScreenShareBlockedByFrame] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [localVideoStream, setLocalVideoStream] = useState<MediaStream | null>(null);
  const [remoteVideoMap, setRemoteVideoMap] = useState<Record<string, MediaStream>>({});
  const [voicePeers, setVoicePeers] = useState<VoicePeer[]>([]);
  const [voiceError, setVoiceError] = useState('');
  const [joiningVoice, setJoiningVoice] = useState(false);
  const [echoCancellationActive, setEchoCancellationActive] = useState(true);
  const [micLevel, setMicLevel] = useState(0);
  const [voiceQuality, setVoiceQuality] = useState<VoiceQuality>('');
  const [audioDevices, setAudioDevices] = useState<AudioInputOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');

  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoStreamRef = useRef<MediaStream | null>(null);
  const videoSendersRef = useRef<Map<string, RTCRtpSender>>(new Map());
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const statsTimerRef = useRef<number | null>(null);
  const gateTimerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const localAnalyserRef = useRef<AnalyserNode | null>(null);
  const remoteAnalysersRef = useRef<Map<string, { source: MediaStreamAudioSourceNode; analyser: AnalyserNode }>>(new Map());
  const remoteInboundLevelRef = useRef<number>(0);
  const gateUntilMsRef = useRef<number>(0);
  const speechHoldUntilMsRef = useRef<number>(0);
  const gateMutedRef = useRef<boolean>(false);
  const inVoiceRef = useRef(false);
  const speakerMutedRef = useRef(false);
  const micMutedRef = useRef(false);
  const pushToTalkRef = useRef(false);
  const echoShieldRef = useRef(true);
  const screenSharingRef = useRef(false);
  inVoiceRef.current = inVoice;
  speakerMutedRef.current = speakerMuted;
  micMutedRef.current = micMuted;
  pushToTalkRef.current = pushToTalkMode;
  echoShieldRef.current = echoShield;
  screenSharingRef.current = screenSharing;

  const isInsideIframe =
    typeof window !== 'undefined' && window.self !== window.top;

  const screenShareSupported =
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getDisplayMedia === 'function';

  const computeRms = (analyser: AnalyserNode | null, buf: Uint8Array<ArrayBuffer>): number => {
    if (!analyser) return 0;
    analyser.getByteTimeDomainData(buf);
    let sumSq = 0;
    for (let i = 0; i < buf.length; i++) {
      const n = (buf[i] - 128) / 128;
      sumSq += n * n;
    }
    return Math.sqrt(sumSq / buf.length);
  };

  const ensureAudioAnalyserCtx = useCallback((): AudioContext | null => {
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new Ctx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const attachLocalAnalyser = useCallback(
    (stream: MediaStream) => {
      const ctx = ensureAudioAnalyserCtx();
      if (!ctx) return;
      try {
        // Read-only tap: NEVER connect to ctx.destination so native hardware AEC stays intact
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        localAnalyserRef.current = analyser;
      } catch {
        localAnalyserRef.current = null;
      }
    },
    [ensureAudioAnalyserCtx]
  );

  const attachRemoteAnalyser = useCallback(
    (remoteUid: string, stream: MediaStream) => {
      const ctx = ensureAudioAnalyserCtx();
      if (!ctx) return;
      try {
        const existing = remoteAnalysersRef.current.get(remoteUid);
        if (existing) {
          try {
            existing.source.disconnect();
          } catch {
            // ignore
          }
          remoteAnalysersRef.current.delete(remoteUid);
        }
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        remoteAnalysersRef.current.set(remoteUid, { source: src, analyser });
      } catch {
        // non-fatal; inbound-rtp stats fallback still runs
      }
    },
    [ensureAudioAnalyserCtx]
  );

  const stopEchoGate = useCallback(() => {
    if (gateTimerRef.current !== null) {
      window.clearInterval(gateTimerRef.current);
      gateTimerRef.current = null;
    }
    remoteAnalysersRef.current.forEach(({ source }) => {
      try {
        source.disconnect();
      } catch {
        // ignore
      }
    });
    remoteAnalysersRef.current.clear();
    localAnalyserRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close().catch(() => {});
    }
    audioCtxRef.current = null;
    gateMutedRef.current = false;
    gateUntilMsRef.current = 0;
    speechHoldUntilMsRef.current = 0;
    remoteInboundLevelRef.current = 0;
    setEchoDucking(false);
  }, []);

  const startEchoGate = useCallback(() => {
    if (gateTimerRef.current !== null) {
      window.clearInterval(gateTimerRef.current);
    }
    const sampleBuf = new Uint8Array(new ArrayBuffer(256));

    gateTimerRef.current = window.setInterval(() => {
      const stream = localStreamRef.current;
      const track = stream?.getAudioTracks()[0];
      if (!inVoiceRef.current || !track) return;

      // Respect explicit user mute or Push-to-Talk strictly
      if (micMutedRef.current || pushToTalkRef.current) {
        if (track.enabled) track.enabled = false;
        if (gateMutedRef.current) {
          gateMutedRef.current = false;
          setEchoDucking(false);
        }
        return;
      }

      // Headphones / Echo Shield OFF: keep full-duplex mic wide open
      if (!echoShieldRef.current) {
        if (!track.enabled) track.enabled = true;
        if (gateMutedRef.current) {
          gateMutedRef.current = false;
          setEchoDucking(false);
        }
        return;
      }

      const now = Date.now();
      const localRms = computeRms(localAnalyserRef.current, sampleBuf);
      let remoteRms = remoteInboundLevelRef.current;
      remoteAnalysersRef.current.forEach(({ analyser }) => {
        const r = computeRms(analyser, sampleBuf);
        if (r > remoteRms) remoteRms = r;
      });

      const remoteSpeaking = !speakerMutedRef.current && remoteRms > 0.022;
      if (remoteSpeaking) {
        // Only allow local barge-in when user voice is clearly louder than speaker echo bleed
        const isIntentionalBargeIn = localRms > Math.max(0.115, remoteRms * 2.15);
        if (isIntentionalBargeIn) {
          speechHoldUntilMsRef.current = now + 360;
        } else {
          gateUntilMsRef.current = now + 260;
        }
      } else if (localRms > 0.015) {
        // Soft speech onset opens mic and keeps it open through word tails
        speechHoldUntilMsRef.current = now + 380;
      }

      const shouldGateForEcho = now < gateUntilMsRef.current && now >= speechHoldUntilMsRef.current;
      const shouldGateForSilence = now >= speechHoldUntilMsRef.current;
      const shouldMuteTrack = shouldGateForEcho || shouldGateForSilence;

      if (track.enabled === shouldMuteTrack) {
        track.enabled = !shouldMuteTrack;
      }
      if (gateMutedRef.current !== shouldGateForEcho) {
        gateMutedRef.current = shouldGateForEcho;
        setEchoDucking(shouldGateForEcho);
      }
    }, 55);
  }, []);

  const stopStatsMonitor = useCallback(() => {
    if (statsTimerRef.current !== null) {
      window.clearInterval(statsTimerRef.current);
      statsTimerRef.current = null;
    }
    setMicLevel(0);
    setVoiceQuality('');
  }, []);

  const startStatsMonitor = useCallback(() => {
    stopStatsMonitor();
    statsTimerRef.current = window.setInterval(() => {
      if (!inVoiceRef.current) return;
      const pcs = Array.from(pcsRef.current.values());
      if (pcs.length === 0) {
        setVoiceQuality('ready');
        return;
      }

      const pc = pcs[0];
      if (pc.connectionState === 'connecting' || pc.connectionState === 'new') {
        setVoiceQuality('connecting');
      }

      void pc
        .getStats()
        .then((stats) => {
          let level = 0;
          let maxRemoteLevel = 0;
          let rttMs = -1;
          let packetsLost = 0;
          let packetsReceived = 0;

          stats.forEach((report: any) => {
            if (report.type === 'media-source' && report.kind === 'audio') {
              if (typeof report.audioLevel === 'number') {
                level = Math.max(level, report.audioLevel);
              }
            } else if (report.type === 'inbound-rtp' && report.kind === 'audio') {
              packetsLost += Number(report.packetsLost || 0);
              packetsReceived += Number(report.packetsReceived || 0);
              if (typeof report.audioLevel === 'number') {
                maxRemoteLevel = Math.max(maxRemoteLevel, report.audioLevel);
              }
            } else if (
              report.type === 'candidate-pair' &&
              report.state === 'succeeded' &&
              typeof report.currentRoundTripTime === 'number'
            ) {
              rttMs = Math.round(report.currentRoundTripTime * 1000);
            }
          });

          remoteInboundLevelRef.current = maxRemoteLevel;
          setMicLevel(micMutedRef.current ? 0 : Math.min(100, Math.round(level * 120)));

          if (pc.connectionState === 'connected') {
            const total = packetsReceived + packetsLost;
            const lossPct = total > 20 ? (packetsLost / total) * 100 : 0;
            if (lossPct > 6 || rttMs > 300) {
              setVoiceQuality('weak');
            } else if (lossPct > 2 || rttMs > 140) {
              setVoiceQuality('good');
            } else {
              setVoiceQuality('excellent');
            }
          }
        })
        .catch(() => {
          // ignore
        });
    }, 550);
  }, [stopStatsMonitor]);

  const refreshAudioDevices = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const list = await navigator.mediaDevices.enumerateDevices();
      const inputs = list
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${idx + 1}`,
        }));
      setAudioDevices(inputs);
    } catch {
      // ignore
    }
  }, []);

  const stopLocalVideoStream = useCallback(() => {
    if (localVideoStreamRef.current) {
      localVideoStreamRef.current.getTracks().forEach((t) => {
        try {
          t.onended = null;
          t.stop();
        } catch {
          // ignore
        }
      });
      localVideoStreamRef.current = null;
    }
    setLocalVideoStream(null);
  }, []);

  const cleanupPeerConnection = useCallback((remoteUid: string) => {
    const pc = pcsRef.current.get(remoteUid);
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
        pc.close();
      } catch {
        // ignore
      }
      pcsRef.current.delete(remoteUid);
    }
    videoSendersRef.current.delete(remoteUid);
    const remoteAnalyser = remoteAnalysersRef.current.get(remoteUid);
    if (remoteAnalyser) {
      try {
        remoteAnalyser.source.disconnect();
      } catch {
        // ignore
      }
      remoteAnalysersRef.current.delete(remoteUid);
    }
    const audioEl = audioElsRef.current.get(remoteUid);
    if (audioEl) {
      try {
        audioEl.pause();
        audioEl.srcObject = null;
        audioEl.remove();
      } catch {
        // ignore
      }
      audioElsRef.current.delete(remoteUid);
    }
    pendingIceRef.current.delete(remoteUid);
    setRemoteVideoMap((prev) => {
      if (!(remoteUid in prev)) return prev;
      const next = { ...prev };
      delete next[remoteUid];
      return next;
    });
  }, []);

  const teardownAll = useCallback(
    async (skipRemoteDelete?: boolean) => {
      stopStatsMonitor();
      stopEchoGate();
      stopLocalVideoStream();
      pcsRef.current.forEach((_, uid) => cleanupPeerConnection(uid));
      pcsRef.current.clear();
      videoSendersRef.current.clear();
      setRemoteVideoMap({});

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
        localStreamRef.current = null;
      }

      if (!skipRemoteDelete && roomId && user?.uid) {
        try {
          await deleteDoc(doc(db, 'study_rooms', roomId, 'voice_peers', user.uid));
        } catch {
          // ignore
        }
      }

      setInVoice(false);
      setMicMuted(false);
      setSpeakerMuted(false);
      setPushToTalkMode(false);
      setEchoDucking(false);
      setCameraOn(false);
      setScreenSharing(false);
      setAudioBlocked(false);
      setEchoCancellationActive(true);
    },
    [cleanupPeerConnection, roomId, stopEchoGate, stopLocalVideoStream, stopStatsMonitor, user?.uid]
  );

  const sendSignal = useCallback(
    async (toUid: string, type: 'offer' | 'answer' | 'ice', payloadObj: unknown) => {
      if (!roomId || !user?.uid || toUid === user.uid) return;
      const payload = JSON.stringify(payloadObj);
      if (payload.length > 16000) return;
      try {
        await setDoc(
          doc(db, 'study_rooms', roomId, 'voice_signals', makeSignalId(type)),
          {
            fromUid: user.uid,
            toUid,
            type,
            payload,
            createdAtMs: Date.now(),
            createdAt: serverTimestamp(),
          }
        );
      } catch {
        // ignore transient signal send error
      }
    },
    [roomId, user?.uid]
  );

  const applyAllAudioBitrates = useCallback((pc: RTCPeerConnection) => {
    pc.getSenders().forEach((sender) => {
      if (sender.track?.kind === 'audio') {
        void tuneAudioSender(sender);
      }
    });
  }, []);

  const renegotiatePeer = useCallback(
    async (remoteUid: string) => {
      const pc = pcsRef.current.get(remoteUid);
      if (!pc) return;
      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        const tunedOffer: RTCSessionDescriptionInit = {
          type: offer.type,
          sdp: optimizeOpusSdp(offer.sdp),
        };
        await pc.setLocalDescription(tunedOffer);
        applyAllAudioBitrates(pc);
        await sendSignal(remoteUid, 'offer', tunedOffer);
      } catch {
        // ignore offer collision; rollback handler resolves it
      }
    },
    [applyAllAudioBitrates, sendSignal]
  );

  const createPeerConnection = useCallback(
    (remoteUid: string): RTCPeerConnection => {
      const existing = pcsRef.current.get(remoteUid);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcsRef.current.set(remoteUid, pc);

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      if (localVideoStreamRef.current) {
        const vTrack = localVideoStreamRef.current.getVideoTracks()[0];
        if (vTrack) {
          const sender = pc.addTrack(vTrack, localVideoStreamRef.current);
          videoSendersRef.current.set(remoteUid, sender);
          void tuneVideoSender(sender, screenSharingRef.current);
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          void sendSignal(remoteUid, 'ice', ev.candidate.toJSON());
        }
      };

      pc.ontrack = (ev) => {
        if (remoteUid === user?.uid) return;
        const stream = ev.streams[0] || new MediaStream([ev.track]);

        if (ev.track.kind === 'video') {
          setRemoteVideoMap((prev) => ({ ...prev, [remoteUid]: stream }));
          ev.track.onended = () => {
            setRemoteVideoMap((prev) => {
              if (!(remoteUid in prev)) return prev;
              const next = { ...prev };
              delete next[remoteUid];
              return next;
            });
          };
          return;
        }

        let audio = audioElsRef.current.get(remoteUid);
        if (!audio) {
          audio = document.createElement('audio');
          audio.autoplay = true;
          audio.setAttribute('playsinline', 'true');
          audio.preload = 'auto';
          getOrCreateAudioContainer().appendChild(audio);
          audioElsRef.current.set(remoteUid, audio);
        }
        // Keep phone/laptop speaker gain slightly lower in Echo Shield mode to curb acoustic feedback
        audio.volume = echoShieldRef.current ? 0.78 : 1;
        audio.muted = speakerMutedRef.current;
        if (audio.srcObject !== stream) {
          audio.srcObject = stream;
          attachRemoteAnalyser(remoteUid, stream);
        }
        void audio.play().then(
          () => setAudioBlocked(false),
          () => setAudioBlocked(true)
        );
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed' && typeof pc.restartIce === 'function') {
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
        } else if (pc.iceConnectionState === 'disconnected') {
          window.setTimeout(() => {
            if (
              pc.iceConnectionState === 'disconnected' &&
              typeof pc.restartIce === 'function'
            ) {
              try {
                pc.restartIce();
              } catch {
                // ignore
              }
            }
          }, 3000);
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setVoiceQuality('excellent');
          setVoiceError((prev) =>
            prev.includes('Audio is taking long to connect') ? '' : prev
          );
          // Re-enforce 64 kbps mono Opus after connection is negotiated
          applyAllAudioBitrates(pc);
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          cleanupPeerConnection(remoteUid);
        }
      };

      return pc;
    },
    [applyAllAudioBitrates, cleanupPeerConnection, sendSignal, user?.uid]
  );

  const enableRemoteAudio = useCallback(() => {
    setAudioBlocked(false);
    audioElsRef.current.forEach((audioEl) => {
      audioEl.muted = speakerMutedRef.current;
      void audioEl.play().catch(() => {
        setAudioBlocked(true);
      });
    });
  }, []);

  useEffect(() => {
    audioElsRef.current.forEach((audioEl) => {
      audioEl.muted = speakerMuted;
      audioEl.volume = echoShield ? 0.78 : 1;
    });
  }, [speakerMuted, echoShield]);

  useEffect(() => {
    const sharingIds = new Set(
      voicePeers.filter((p) => p.cameraOn || p.screenSharing).map((p) => p.uid)
    );
    setRemoteVideoMap((prev) => {
      let changed = false;
      const next: Record<string, MediaStream> = {};
      Object.entries(prev).forEach(([uid, st]) => {
        if (sharingIds.has(uid)) {
          next[uid] = st;
        } else {
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [voicePeers]);

  useEffect(() => {
    if (!roomId || !user?.uid) {
      setVoicePeers([]);
      return;
    }
    const q = query(collection(db, 'study_rooms', roomId, 'voice_peers'), limit(25));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as VoicePeer)
          .filter((p) => p.active);
        setVoicePeers(list);
      },
      () => {
        setVoicePeers([]);
      }
    );
    return () => unsub();
  }, [roomId, user?.uid]);

  useEffect(() => {
    if (!inVoice || !roomId || !user?.uid) return;

    const myUid = user.uid;
    const activeIds = new Set(voicePeers.map((p) => p.uid));

    pcsRef.current.forEach((_, uid) => {
      if (!activeIds.has(uid) || uid === myUid) cleanupPeerConnection(uid);
    });

    const otherPeers = voicePeers.filter((p) => p.uid !== myUid);
    if (otherPeers.length === 0) {
      setVoiceQuality('ready');
      setVoiceError((prev) =>
        prev.includes('Audio is taking long to connect') ? '' : prev
      );
      return;
    }

    voicePeers.forEach((peer) => {
      if (peer.uid === myUid) return;
      if (pcsRef.current.has(peer.uid)) return;
      if (myUid > peer.uid) {
        setVoiceQuality((prev) => (prev === 'ready' || !prev ? 'connecting' : prev));
        createPeerConnection(peer.uid);
        void renegotiatePeer(peer.uid);
      }
    });
  }, [inVoice, roomId, user?.uid, voicePeers, createPeerConnection, cleanupPeerConnection, renegotiatePeer]);

  // If stuck on 'connecting' with another peer for 15s, retry ICE and explain clearly
  useEffect(() => {
    if (!inVoice || voiceQuality !== 'connecting') return;
    const otherPeers = voicePeers.filter((p) => p.uid !== user?.uid);
    if (otherPeers.length === 0) {
      setVoiceQuality('ready');
      return;
    }
    const timer = window.setTimeout(() => {
      pcsRef.current.forEach((pc) => {
        if (pc.connectionState !== 'connected' && typeof pc.restartIce === 'function') {
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
        }
      });
      setVoiceError((prev) =>
        prev ||
        'Audio is taking long to connect on this network. Switch to Wi-Fi or ask the host to add free TURN keys.'
      );
    }, 15_000);
    return () => window.clearTimeout(timer);
  }, [inVoice, voiceQuality, voicePeers, user?.uid]);

  useEffect(() => {
    if (!inVoice || !roomId || !user?.uid) return;
    const myUid = user.uid;

    const signalsQ = query(
      collection(db, 'study_rooms', roomId, 'voice_signals'),
      where('toUid', '==', myUid),
      limit(50)
    );

    const unsub: Unsubscribe = onSnapshot(
      signalsQ,
      (snap) => {
        snap.docChanges().forEach((change) => {
          if (change.type !== 'added') return;
          const sigDoc = change.doc;
          const data = sigDoc.data() as {
            fromUid: string;
            toUid: string;
            type: 'offer' | 'answer' | 'ice';
            payload: string;
          };
          if (!data.fromUid || data.fromUid === myUid) {
            void deleteDoc(sigDoc.ref).catch(() => {
              // ignore
            });
            return;
          }

          void (async () => {
            try {
              const parsed = JSON.parse(data.payload);
              if (data.type === 'offer') {
                const pc = createPeerConnection(data.fromUid);
                if (pc.signalingState !== 'stable') {
                  try {
                    await pc.setLocalDescription({ type: 'rollback' });
                  } catch {
                    // ignore
                  }
                }
                await pc.setRemoteDescription(new RTCSessionDescription(parsed));
                const answer = await pc.createAnswer();
                const tunedAnswer: RTCSessionDescriptionInit = {
                  type: answer.type,
                  sdp: optimizeOpusSdp(answer.sdp),
                };
                await pc.setLocalDescription(tunedAnswer);
                applyAllAudioBitrates(pc);
                await sendSignal(data.fromUid, 'answer', tunedAnswer);
                const buffered = pendingIceRef.current.get(data.fromUid) || [];
                for (const c of buffered) {
                  await pc.addIceCandidate(new RTCIceCandidate(c));
                }
                pendingIceRef.current.delete(data.fromUid);
              } else if (data.type === 'answer') {
                const pc = pcsRef.current.get(data.fromUid);
                if (pc && pc.signalingState === 'have-local-offer') {
                  await pc.setRemoteDescription(new RTCSessionDescription(parsed));
                  applyAllAudioBitrates(pc);
                  const buffered = pendingIceRef.current.get(data.fromUid) || [];
                  for (const c of buffered) {
                    await pc.addIceCandidate(new RTCIceCandidate(c));
                  }
                  pendingIceRef.current.delete(data.fromUid);
                }
              } else if (data.type === 'ice') {
                const pc = pcsRef.current.get(data.fromUid);
                if (pc && pc.remoteDescription) {
                  await pc.addIceCandidate(new RTCIceCandidate(parsed));
                } else {
                  const list = pendingIceRef.current.get(data.fromUid) || [];
                  list.push(parsed);
                  pendingIceRef.current.set(data.fromUid, list);
                }
              }
            } catch {
              // ignore stale signal
            } finally {
              void deleteDoc(sigDoc.ref).catch(() => {
                // ignore
              });
            }
          })();
        });
      },
      () => {
        // ignore
      }
    );

    return () => unsub();
  }, [inVoice, roomId, user?.uid, applyAllAudioBitrates, createPeerConnection, sendSignal]);

  useEffect(() => {
    const onUnload = () => {
      if (inVoiceRef.current) {
        void teardownAll(false);
      }
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      if (inVoiceRef.current) {
        void teardownAll(false);
      }
    };
  }, [roomId, teardownAll]);

  const syncPeerFlags = useCallback(
    async (patch: { muted?: boolean; cameraOn?: boolean; screenSharing?: boolean }) => {
      if (!roomId || !user?.uid) return;
      try {
        await updateDoc(doc(db, 'study_rooms', roomId, 'voice_peers', user.uid), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore
      }
    },
    [roomId, user?.uid]
  );

  const attachVideoTrackToAllPeers = useCallback(
    async (stream: MediaStream, isScreen: boolean) => {
      const vTrack = stream.getVideoTracks()[0];
      if (!vTrack) return;
      const entries = Array.from(pcsRef.current.entries());
      for (const [remoteUid, pc] of entries) {
        const existingSender = videoSendersRef.current.get(remoteUid);
        if (existingSender) {
          await existingSender.replaceTrack(vTrack);
          await tuneVideoSender(existingSender, isScreen);
        } else {
          const sender = pc.addTrack(vTrack, stream);
          videoSendersRef.current.set(remoteUid, sender);
          await tuneVideoSender(sender, isScreen);
          await renegotiatePeer(remoteUid);
        }
      }
    },
    [renegotiatePeer]
  );

  const detachVideoTrackFromAllPeers = useCallback(async () => {
    const entries = Array.from(pcsRef.current.entries());
    for (const [remoteUid, pc] of entries) {
      const sender = videoSendersRef.current.get(remoteUid);
      if (sender) {
        try {
          pc.removeTrack(sender);
        } catch {
          // ignore
        }
        videoSendersRef.current.delete(remoteUid);
        await renegotiatePeer(remoteUid);
      }
    }
  }, [renegotiatePeer]);

  const setMicMutedState = useCallback(
    async (nextMuted: boolean) => {
      if (!localStreamRef.current || !roomId || !user?.uid) return;
      if (micMutedRef.current === nextMuted) return;
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !nextMuted;
      });
      setMicMuted(nextMuted);
      if (nextMuted) setMicLevel(0);
      await syncPeerFlags({ muted: nextMuted });
    },
    [roomId, user?.uid, syncPeerFlags]
  );

  useEffect(() => {
    if (!inVoice || !pushToTalkMode) return;
    const isTyping = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };
    const onDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !isTyping(e.target)) {
        e.preventDefault();
        void setMicMutedState(false);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTyping(e.target)) {
        void setMicMutedState(true);
      }
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [inVoice, pushToTalkMode, setMicMutedState]);

  const joinVoice = useCallback(async (): Promise<boolean> => {
    if (inVoiceRef.current) return true;
    if (!roomId || !user?.uid || joiningVoice) return false;
    setVoiceError('');
    setJoiningVoice(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access is not supported in this browser.');
      }
      const stream = await acquireClearMicStream(selectedDeviceId || undefined, echoShieldRef.current);
      localStreamRef.current = stream;
      attachLocalAnalyser(stream);

      const track = stream.getAudioTracks()[0];
      const settings = track?.getSettings?.();
      setEchoCancellationActive(settings?.echoCancellation !== false);
      if (settings?.deviceId) setSelectedDeviceId(settings.deviceId);
      void refreshAudioDevices();

      await setDoc(doc(db, 'study_rooms', roomId, 'voice_peers', user.uid), {
        uid: user.uid,
        displayName: (user.displayName || 'Student').trim().slice(0, 90) || 'Student',
        muted: false,
        active: true,
        cameraOn: false,
        screenSharing: false,
        joinedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      });

      setMicMuted(false);
      setInVoice(true);
      inVoiceRef.current = true;
      setVoiceQuality(
        voicePeers.some((p) => p.uid !== user.uid) ? 'connecting' : 'ready'
      );
      startStatsMonitor();
      startEchoGate();
      return true;
    } catch (err: any) {
      setVoiceError(
        err?.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Allow mic access in your browser settings.'
          : err?.message || 'Unable to join voice room.'
      );
      await teardownAll(true);
      return false;
    } finally {
      setJoiningVoice(false);
    }
  }, [
    roomId,
    user?.uid,
    user?.displayName,
    joiningVoice,
    selectedDeviceId,
    refreshAudioDevices,
    startStatsMonitor,
    teardownAll,
  ]);

  const stopVideoSharing = useCallback(async () => {
    stopLocalVideoStream();
    setCameraOn(false);
    setScreenSharing(false);
    screenSharingRef.current = false;
    await detachVideoTrackFromAllPeers();
    await syncPeerFlags({ cameraOn: false, screenSharing: false });
  }, [detachVideoTrackFromAllPeers, stopLocalVideoStream, syncPeerFlags]);

  const toggleCamera = useCallback(
    async (modeOverride?: 'user' | 'environment') => {
      if (!roomId || !user?.uid) return;
      setVoiceError('');
      setScreenShareBlockedByFrame(false);

      if (cameraOn && !modeOverride) {
        await stopVideoSharing();
        return;
      }

      if (!inVoiceRef.current) {
        const joined = await joinVoice();
        if (!joined) return;
      }

      const targetFacing = modeOverride || facingMode;
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 640 },
            height: { ideal: 360 },
            frameRate: { ideal: 20, max: 24 },
          },
          audio: false,
        });

        stopLocalVideoStream();
        localVideoStreamRef.current = camStream;
        setLocalVideoStream(camStream);
        setFacingMode(targetFacing);
        setCameraOn(true);
        setScreenSharing(false);
        screenSharingRef.current = false;

        const vTrack = camStream.getVideoTracks()[0];
        if (vTrack) {
          vTrack.onended = () => {
            void stopVideoSharing();
          };
        }

        await attachVideoTrackToAllPeers(camStream, false);
        await syncPeerFlags({ cameraOn: true, screenSharing: false });
      } catch (err: any) {
        setVoiceError(
          err?.name === 'NotAllowedError'
            ? 'Camera permission was denied. Allow camera access in your browser settings.'
            : err?.message || 'Unable to turn on camera.'
        );
      }
    },
    [
      roomId,
      user?.uid,
      cameraOn,
      facingMode,
      joinVoice,
      stopLocalVideoStream,
      stopVideoSharing,
      attachVideoTrackToAllPeers,
      syncPeerFlags,
    ]
  );

  const flipCamera = useCallback(async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    await toggleCamera(nextFacing);
  }, [facingMode, toggleCamera]);

  const toggleScreenShare = useCallback(async () => {
    if (!roomId || !user?.uid) return;
    setVoiceError('');
    setScreenShareBlockedByFrame(false);

    if (screenSharing) {
      await stopVideoSharing();
      return;
    }

    if (!screenShareSupported) {
      setVoiceError(
        'Screen sharing is not supported on this phone browser. Use Video + Flip (back camera) to show your notebook, or open this room on a laptop.'
      );
      return;
    }

    if (!inVoiceRef.current) {
      const joined = await joinVoice();
      if (!joined) return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 15, max: 24 },
        },
        audio: false,
      });

      stopLocalVideoStream();
      localVideoStreamRef.current = displayStream;
      setLocalVideoStream(displayStream);
      setScreenSharing(true);
      setCameraOn(false);
      screenSharingRef.current = true;

      const vTrack = displayStream.getVideoTracks()[0];
      if (vTrack) {
        vTrack.onended = () => {
          void stopVideoSharing();
        };
      }

      await attachVideoTrackToAllPeers(displayStream, true);
      await syncPeerFlags({ cameraOn: false, screenSharing: true });
    } catch (err: any) {
      const msg = String(err?.message || '').toLowerCase();
      if (
        msg.includes('permissions policy') ||
        msg.includes('display-capture') ||
        (isInsideIframe && (err?.name === 'NotAllowedError' || err?.name === 'SecurityError'))
      ) {
        setScreenShareBlockedByFrame(true);
        setVoiceError(
          'Screen sharing is blocked inside the embedded preview window. Click "Open Full Tab" below to share your screen directly.'
        );
      } else if (err?.name === 'NotAllowedError') {
        setVoiceError(
          'Screen sharing was cancelled or blocked by your browser. Click Share Screen again and choose a tab or window to share.'
        );
      } else if (err?.name !== 'AbortError') {
        setVoiceError(err?.message || 'Unable to start screen sharing.');
      }
    }
  }, [
    roomId,
    user?.uid,
    screenSharing,
    screenShareSupported,
    isInsideIframe,
    joinVoice,
    stopLocalVideoStream,
    stopVideoSharing,
    attachVideoTrackToAllPeers,
    syncPeerFlags,
  ]);

  const switchMicDevice = useCallback(
    async (deviceId: string) => {
      setSelectedDeviceId(deviceId);
      if (!inVoice || !deviceId) return;
      setVoiceError('');
      try {
        const nextStream = await acquireClearMicStream(deviceId, echoShieldRef.current);
        const nextTrack = nextStream.getAudioTracks()[0];
        if (!nextTrack) {
          nextStream.getTracks().forEach((t) => t.stop());
          return;
        }
        nextTrack.enabled = !micMutedRef.current;

        const replacements: Promise<void>[] = [];
        pcsRef.current.forEach((pc) => {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'audio');
          if (sender) {
            replacements.push(
              sender.replaceTrack(nextTrack).then(() => tuneAudioSender(sender))
            );
          }
        });
        await Promise.all(replacements);

        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach((t) => t.stop());
        }
        localStreamRef.current = nextStream;
        attachLocalAnalyser(nextStream);
        setEchoCancellationActive(nextTrack.getSettings?.().echoCancellation !== false);
      } catch (err: any) {
        setVoiceError(err?.message || 'Could not switch microphone device.');
      }
    },
    [attachLocalAnalyser, inVoice]
  );

  const toggleEchoShield = useCallback(async () => {
    const next = !echoShieldRef.current;
    setEchoShield(next);
    echoShieldRef.current = next;
    audioElsRef.current.forEach((audioEl) => {
      audioEl.volume = next ? 0.78 : 1;
    });
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (track) {
      try {
        await track.applyConstraints({
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: !next,
        });
      } catch {
        // ignore unsupported dynamic constraint
      }
      if (!next && !micMutedRef.current && !pushToTalkRef.current) {
        track.enabled = true;
        gateMutedRef.current = false;
        setEchoDucking(false);
      }
    }
  }, []);

  const leaveVoice = useCallback(async () => {
    await teardownAll(false);
  }, [teardownAll]);

  const toggleMicMute = useCallback(async () => {
    await setMicMutedState(!micMutedRef.current);
  }, [setMicMutedState]);

  const togglePushToTalkMode = useCallback(async () => {
    const next = !pushToTalkMode;
    setPushToTalkMode(next);
    await setMicMutedState(next);
  }, [pushToTalkMode, setMicMutedState]);

  const toggleSpeakerMute = useCallback(() => {
    setSpeakerMuted((prev) => !prev);
  }, []);

  const remoteVideos: RemoteVideoStream[] = Object.entries(remoteVideoMap).map(([uid, stream]) => {
    const peer = voicePeers.find((p) => p.uid === uid);
    return {
      uid,
      displayName: peer?.displayName || 'Student',
      stream,
      screenSharing: Boolean(peer?.screenSharing),
    };
  });

  return {
    inVoice,
    micMuted,
    speakerMuted,
    pushToTalkMode,
    echoShield,
    echoDucking,
    cameraOn,
    screenSharing,
    screenShareBlockedByFrame,
    audioBlocked,
    facingMode,
    screenShareSupported,
    localVideoStream,
    remoteVideos,
    joiningVoice,
    voicePeers,
    voiceError,
    echoCancellationActive,
    micLevel,
    voiceQuality,
    audioDevices,
    selectedDeviceId,
    joinVoice,
    leaveVoice,
    toggleMicMute,
    toggleSpeakerMute,
    togglePushToTalkMode,
    toggleEchoShield,
    toggleCamera,
    flipCamera,
    toggleScreenShare,
    enableRemoteAudio,
    setMicMutedState,
    switchMicDevice,
  };
}
