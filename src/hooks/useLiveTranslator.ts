import { useCallback, useEffect, useRef, useState } from 'react';

export type TranslatorStatus = 'idle' | 'connecting' | 'active' | 'error';

export interface TranscriptEntry {
  id: string;
  role: 'input' | 'output';
  text: string;
}

function pcmFloat32ToBase64(float32: Float32Array): string {
  const len = float32.length;
  const buffer = new ArrayBuffer(len * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < len; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToFloat32Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLen = binary.length;
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(byteLen / 2);
  const view = new DataView(bytes.buffer);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    float32[i] = int16 / 32768;
  }
  return float32;
}

export function useLiveTranslator() {
  const [status, setStatus] = useState<TranslatorStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [targetLang, setTargetLang] = useState<string>('en');
  const [voice, setVoice] = useState<string>('auto');
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const statusRef = useRef<TranslatorStatus>('idle');

  const updateStatus = useCallback((next: TranslatorStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const clearQueuedAudio = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const stop = useCallback(() => {
    clearQueuedAudio();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceNodeRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    if (statusRef.current !== 'error') {
      updateStatus('idle');
    }
  }, [clearQueuedAudio, updateStatus]);

  const appendTranscript = useCallback((role: 'input' | 'output', text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role) {
        return [...prev.slice(0, -1), { ...last, text: `${last.text} ${trimmed}` }];
      }
      return [...prev.slice(-19), { id: `${Date.now()}-${Math.random()}`, role, text: trimmed }];
    });
  }, []);

  const playPcmChunk = useCallback((base64Audio: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const floatData = base64ToFloat32Pcm(base64Audio);
    if (floatData.length === 0) return;

    const buffer = ctx.createBuffer(1, floatData.length, 24000);
    buffer.getChannelData(0).set(floatData);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now, nextStartTimeRef.current);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(src);
    src.onended = () => {
      activeSourcesRef.current.delete(src);
    };
    src.start(startAt);
  }, []);

  const start = useCallback(async () => {
    if (statusRef.current === 'connecting' || statusRef.current === 'active') return;
    setError(null);
    updateStatus('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({ targetLang });
      if (voice !== 'auto') {
        params.set('voice', voice);
      }
      const ws = new WebSocket(`${wsProtocol}//${window.location.host}/live-translate?${params.toString()}`);
      wsRef.current = ws;

      ws.onopen = () => {
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        sourceNodeRef.current = source;
        processorRef.current = processor;

        processor.onaudioprocess = (event) => {
          const socket = wsRef.current;
          if (!socket || socket.readyState !== WebSocket.OPEN) return;
          const samples = event.inputBuffer.getChannelData(0);
          const base64 = pcmFloat32ToBase64(samples);
          socket.send(JSON.stringify({ audio: base64 }));
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            ready?: boolean;
            audio?: string;
            inputTranscript?: string;
            outputTranscript?: string;
            interrupted?: boolean;
            error?: string;
            closed?: boolean;
          };

          if (msg.ready) {
            updateStatus('active');
          }
          if (msg.error) {
            setError(msg.error);
            updateStatus('error');
            stop();
            return;
          }
          if (msg.interrupted) {
            clearQueuedAudio();
          }
          if (msg.inputTranscript) {
            appendTranscript('input', msg.inputTranscript);
          }
          if (msg.outputTranscript) {
            appendTranscript('output', msg.outputTranscript);
          }
          if (msg.audio) {
            playPcmChunk(msg.audio);
          }
          if (msg.closed) {
            stop();
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        setError('تعذر الاتصال بخدمة الترجمة الصوتية.');
        updateStatus('error');
        stop();
      };

      ws.onclose = () => {
        if (statusRef.current === 'active' || statusRef.current === 'connecting') {
          updateStatus('idle');
        }
      };
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'تعذر الوصول إلى الميكروفون. يرجى السماح بالوصول للميكروفون.'
      );
      updateStatus('error');
      stop();
    }
  }, [appendTranscript, clearQueuedAudio, playPcmChunk, stop, targetLang, updateStatus, voice]);

  const clearTranscripts = useCallback(() => {
    setTranscripts([]);
  }, []);

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  return {
    status,
    error,
    targetLang,
    setTargetLang,
    voice,
    setVoice,
    transcripts,
    start,
    stop,
    clearTranscripts,
  };
}
