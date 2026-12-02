/**
 * Hear the other person by capturing the Meet or Teams tab (or system audio),
 * then transcribing that stream in the browser. The page microphone cannot
 * hear audio that is only playing from the meeting.
 */

const MODEL_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/+esm";
const CHUNK_SECONDS = 3;
const MIN_RMS = 0.0035;

const EXACT_JUNK = new Set([
  "you",
  "bye",
  "thanks",
  "thank you",
  "ok",
  "okay",
  "music",
  "applause",
]);
const JUNK_PHRASES = [
  "thanks for watching",
  "thank you for watching",
  "thanks for listening",
  "subtitles by",
  "amara.org",
];

type Transcriber = (
  audio: Float32Array,
  options?: { language?: string; task?: string },
) => Promise<{ text?: string }>;

type TransformersModule = {
  pipeline: (
    task: string,
    model: string,
  ) => Promise<Transcriber>;
  env: {
    allowLocalModels: boolean;
    backends?: { onnx?: { wasm?: { numThreads?: number } } };
  };
};

let transcriberPromise: Promise<Transcriber> | null = null;

function loadTransformers(url: string): Promise<TransformersModule> {
  const importer = new Function("url", "return import(url)") as (
    specifier: string,
  ) => Promise<TransformersModule>;
  return importer(url);
}

function getTranscriber(): Promise<Transcriber> {
  if (!transcriberPromise) {
    transcriberPromise = (async () => {
      const { pipeline, env } = await loadTransformers(MODEL_URL);
      env.allowLocalModels = false;
      if (env.backends?.onnx?.wasm && typeof crossOriginIsolated === "boolean" && !crossOriginIsolated) {
        env.backends.onnx.wasm.numThreads = 1;
      }
      return pipeline("automatic-speech-recognition", "Xenova/whisper-tiny.en");
    })().catch((error: unknown) => {
      transcriberPromise = null;
      throw error;
    });
  }
  return transcriberPromise;
}

function rms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(1, samples.length));
}

function concat(chunks: Float32Array[]): Float32Array {
  const length = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const out = new Float32Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function to16k(input: Float32Array, fromRate: number): Float32Array {
  if (fromRate === 16000) return input;
  const ratio = fromRate / 16000;
  const length = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = start; j < end; j += 1) sum += input[j];
    out[i] = sum / (end - start);
  }
  return out;
}

export function usableTranscript(text: string): string | null {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length < 2) return null;
  const folded = clean.toLowerCase().replace(/[.!,]+$/g, "").trim();
  if (EXACT_JUNK.has(folded) || JUNK_PHRASES.some((phrase) => folded.includes(phrase))) {
    return null;
  }
  return clean.slice(0, 1200);
}

export type MeetingListener = {
  stop: () => void;
};

const WORKLET_SOURCE = `
class MeetingCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.chunks = [];
    this.count = 0;
    this.levelSum = 0;
    this.levelCount = 0;
    this.chunkTarget = Math.floor(sampleRate * ${CHUNK_SECONDS});
    this.levelTarget = Math.floor(sampleRate * 0.4);
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel || channel.length === 0) return true;
    const copy = new Float32Array(channel.length);
    const channels = inputs[0];
    for (let i = 0; i < channel.length; i += 1) {
      let mixed = 0;
      for (let c = 0; c < channels.length; c += 1) mixed += channels[c][i];
      copy[i] = mixed / channels.length;
    }
    this.chunks.push(copy);
    this.count += copy.length;
    let sum = 0;
    for (let i = 0; i < copy.length; i += 1) sum += copy[i] * copy[i];
    this.levelSum += sum;
    this.levelCount += copy.length;
    if (this.levelCount >= this.levelTarget) {
      this.port.postMessage({ type: "level", level: Math.sqrt(this.levelSum / this.levelCount) });
      this.levelSum = 0;
      this.levelCount = 0;
    }
    if (this.count >= this.chunkTarget) {
      const audio = new Float32Array(this.count);
      let offset = 0;
      for (const chunk of this.chunks) {
        audio.set(chunk, offset);
        offset += chunk.length;
      }
      this.chunks = [];
      this.count = 0;
      this.port.postMessage({ type: "audio", audio }, [audio.buffer]);
    }
    return true;
  }
}
registerProcessor("meeting-capture", MeetingCapture);
`;

async function holdTabAwake(audioContext: AudioContext) {
  const dest = audioContext.createMediaStreamDestination();
  const osc = audioContext.createOscillator();
  const gain = audioContext.createGain();
  gain.gain.value = 0.02;
  osc.frequency.value = 20;
  osc.connect(gain);
  gain.connect(dest);
  gain.connect(audioContext.destination);
  osc.start();

  const local = new RTCPeerConnection();
  const remote = new RTCPeerConnection();
  dest.stream.getTracks().forEach((track) => local.addTrack(track, dest.stream));
  local.onicecandidate = (event) => {
    if (event.candidate) void remote.addIceCandidate(event.candidate);
  };
  remote.onicecandidate = (event) => {
    if (event.candidate) void local.addIceCandidate(event.candidate);
  };
  const offer = await local.createOffer();
  await local.setLocalDescription(offer);
  await remote.setRemoteDescription(offer);
  const answer = await remote.createAnswer();
  await remote.setLocalDescription(answer);
  await local.setRemoteDescription(answer);
  return { local, remote, osc };
}

export async function startMeetingListener(
  handlers: {
    onText: (text: string) => void;
    onError: (message: string) => void;
    onModelReady?: () => void;
    onLevel?: (level: number) => void;
  },
  capture: { stream: MediaStream; audioContext: AudioContext },
): Promise<MeetingListener> {
  const { stream, audioContext } = capture;
  const audioTracks = stream.getAudioTracks();
  if (!audioTracks.length) {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error(
      "No meeting audio was shared. Choose the Meet or Teams tab and turn on Share tab audio.",
    );
  }
  audioTracks[0].enabled = true;
  await audioContext.resume();

  // Play the original shared stream. A muted copy makes Chrome deliver silence.
  const playback = document.createElement("video");
  playback.srcObject = stream;
  playback.muted = false;
  playback.volume = 0;
  playback.setAttribute("playsinline", "true");
  playback.style.display = "none";
  document.body.appendChild(playback);
  await playback.play().catch(() => undefined);

  let stopped = false;
  const awake = await holdTabAwake(audioContext).catch(() => null);
  const source = audioContext.createMediaStreamSource(stream);
  const analyser = audioContext.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);
  const levelSamples = new Float32Array(analyser.fftSize);
  const levelTimer = window.setInterval(() => {
    if (stopped) return;
    analyser.getFloatTimeDomainData(levelSamples);
    handlers.onLevel?.(rms(levelSamples));
  }, 400);

  const sampleRate = audioContext.sampleRate;
  let lastText = "";
  let processor: ScriptProcessorNode | null = null;
  let worklet: AudioWorkletNode | null = null;
  const pending: Float32Array[] = [];
  let pendingSamples = 0;
  const queue: Float32Array[] = [];
  let busy = false;

  async function transcribe(audio: Float32Array) {
    const speech = to16k(audio, sampleRate);
    handlers.onLevel?.(rms(speech));
    if (rms(speech) < MIN_RMS) return;
    const transcriber = await getTranscriber();
    const result = await transcriber(speech);
    const raw = typeof result === "string" ? result : result?.text || "";
    const text = usableTranscript(raw);
    if (!text || text.toLowerCase() === lastText) return;
    lastText = text.toLowerCase();
    handlers.onText(text);
  }

  async function pump() {
    if (busy || stopped) return;
    const next = queue.shift();
    if (!next) return;
    busy = true;
    try {
      await transcribe(next);
    } catch (error) {
      handlers.onError(
        error instanceof Error ? error.message : "Could not transcribe the meeting audio.",
      );
    } finally {
      busy = false;
      if (!stopped) void pump();
    }
  }

  function enqueue(audio: Float32Array) {
    queue.push(audio);
    if (queue.length > 4) queue.shift();
    void pump();
  }

  const mute = audioContext.createGain();
  mute.gain.value = 0;
  mute.connect(audioContext.destination);

  if (audioContext.audioWorklet) {
    const moduleUrl = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: "text/javascript" }));
    try {
      await audioContext.audioWorklet.addModule(moduleUrl);
      worklet = new AudioWorkletNode(audioContext, "meeting-capture");
      worklet.port.onmessage = (event: MessageEvent<{ type: string; level?: number; audio?: Float32Array }>) => {
        if (stopped) return;
        const data = event.data;
        if (data.type === "level" && typeof data.level === "number") handlers.onLevel?.(data.level);
        if (data.type === "audio" && data.audio) enqueue(data.audio);
      };
      source.connect(worklet);
      worklet.connect(mute);
    } catch {
      worklet = null;
    } finally {
      URL.revokeObjectURL(moduleUrl);
    }
  }

  if (!worklet) {
    processor = audioContext.createScriptProcessor(4096, 1, 1);
    const chunkSamples = Math.floor(sampleRate * CHUNK_SECONDS);
    processor.onaudioprocess = (event) => {
      if (stopped) return;
      const channel = event.inputBuffer.getChannelData(0);
      const copy = new Float32Array(channel.length);
      copy.set(channel);
      pending.push(copy);
      pendingSamples += copy.length;
      if (pendingSamples >= chunkSamples) {
        const audio = concat(pending.splice(0, pending.length));
        pendingSamples = 0;
        handlers.onLevel?.(rms(audio));
        enqueue(audio);
      }
    };
    source.connect(processor);
    processor.connect(mute);
  }

  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.clearInterval(levelTimer);
    if (processor) processor.onaudioprocess = null;
    worklet?.port.close();
    worklet?.disconnect();
    processor?.disconnect();
    source.disconnect();
    mute.disconnect();
    awake?.osc.stop();
    awake?.local.close();
    awake?.remote.close();
    void audioContext.close();
    stream.getTracks().forEach((track) => track.stop());
    playback.remove();
  };

  audioTracks[0].addEventListener("ended", stop);
  void getTranscriber()
    .then(() => handlers.onModelReady?.())
    .catch((error: unknown) => {
      handlers.onError(
        error instanceof Error ? error.message : "Could not load the speech model.",
      );
    });
  return { stop };
}
