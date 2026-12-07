let audioContext: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let scribbleAssetPromise: Promise<boolean> | null = null;
let crossOutAssetPromise: Promise<boolean> | null = null;

const scribbleStrokes = [0, 0.061, 0.139, 0.204, 0.291, 0.354, 0.438, 0.512, 0.59];

function getAudioContext() {
  if (typeof window === "undefined" || !window.AudioContext) {
    return null;
  }

  audioContext ??= new window.AudioContext();
  return audioContext;
}

function getNoiseBuffer(context: AudioContext) {
  if (!noiseBuffer) {
    const duration = 1;
    noiseBuffer = context.createBuffer(
      1,
      Math.ceil(context.sampleRate * duration),
      context.sampleRate,
    );
    const samples = noiseBuffer.getChannelData(0);

    for (let index = 0; index < samples.length; index += 1) {
      samples[index] = Math.random() * 2 - 1;
    }
  }

  return noiseBuffer;
}

function assetExists(path: string) {
  return fetch(path, { method: "HEAD" })
    .then((response) => response.ok)
    .catch(() => false);
}

function playAssetOrFallback(
  path: string,
  assetPromise: Promise<boolean>,
  fallback: () => void,
) {
  unlockAudio();

  void assetPromise.then((exists) => {
    if (!exists) {
      fallback();
      return;
    }

    const audio = new Audio(path);
    audio.playbackRate = 0.95 + Math.random() * 0.1;
    void audio.play().catch(fallback);
  });
}

function createFilteredNoise(
  context: AudioContext,
  startTime: number,
  duration: number,
  startFrequency: number,
  endFrequency: number,
  peakGain: number,
  quality: number,
  frequencyRampDuration = duration,
): BiquadFilterNode {
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();

  source.buffer = getNoiseBuffer(context);
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(startFrequency, startTime);
  filter.frequency.linearRampToValueAtTime(
    endFrequency,
    startTime + frequencyRampDuration,
  );
  filter.Q.setValueAtTime(quality, startTime);
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(context.destination);
  source.start(startTime, Math.random() * (1 - duration), duration);
  return filter;
}

function createSqueak(
  context: AudioContext,
  startTime: number,
  duration: number,
  startFrequency: number,
  endFrequency: number,
  peakGain: number,
) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();

  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(startFrequency, startTime);
  oscillator.frequency.linearRampToValueAtTime(
    endFrequency,
    startTime + duration,
  );
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(startTime);
  oscillator.stop(startTime + duration);
}

function createFeltStroke(
  context: AudioContext,
  startTime: number,
  duration: number,
  startFrequency: number,
  endFrequency: number,
  peakGain: number,
  squeakStartFrequency: number,
  squeakEndFrequency: number,
  squeakGain: number,
) {
  createFilteredNoise(
    context,
    startTime,
    duration,
    startFrequency,
    endFrequency,
    peakGain,
    9,
  );
  createSqueak(
    context,
    startTime,
    duration,
    squeakStartFrequency,
    squeakEndFrequency,
    squeakGain,
  );
}

function synthesizeScribble() {
  const context = getAudioContext();
  if (!context) {
    return;
  }

  const startTime = context.currentTime + 0.015;

  for (const offset of scribbleStrokes) {
    const duration = 0.047 + Math.random() * 0.012;
    const startFrequency = 2200 + Math.random() * 1000;
    const endFrequency = 2200 + Math.random() * 1000;
    const squeakFrequency = 4900 + Math.random() * 1300;

    createFeltStroke(
      context,
      startTime + offset,
      duration,
      startFrequency,
      endFrequency,
      0.16,
      squeakFrequency,
      squeakFrequency + (Math.random() * 500 - 250),
      0.009,
    );
  }
}

function synthesizeCrossOut() {
  const context = getAudioContext();
  if (!context) {
    return;
  }

  const startTime = context.currentTime + 0.015;
  const returnStart = startTime + 0.17;

  createFeltStroke(
    context,
    startTime,
    0.13,
    3200,
    1750,
    0.3,
    5700,
    4400,
    0.015,
  );
  createFeltStroke(
    context,
    returnStart,
    0.11,
    1750,
    2900,
    0.27,
    4400,
    5600,
    0.012,
  );
  createSqueak(context, returnStart + 0.08, 0.075, 5600, 4700, 0.006);
}

export function unlockAudio() {
  const context = getAudioContext();

  if (context?.state === "suspended") {
    void context.resume().catch((error: unknown) => {
      console.warn("Audio context could not be resumed:", error);
    });
  }
}

export function playMarkerPop() {
  unlockAudio();

  const audio = new Audio("/pop.mp3");
  void audio.play().catch((error: unknown) => {
    console.warn("Marker pop playback was blocked:", error);
  });
}

export function playScribble() {
  scribbleAssetPromise ??= assetExists("/scribble.mp3");
  playAssetOrFallback(
    "/scribble.mp3",
    scribbleAssetPromise,
    synthesizeScribble,
  );
}

export function playCrossOut() {
  crossOutAssetPromise ??= assetExists("/cross-out.mp3");
  playAssetOrFallback(
    "/cross-out.mp3",
    crossOutAssetPromise,
    synthesizeCrossOut,
  );
}

export function playBoardFlip() {
  unlockAudio();

  const context = getAudioContext();
  if (!context) {
    return;
  }

  const startTime = context.currentTime + 0.015;
  const whoosh = createFilteredNoise(
    context,
    startTime,
    0.36,
    520,
    900,
    0.24,
    0.8,
    0.2,
  );
  whoosh.frequency.linearRampToValueAtTime(380, startTime + 0.36);

  const thud = context.createOscillator();
  const thudGain = context.createGain();
  thud.type = "sine";
  thud.frequency.setValueAtTime(95, startTime + 0.31);
  thud.frequency.exponentialRampToValueAtTime(55, startTime + 0.45);
  thudGain.gain.setValueAtTime(0.0001, startTime + 0.31);
  thudGain.gain.linearRampToValueAtTime(0.14, startTime + 0.33);
  thudGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.45);
  thud.connect(thudGain);
  thudGain.connect(context.destination);
  thud.start(startTime + 0.31);
  thud.stop(startTime + 0.46);
}
