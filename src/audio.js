/**
 * One audio graph for the entire game lifetime. All sounds are original,
 * procedurally synthesized foley; no recording is presented as a real sample.
 * The destination stream survives restart, pause, and Hosted UI changes.
 */
const clamp = (value, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, Number(value) || 0));

function randomSource(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

const contactSounds = Object.freeze({
  order_accepted: 'paper', ticket_clipped: 'clip', recipe_opened: 'paper', recipe_closed: 'paper',
  oil_contact: 'pour', oil_returned: 'ceramic', butter_contact: 'butter', egg_cracked: 'crack', egg_contact: 'wet',
  toast_picked: 'soft', toast_contact: 'toast', toast_flipped: 'toast', toast_plated: 'toast',
  turner_contact: 'scrape', egg_plated: 'soft', cheese_added: 'soft', cheese_assembled: 'soft',
  cheese_cut: 'chop', tomato_taken: 'soft', tomato_cut: 'chop', tomato_plated: 'wet', salt_contact: 'season', pepper_contact: 'grind', basil_picked: 'soft', basil_placed: 'soft', garnish_contact: 'soft',
  plate_lifted: 'ceramic', plate_table_contact: 'plate', server_plate_contact: 'ceramic',
  footstep: 'step', customer_plate_contact: 'plate', shift_closing: 'complete',
});

const foleySpecs = {
  paper: { duration: .28, noise: .45, low: 1800, high: 4200, tail: 5, gain: .12 },
  clip: { duration: .085, noise: .42, low: 1700, high: 4800, tone: 1900, tail: 44, gain: .13 },
  butter: { duration: .24, noise: .6, low: 280, high: 3600, tail: 8, gain: .09 },
  pour: { duration: .64, noise: .72, low: 260, high: 2600, tone: 160, tail: 3.5, gain: .07 },
  season: { duration: .3, noise: .9, low: 1300, high: 6000, tail: 10, gain: .045 },
  grind: { duration: .45, noise: .85, low: 480, high: 3400, tone: 250, tail: 6, gain: .055 },
  crack: { duration: .18, noise: .9, low: 550, high: 6100, tail: 23, gain: .15 },
  wet: { duration: .23, noise: .35, low: 220, high: 2200, tone: 190, tail: 13, gain: .08 },
  toast: { duration: .21, noise: .7, low: 900, high: 4400, tail: 20, gain: .1 },
  scrape: { duration: .31, noise: .65, low: 2000, high: 7100, tone: 1230, tail: 8, gain: .085 },
  soft: { duration: .14, noise: .4, low: 240, high: 1900, tail: 22, gain: .055 },
  chop: { duration: .12, noise: .8, low: 170, high: 3200, tone: 330, tail: 34, gain: .115 },
  ceramic: { duration: .28, noise: .12, low: 800, high: 6200, tone: 2180, tail: 15, gain: .065 },
  plate: { duration: .34, noise: .35, low: 250, high: 4100, tone: 1040, tail: 15, gain: .09 },
  step: { duration: .2, noise: .7, low: 90, high: 800, tone: 105, tail: 22, gain: .045 },
  complete: { duration: 1.4, noise: 0, low: 200, high: 5000, tone: 880, tail: 4.5, gain: .035 },
};

function makeNoise(context, seconds, seed, brown = false) {
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * seconds), context.sampleRate);
  const samples = buffer.getChannelData(0), random = randomSource(seed);
  let last = 0;
  for (let i = 0; i < samples.length; i++) {
    const white = random() * 2 - 1;
    last = (last + .025 * white) / 1.025;
    const edge = Math.min(1, i / 400, (samples.length - 1 - i) / 400);
    samples[i] = (brown ? last * 4 : white) * Math.max(0, edge);
  }
  return buffer;
}

function makeFoley(context, name, variation) {
  const spec = foleySpecs[name], random = randomSource(2809 + variation * 181 + name.length * 57);
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * spec.duration), context.sampleRate);
  const data = buffer.getChannelData(0), detune = .96 + variation * .041;
  let low = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / context.sampleRate, white = random() * 2 - 1;
    low = .68 * low + .32 * white;
    let envelope = Math.min(1, t / .003) * Math.exp(-t * spec.tail);
    if (name === 'paper') envelope *= .22 + .78 * Math.sin(t * 43) ** 2;
    if (name === 'crack') envelope += .42 * Math.exp(-(((t - .035) * 230) ** 2));
    const frequency = (spec.tone || 0) * detune;
    const tone = Math.sin(2 * Math.PI * frequency * t) * .65
      + Math.sin(2 * Math.PI * frequency * 2.74 * t) * .19;
    data[i] = (low * spec.noise + tone * (spec.tone ? 1 - spec.noise : 0)) * envelope;
  }
  return buffer;
}

/** Create once, before SDK registration. `unlock()` must be called in a real gesture. */
export function createAudioEngine({ livePlayer = null, onStatus = () => {}, environment = globalThis } = {}) {
  const Context = environment.AudioContext || environment.webkitAudioContext;
  const documentRef = environment.document;
  let context = null, mix = null, direct = null, capture = null, compressor = null, makeup = null;
  let unavailableReason = '', disposed = false, livePlaying = false, unlocked = false, attempt = 0;
  let volume = .8, isPlaying = false, currentSizzle = 0, currentHeat = 0;
  const activeVoices = new Set(), loops = [], cleanupListeners = [], variants = new Map(), foley = new Map();

  const listen = (target, event, fn) => {
    if (!target?.addEventListener) return;
    target.addEventListener(event, fn);
    cleanupListeners.push(() => target.removeEventListener(event, fn));
  };
  const getStatus = () => ({
    available: !!context && context.state !== 'closed',
    state: context?.state || 'unavailable',
    unlocked: !!context && context.state === 'running',
    livePlaying,
    needsGesture: !!context && (context.state !== 'running' || (!!livePlayer && !livePlaying)),
    message: unavailableReason || (context?.state === 'closed' ? 'ระบบเสียงปิดแล้ว กรุณาโหลดเกมใหม่' : context?.state === 'running' ? 'เสียงพร้อม' : 'แตะเพื่อเปิดเสียง'),
  });
  const notify = () => { if (!disposed) onStatus(getStatus()); };
  const setLivePlaying = (value) => {
    livePlaying = value;
    if (direct && context?.state !== 'closed') direct.gain.setValueAtTime(value ? 0 : 1, context.currentTime);
    notify();
  };

  function ramp(param, value, time = .045) {
    const now = context.currentTime;
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, time);
  }

  function loop(buffer, filterType, frequency, q, pan) {
    const source = context.createBufferSource(), filter = context.createBiquadFilter();
    const gain = context.createGain();
    const panner = context.createStereoPanner?.();
    source.buffer = buffer; source.loop = true;
    filter.type = filterType; filter.frequency.value = frequency; filter.Q.value = q;
    gain.gain.value = 0;
    source.connect(filter); filter.connect(gain);
    if (panner) { panner.pan.value = pan; gain.connect(panner); panner.connect(mix); } else gain.connect(mix);
    source.start();
    const item = { source, filter, gain, panner };
    loops.push(item);
    return item;
  }

  try {
    if (!Context) throw new Error('อุปกรณ์นี้ไม่รองรับ Web Audio');
    try { context = new Context({ sampleRate: 48000, latencyHint: 'interactive' }); }
    catch { context = new Context(); }
    mix = context.createGain(); direct = context.createGain(); capture = context.createMediaStreamDestination();
    compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -16; compressor.knee.value = 14; compressor.ratio.value = 3;
    compressor.attack.value = .004; compressor.release.value = .2;
    mix.gain.value = volume; direct.gain.value = 1;
    // +9.54 dB after the compressor raises the quiet Foley mix without changing
    // its balance or compression. Both live and recorded routes get this gain.
    makeup = context.createGain(); makeup.gain.value = 3;
    mix.connect(compressor); compressor.connect(makeup); makeup.connect(direct);
    direct.connect(context.destination); makeup.connect(capture);
    for (const name of Object.keys(foleySpecs)) foley.set(name, [0, 1, 2].map(i => makeFoley(context, name, i)));
    loop(makeNoise(context, 2.83, 61, true), 'lowpass', 410, .6, -.15); // distant, quiet room tone
    loop(makeNoise(context, 3.71, 81), 'bandpass', 1300, .45, -.26); // wet pan
    loop(makeNoise(context, 2.97, 91), 'highpass', 3700, .5, -.22); // fine dry crackle
    loop(makeNoise(context, 4.13, 101, true), 'lowpass', 210, .5, -.23); // gas and pan body
    listen(context, 'statechange', notify);
  } catch (error) {
    unavailableReason = error?.message || 'เปิดระบบเสียงไม่ได้';
    if (context) { try { context.close(); } catch {} }
    context = mix = direct = capture = compressor = makeup = null;
  }

  if (livePlayer) {
    livePlayer.setAttribute?.('playsinline', '');
    listen(livePlayer, 'playing', () => setLivePlaying(true));
    for (const event of ['pause', 'ended', 'waiting', 'error', 'stalled']) listen(livePlayer, event, () => setLivePlaying(false));
  }

  function unlock() {
    if (!context || disposed || context.state === 'closed') { notify(); return Promise.resolve(false); }
    const thisAttempt = ++attempt;
    unlocked = true;
    try { if (environment.navigator?.audioSession) environment.navigator.audioSession.type = 'playback'; } catch {}
    // Both calls happen synchronously inside the original gesture. Never await resume before play.
    let resumed, played;
    try { resumed = context.state === 'running' ? Promise.resolve() : context.resume(); }
    catch (error) { resumed = Promise.reject(error); }
    try {
      if (livePlayer) {
        if (livePlayer.srcObject !== capture.stream) livePlayer.srcObject = capture.stream;
        played = livePlayer.play();
      } else played = Promise.resolve();
    } catch (error) { played = Promise.reject(error); }
    return Promise.allSettled([resumed, played]).then(results => {
      if (thisAttempt !== attempt || disposed) return false;
      if (results[1].status === 'rejected') setLivePlaying(false);
      notify();
      return context.state === 'running';
    });
  }

  function recover() {
    if (documentRef?.visibilityState === 'hidden' || !unlocked || disposed || !context || context.state === 'closed') return;
    if (context.state !== 'running') {
      try { Promise.resolve(context.resume()).then(notify, notify); } catch { notify(); }
    }
    notify();
  }
  listen(documentRef, 'visibilitychange', recover);
  listen(environment, 'pageshow', recover);

  function stopVoice(voice) {
    if (!activeVoices.delete(voice)) return;
    try { voice.source.stop(); } catch {}
    for (const node of voice.nodes) { try { node.disconnect(); } catch {} }
  }

  function event(name, options = {}) {
    if (!context || disposed || !isPlaying || context.state !== 'running' || activeVoices.size >= 24) return false;
    const family = contactSounds[name] || (foleySpecs[name] ? name : null);
    if (!family) return false;
    const spec = foleySpecs[family], variation = (variants.get(family) || 0) % 3;
    variants.set(family, variation + 1);
    const source = context.createBufferSource(), gain = context.createGain();
    const highpass = context.createBiquadFilter(), lowpass = context.createBiquadFilter();
    const panner = context.createStereoPanner?.();
    source.buffer = foley.get(family)[variation];
    highpass.type = 'highpass'; highpass.frequency.value = spec.low;
    lowpass.type = 'lowpass'; lowpass.frequency.value = spec.high;
    gain.gain.value = spec.gain * clamp(options.level ?? 1, 0, 1.5);
    source.connect(highpass); highpass.connect(lowpass); lowpass.connect(gain);
    const nodes = [source, highpass, lowpass, gain];
    if (panner) { panner.pan.value = clamp(options.pan ?? options.x ?? 0, -1, 1); gain.connect(panner); panner.connect(mix); nodes.push(panner); }
    else gain.connect(mix);
    const voice = { source, nodes }; activeVoices.add(voice);
    source.onended = () => stopVoice(voice);
    source.start(context.currentTime);
    return true;
  }

  function update({ playing = false, sizzle = 0, heat = 0 } = {}) {
    const wasPlaying = isPlaying;
    isPlaying = !!playing; currentSizzle = clamp(sizzle); currentHeat = clamp(heat);
    if (!context || disposed || context.state === 'closed') return;
    if (wasPlaying && !isPlaying) for (const voice of [...activeVoices]) stopVoice(voice);
    const factor = isPlaying ? 1 : 0;
    ramp(loops[0].gain.gain, .013 * factor, .18);
    ramp(loops[1].gain.gain, currentSizzle * .19 * factor, .055);
    ramp(loops[2].gain.gain, currentSizzle * currentHeat * .07 * factor, .06);
    ramp(loops[3].gain.gain, currentHeat * .045 * factor, .1);
  }

  function reset() {
    for (const voice of [...activeVoices]) stopVoice(voice);
    variants.clear();
    update({ playing: false });
  }

  function dispose() {
    if (disposed) return;
    reset(); disposed = true; attempt++;
    cleanupListeners.forEach(fn => fn());
    for (const item of loops) { try { item.source.stop(); } catch {} for (const node of Object.values(item)) { try { node?.disconnect(); } catch {} } }
    if (livePlayer?.srcObject === capture?.stream) { livePlayer.pause(); livePlayer.srcObject = null; }
    for (const node of [mix, compressor, makeup, direct, capture]) { try { node?.disconnect(); } catch {} }
    capture?.stream.getTracks().forEach(track => track.stop());
    try { context?.close(); } catch {}
  }

  const engine = {
    context, mix, direct, capture, get available() { return getStatus().available; },
    get stream() { return capture?.stream || null; },
    get status() { return getStatus(); },
    get volume() { return volume; },
    unlock, event, update, reset, dispose,
    setVolume(value) { volume = clamp(value); if (mix && context.state !== 'closed') ramp(mix.gain, volume); notify(); },
  };
  notify();
  return engine;
}
