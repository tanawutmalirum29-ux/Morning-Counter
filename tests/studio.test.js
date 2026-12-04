import test from 'node:test';
import assert from 'node:assert/strict';
import { createStudioBridge, createRecorder, loadAsset, supportedRecordingType } from '../src/studio.js';
import { createAudioEngine } from '../src/audio.js';

test('Studio negotiates Hosted UI, preserves canvas/audio, and launches current scene without reset', () => {
  const canvas = {}, context = {}, stream = {}, controls = [{ id: 'pause', kind: 'boolean' }];
  let registered, registrations = 0, reset = 0, launched = 0, hosted = false;
  const bridge = createStudioBridge({
    canvas, controls, audio: { context, capture: { stream } },
    sdk: { register(value) { registered = value; registrations++; } },
    prepareRestart() { reset++; }, launch() { launched++; }, setHostedUI(value) { hosted = value; },
  });
  assert.equal(bridge.registered, true); assert.equal(hosted, false);
  assert.equal(registered.canvas, canvas); assert.equal(registered.audioStream, stream); assert.equal(registered.audioContext, context);
  registered.scene.setHostedUI(true); registered.scene.setHostedUI(false);
  assert.equal(hosted, false); assert.equal(reset, 0);
  registered.recording.launch(); assert.equal(launched, 1); assert.equal(reset, 0);
  registered.recording.prepareRestart(); assert.equal(reset, 1); assert.equal(launched, 1);
  registered.recording.launch(); assert.equal(launched, 2); assert.equal(registrations, 1);
});

test('finite capture completion retries a paused take and clears accepted or restarted callbacks', () => {
  let accept = false, calls = 0;
  const bridge = createStudioBridge({ canvas: {}, controls: [], prepareRestart() {}, launch() {}, setHostedUI() {} });
  bridge.registration.recording.onCaptureStart({ requestStop() { calls++; return accept; } });
  assert.equal(bridge.capturePending, true, 'Next day must wait for the active capture callback');
  assert.equal(bridge.notifyOutroComplete(), false); assert.equal(calls, 1);
  assert.equal(bridge.capturePending, true, 'A paused take has not finished');
  accept = true; assert.equal(bridge.notifyOutroComplete(), true); assert.equal(calls, 2);
  assert.equal(bridge.capturePending, false);
  bridge.notifyOutroComplete(); assert.equal(calls, 2);
  bridge.registration.recording.onCaptureStart({ requestStop() { calls++; return true; } });
  bridge.registration.recording.prepareRestart(); bridge.notifyOutroComplete(); assert.equal(calls, 2);
  assert.equal(bridge.capturePending, false);
});

test('Studio registration failure preserves the standalone controls', () => {
  let hosted = true, error;
  const bridge = createStudioBridge({ canvas: {}, controls: [], prepareRestart() {}, launch() {},
    sdk: { register() { throw new Error('blocked'); } }, setHostedUI(v) { hosted = v; }, onError(e) { error = e; } });
  assert.equal(bridge.registered, false); assert.equal(hosted, false); assert.equal(error.message, 'blocked');
});

test('asset loader uses local Studio blob transport and never asks the network for a packaged model', async () => {
  let requested;
  const result = await loadAsset('assets/props.glb', {
    sdk: { assets: { available: true, async blob(path) { requested = path; return new Blob(['model']); } } },
    fetcher() { throw new Error('unexpected network'); },
  });
  assert.equal(requested, 'assets/props.glb'); assert.equal(new TextDecoder().decode(result), 'model');
  await assert.rejects(loadAsset('../private.bin'), /local/);
  await assert.rejects(loadAsset('https://example.com/model.glb'), /local/);
});

test('codec selection prefers explicit H.264/AAC, then WebM, before ambiguous generic MP4', () => {
  function encoderWith(types) { return class { static isTypeSupported(type) { return types.includes(type); } }; }
  const avc='video/mp4;codecs=avc1.424028,mp4a.40.2',webm='video/webm;codecs=vp9,opus';
  assert.equal(supportedRecordingType(encoderWith([avc,webm,'video/mp4'])),avc);
  assert.equal(supportedRecordingType(encoderWith([webm,'video/mp4'])),webm);
  assert.equal(supportedRecordingType(encoderWith(['video/mp4'])),'video/mp4');
  assert.equal(supportedRecordingType(undefined),null);
});

class Param {
  value = 0;
  setValueAtTime(value) { this.value = value; }
  setTargetAtTime(value) { this.value = value; }
  cancelScheduledValues() {}
}
class AudioNode extends EventTarget {
  gain = new Param(); frequency = new Param(); Q = new Param(); pan = new Param();
  threshold = new Param(); knee = new Param(); ratio = new Param(); attack = new Param(); release = new Param();
  connections = [];
  connect(node) { this.connections.push(node); return node; }
  disconnect() { this.connections = []; }
  start() { this.started = true; }
  stop() { if (!this.stopped) { this.stopped = true; this.onended?.(); } }
}
class Track {
  constructor(kind) { this.kind = kind; this.readyState = 'live'; this.enabled = true; this.stops = 0; }
  stop() { this.readyState = 'ended'; this.stops++; }
  clone() { const result = new Track(this.kind); result.original = this; return result; }
}
class Stream {
  constructor(tracks = []) { this.tracks = tracks; }
  getTracks() { return this.tracks; }
  getVideoTracks() { return this.tracks.filter(t => t.kind === 'video'); }
  getAudioTracks() { return this.tracks.filter(t => t.kind === 'audio'); }
}
class AudioContextMock extends EventTarget {
  static count = 0;
  constructor() { super(); AudioContextMock.count++; this.state = 'suspended'; this.sampleRate = 48000; this.currentTime = 0; this.destination = new AudioNode(); this.sources = []; }
  createGain() { return new AudioNode(); }
  createBiquadFilter() { return new AudioNode(); }
  createStereoPanner() { return new AudioNode(); }
  createDynamicsCompressor() { return new AudioNode(); }
  createBufferSource() { const source = new AudioNode(); this.sources.push(source); return source; }
  createBuffer(channels, length) { const data = new Float32Array(length); return { getChannelData() { return data; } }; }
  createMediaStreamDestination() { const node = new AudioNode(); node.stream = new Stream([new Track('audio')]); return node; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
}

test('one audio graph and capture track survive reset, pause and three repeated contact voices', async () => {
  const live = new EventTarget(); live.setAttribute = () => {}; live.play = () => { live.dispatchEvent(new Event('playing')); return Promise.resolve(); }; live.pause = () => {};
  const env = new EventTarget(); env.AudioContext = AudioContextMock; env.document = new EventTarget();
  const engine = createAudioEngine({ livePlayer: live, environment: env });
  const context = engine.context, stream = engine.capture.stream, track = stream.getAudioTracks()[0], count = AudioContextMock.count;
  await engine.unlock(); assert.equal(engine.status.unlocked, true); assert.equal(engine.direct.gain.value, 0);
  engine.update({ playing: true, sizzle: .8, heat: .7 });
  assert.equal(engine.event('turner_contact'), true); assert.equal(engine.event('egg_plated'), true); assert.equal(engine.event('plate_table_contact'), true);
  engine.reset(); engine.update({ playing: false }); engine.reset();
  assert.equal(engine.context, context); assert.equal(engine.capture.stream, stream); assert.equal(track.readyState, 'live'); assert.equal(AudioContextMock.count, count);
  assert.equal(engine.event('egg_contact'), false);
  live.dispatchEvent(new Event('waiting')); assert.equal(engine.direct.gain.value, 1);
  live.dispatchEvent(new Event('playing')); assert.equal(engine.direct.gain.value, 0);
  engine.dispose(); assert.equal(context.state, 'closed'); assert.equal(track.readyState, 'ended');
});

test('direct audio without an HTML player clears its gesture prompt after unlock', async () => {
  const engine = createAudioEngine({ environment: { AudioContext: AudioContextMock } });
  assert.equal(engine.status.needsGesture, true);
  await engine.unlock();
  assert.equal(engine.status.needsGesture, false);
  assert.equal(engine.direct.gain.value, 1);
  engine.dispose();
});

const flush = () => new Promise(resolve => setImmediate(resolve));
function recordingFixture({ autoStart = true, deferredStop = false, type = 'video/mp4', finalizeMetadata, onComplete } = {}) {
  const encoders = [], outputs = [], states = [], videoTracks = [], revoked = [], created = [], errors = [];
  let timestamp = 0;
  class Encoder extends EventTarget {
    static isTypeSupported(value) { return value === type; }
    constructor(stream, options) { super(); this.stream = stream; this.options = options; this.mimeType = options.mimeType; this.state = 'inactive'; encoders.push(this); }
    start() { this.state = 'recording'; if (autoStart) queueMicrotask(() => this.dispatchEvent(new Event('start'))); }
    requestData() { this.data(); }
    data() { const event = new Event('dataavailable'); event.data = new Blob(['frame-and-audio'], { type: this.mimeType }); this.dispatchEvent(event); }
    stop() { this.state = 'inactive'; if (!deferredStop) queueMicrotask(() => this.finish()); }
    finish() { this.data(); this.dispatchEvent(new Event('stop')); }
    pause() { this.state = 'paused'; }
    resume() { this.state = 'recording'; }
  }
  const audioTrack = new Track('audio');
  const audio = { context: { state: 'running' }, capture: { stream: new Stream([audioTrack]) } };
  const canvas = { captureStream() { const track = new Track('video'); videoTracks.push(track); return new Stream([track]); } };
  const environment = { MediaRecorder: Encoder, MediaStream: Stream, Blob,
    performance: { now() { return timestamp; } },
    requestAnimationFrame(fn) { queueMicrotask(fn); },
    URL: { createObjectURL(blob) { const url = `blob:test-output-${created.length + 1}`; created.push({ blob, url }); return url; }, revokeObjectURL(url) { revoked.push(url); } },
  };
  const recorder = createRecorder({ canvas, audio, environment, finalizeMetadata, onState(s) { states.push(s.state); }, onComplete(o) { onComplete?.(o); outputs.push(o); }, onError(e) { errors.push(e); } });
  return { recorder, audio, audioTrack, encoders, outputs, states, videoTracks, revoked, created, errors, advance(ms) { timestamp += ms; } };
}

test('recording starts simulation only after encoder start and retains shared audio after export', async () => {
  const f = recordingFixture(); let prepared = 0, launched = 0;
  const start = f.recorder.start({ restart() { prepared++; }, launch() { launched++; } });
  assert.equal(prepared, 1); assert.equal(launched, 0);
  assert.equal(await start, true); assert.equal(launched, 1); assert.equal(f.recorder.active, true);
  assert.equal(f.encoders[0].stream.getAudioTracks()[0].original, f.audioTrack);
  assert.equal(f.recorder.pause(), true); assert.equal(f.recorder.requestStop(), false);
  assert.equal(f.recorder.resume(), true); assert.equal(f.recorder.requestStop(), true);
  await flush();
  assert.equal(f.outputs.length, 1); assert.ok(f.outputs[0].bytes > 0); assert.match(f.outputs[0].filename, /\.mp4$/);
  assert.equal(f.videoTracks[0].readyState, 'ended'); assert.equal(f.audioTrack.readyState, 'live'); assert.equal(f.audioTrack.stops, 0);
  assert.equal(f.recorder.state, 'idle');
});

test('cancelling asynchronous preparation never starts a late encoder or launches gameplay', async () => {
  const f = recordingFixture(); let prepared, launched = 0;
  const pending = f.recorder.start({ restart() { return new Promise(resolve => { prepared = resolve; }); }, launch() { launched++; } });
  assert.equal(f.recorder.state, 'preparing'); assert.equal(f.recorder.stop(), true);
  prepared(); assert.equal(await pending, false); await flush();
  assert.equal(launched, 0); assert.equal(f.encoders.length, 0); assert.equal(f.recorder.state, 'idle');
});

test('a cancelled encoder callback cannot stop or clear a newer recording attempt', async () => {
  const f = recordingFixture({ autoStart: false, deferredStop: true }); let launches = 0;
  const first = f.recorder.start({ launch() { launches++; } }); await flush();
  assert.equal(f.encoders.length, 1); f.recorder.stop(); assert.equal(await first, false);
  const second = f.recorder.start({ launch() { launches++; } }); await flush();
  f.encoders[1].dispatchEvent(new Event('start')); assert.equal(await second, true);
  f.encoders[0].dispatchEvent(new Event('start')); f.encoders[0].finish();
  assert.equal(f.recorder.state, 'recording'); assert.equal(f.videoTracks[1].readyState, 'live'); assert.equal(launches, 1);
  f.recorder.stop(); f.encoders[1].finish(); assert.equal(f.outputs.length, 1);
});

test('suspended audio is reported before resetting a standalone take; silent capture is explicit', async () => {
  const f = recordingFixture(); f.audio.context.state = 'suspended'; let resets = 0;
  await assert.rejects(f.recorder.start({ restart() { resets++; } }), /เปิดเสียง/);
  assert.equal(resets, 0); assert.equal(f.recorder.state, 'idle');
  assert.equal(await f.recorder.start({ withAudio: false }), true);
  assert.equal(f.encoders[0].stream.getAudioTracks().length, 0); f.recorder.stop(); await flush();
});

test('WebM finalization excludes pauses and delayed encoder stop time, and retains the prior URL until ready', async () => {
  const pending = [];
  const f = recordingFixture({ type: 'video/webm', deferredStop: true, finalizeMetadata(blob, duration) {
    return new Promise(resolve => pending.push({ blob, duration, resolve }));
  } });
  await f.recorder.start(); f.advance(100); f.recorder.stop(); f.encoders[0].finish();
  pending[0].resolve(pending[0].blob); await flush();
  const firstURL = f.outputs[0].url;
  await f.recorder.start(); f.advance(500); f.recorder.pause();
  f.advance(2000); f.recorder.resume(); f.advance(250); f.recorder.stop();
  f.advance(1000); f.encoders[1].finish();
  assert.equal(pending[1].duration, 750); assert.equal(f.recorder.state, 'finalizing');
  assert.deepEqual(f.revoked, []); assert.equal(f.created.length, 1);
  await assert.rejects(f.recorder.start(), /กำลัง/);
  f.advance(1000);
  const finalized = new Blob(['fixed'], { type: 'video/webm' });
  pending[1].resolve(finalized); await flush();
  assert.equal(f.outputs[1].blob, finalized); assert.equal(f.outputs[1].duration, .75);
  assert.equal(f.outputs[1].metadataFinalized, true); assert.equal(f.recorder.state, 'idle');
  assert.deepEqual(f.revoked, [firstURL]);
  f.recorder.dispose(); assert.deepEqual(f.revoked, [firstURL, f.outputs[1].url]);
});

test('disposing during asynchronous metadata repair never creates a stale URL or publishes the take', async () => {
  let finish;
  const f = recordingFixture({ type: 'video/webm', finalizeMetadata(blob) { return new Promise(resolve => { finish = () => resolve(blob); }); } });
  await f.recorder.start(); f.advance(1000); f.recorder.stop(); await flush();
  assert.equal(f.recorder.state, 'finalizing');
  f.recorder.dispose(); finish(); await flush();
  assert.equal(f.created.length, 0); assert.equal(f.outputs.length, 0); assert.equal(f.errors.length, 0);
  assert.equal(f.audioTrack.readyState, 'live'); assert.equal(f.videoTracks[0].readyState, 'ended');
});

test('unsupported WebM metadata preserves the original playable bytes and reports a visible warning', async () => {
  let original;
  const f = recordingFixture({ type: 'video/webm', finalizeMetadata(blob) { original = blob; throw new Error('unexpected container'); } });
  await f.recorder.start(); f.advance(1000); f.recorder.stop(); await flush();
  assert.equal(f.outputs[0].blob, original); assert.equal(f.outputs[0].metadataFinalized, false);
  assert.equal(f.outputs[0].duration, 1); assert.match(f.errors[0].message, /unexpected container/);
  assert.equal(f.recorder.state, 'idle'); f.recorder.dispose(); assert.equal(f.revoked.length, 1);
});

test('failed completion cannot leak a URL, discard the previous clip, or leave capture busy', async () => {
  let fail = false;
  const f = recordingFixture({ onComplete() { if (fail) throw new Error('preview failed'); }, finalizeMetadata() { throw new Error('MP4 must not be rewritten'); } });
  await f.recorder.start(); f.advance(100); f.recorder.stop(); await flush();
  const original = f.outputs[0].url;
  fail = true;
  await f.recorder.start(); f.advance(100); f.recorder.stop(); await flush();
  assert.equal(f.recorder.state, 'idle'); assert.equal(f.outputs.length, 1);
  assert.deepEqual(f.revoked, [f.created[1].url]); assert.match(f.errors[0].message, /preview failed/);
  f.recorder.dispose(); assert.deepEqual(f.revoked, [f.created[1].url, original]);
});

test('a completion callback that disposes capture cannot leak either the old or newly created URL', async () => {
  let dispose = false, f;
  f = recordingFixture({ onComplete() { if (dispose) f.recorder.dispose(); } });
  await f.recorder.start(); f.advance(100); f.recorder.stop(); await flush();
  dispose = true;
  await f.recorder.start(); f.advance(100); f.recorder.stop(); await flush();
  assert.equal(new Set(f.revoked).size, 2); assert.equal(f.revoked.length, 2);
});

test('slow-take bitrate budget is configurable while unsupported values stay bounded', async () => {
  const f = recordingFixture();
  for (const [requested, expected] of [[3_000_000, 3_000_000], [100, 1_000_000], [20_000_000, 12_000_000], [NaN, 6_000_000]]) {
    await f.recorder.start({ videoBitsPerSecond: requested });
    assert.equal(f.encoders.at(-1).options.videoBitsPerSecond, expected);
    f.recorder.stop(); await flush();
  }
  f.recorder.dispose();
});
