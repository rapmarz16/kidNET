let context, voice;
let muted = false,
  paused = false;
function unlock() {
  if (!window.AudioContext) return;
  context ??= new AudioContext();
  if (!paused && !muted && context.state === 'suspended') context.resume().catch(() => {});
}
for (const event of ['keydown', 'pointerdown']) window.addEventListener(event, unlock, { capture: true });
function update() {
  if (paused || muted) {
    context?.suspend().catch(() => {});
    if (voice) window.speechSynthesis.cancel();
  } else if (context) unlock();
}
export function mute() {
  muted = !muted;
  update();
  return muted;
}
export function pauseAudio(value) {
  paused = value;
  update();
}

// A short attack and exponential release avoid clicks even for telegraph pulses.
export function tone(hz = 480, length = 0.17, type = 'sine', delay = 0) {
  if (!context || muted || paused) return;
  const osc = context.createOscillator(),
    gain = context.createGain(),
    start = context.currentTime + delay;
  osc.type = type;
  osc.frequency.value = hz;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.095, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(context.destination);
  osc.start(start);
  osc.stop(start + length + 0.01);
}
export function speak(text) {
  if (muted || paused || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  const engine = window.speechSynthesis;
  const local = engine.getVoices().find((v) => v.localService && /^en/i.test(v.lang));
  if (!local) return;
  engine.cancel();
  voice = new SpeechSynthesisUtterance(text);
  voice.voice = local;
  voice.lang = local.lang;
  voice.rate = 0.76;
  engine.speak(voice);
}
