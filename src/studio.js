import { finalizeRecordingMetadata } from './recording-metadata.js';

/** SimVerse v7 Hosted UI, v9 audio readiness, and v10 finite-take lifecycle. */
export async function loadAsset(path, { sdk = globalThis.SimVerse, fetcher = globalThis.fetch } = {}) {
  if (typeof path !== 'string' || !path || /(^|\/)\.\.\//.test(path) || /^(?:[a-z]+:|\/\/)/i.test(path)) {
    throw new Error('Asset path must be local to the game package');
  }
  if (sdk?.assets?.available && typeof sdk.assets.blob === 'function') {
    const blob = await sdk.assets.blob(path);
    return blob.arrayBuffer();
  }
  const response = await fetcher(path);
  if (!response.ok) throw new Error(`Asset could not be loaded (${response.status}): ${path}`);
  return response.arrayBuffer();
}

/** Register exactly once, after the real canvas and persistent audio graph exist. */
export function createStudioBridge({
  canvas, audio, controls, prepareRestart, launch, setHostedUI,
  sdk = globalThis.SimVerse, onError = () => {},
}) {
  let requestStop = null, outroComplete = false, registered = false;
  const registration = {
    canvas,
    scene: {
      controls,
      setHostedUI(enabled) { setHostedUI(!!enabled); },
    },
    recording: {
      prepareRestart() {
        requestStop = null; outroComplete = false;
        return prepareRestart();
      },
      launch() { launch(); },
      onCaptureStart(context) {
        requestStop = typeof context?.requestStop === 'function' ? context.requestStop : null;
      },
    },
  };
  if (audio?.context && audio?.capture?.stream) {
    registration.audioContext = audio.context;
    registration.audioStream = audio.capture.stream;
  }
  if (typeof sdk?.register === 'function') {
    try { sdk.register(registration); registered = true; }
    catch (error) { setHostedUI(false); onError(error); }
  }
  return {
    registration,
    get registered() { return registered; },
    get capturePending() { return requestStop !== null; },
    /** Call after the ending has been rendered and its three-second hold is complete. */
    notifyOutroComplete() {
      outroComplete = true;
      if (!requestStop) return false;
      try {
        if (requestStop()) { requestStop = null; return true; }
      } catch (error) { onError(error); }
      return false; // Paused capture can reject; the next rendered frame may retry.
    },
    resetCompletion() { requestStop = null; outroComplete = false; },
    get outroComplete() { return outroComplete; },
  };
}

export function supportedRecordingType(MediaRecorderType = globalThis.MediaRecorder) {
  if (typeof MediaRecorderType !== 'function') return null;
  const types = [
    'video/mp4;codecs=avc1.424028,mp4a.40.2',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    // Generic MP4 is last: Chromium may put VP9/Opus in that container.
    // Explicit H.264/AAC is preferred; WebM is the natural VP9/Opus package.
    // Keep generic MP4 for browsers that expose only their native MP4 encoder.
    'video/mp4',
  ];
  return types.find(type => MediaRecorderType.isTypeSupported?.(type)) || '';
}

/**
 * Standalone recording of the same canvas/audio as Studio. It never stops the
 * shared audio track. Cancellation is scoped to a start attempt, including a
 * delayed prepare callback; launch runs only after an actual encoder start.
 */
export function createRecorder({
  canvas, audio, onState = () => {}, onComplete = () => {}, onError = () => {},
  environment = globalThis, maxBytes = 192 * 1024 * 1024,
  finalizeMetadata = finalizeRecordingMetadata,
}) {
  const MediaRecorderType = environment.MediaRecorder;
  const mimeType = supportedRecordingType(MediaRecorderType);
  let state = 'idle', session = null, generation = 0, disposed = false;
  let outputURL = null, lastBytes = 0;
  const ownedURLs = new Set();
  const now = () => environment.performance?.now?.() ?? Date.now();
  const available = !!canvas?.captureStream && mimeType !== null && typeof environment.MediaStream === 'function';
  const emit = () => onState({ state, active: ['recording', 'paused'].includes(state), busy: state !== 'idle', bytes: session?.totalBytes ?? lastBytes });
  const setState = next => { state = next; emit(); };
  const isCurrent = run => session === run && run.token === generation && !disposed;

  function revokeURL(url) {
    if (!url || !ownedURLs.delete(url)) return;
    try { environment.URL.revokeObjectURL(url); } catch {}
  }

  function releaseTracks(run) {
    for (const track of run.ownedTracks) { try { track.stop(); } catch {} }
    run.ownedTracks = [];
  }
  function resolvePending(run, value) { run.resolve?.(value); run.resolve = run.reject = null; }
  function rejectPending(run, error) { run.reject?.(error); run.resolve = run.reject = null; }
  function accumulateTime(run, timestamp = now()) {
    if (run.activeStartedAt !== null) run.elapsedMs += Math.max(0, timestamp - run.activeStartedAt);
    run.activeStartedAt = null;
    return run.elapsedMs;
  }
  function frame() {
    return new Promise(resolve => {
      if (typeof environment.requestAnimationFrame === 'function') environment.requestAnimationFrame(resolve);
      else environment.setTimeout(resolve, 0);
    });
  }

  async function start({ restart, launch, withAudio = true, fps = 30, videoBitsPerSecond = 6_000_000 } = {}) {
    if (disposed) throw new Error('Recorder has been disposed');
    if (!available) throw new Error('เบราว์เซอร์นี้ไม่รองรับการอัด Canvas กรุณาใช้ SimVerse Studio');
    if (state !== 'idle') throw new Error('กำลังเตรียมหรือบันทึกคลิปอยู่');
    if (withAudio && (!audio?.context || audio.context.state !== 'running' || !audio.capture?.stream?.getAudioTracks().some(track => track.readyState === 'live' && track.enabled))) {
      throw new Error('แตะเปิดเสียงก่อนอัดคลิป หรือเลือกบันทึกแบบไม่มีเสียง');
    }
    const run = { token: ++generation, recorder: null, ownedTracks: [], chunks: [], totalBytes: 0, startedAt: 0, activeStartedAt: null, elapsedMs: 0, durationMs: null, launch, resolve: null, reject: null };
    session = run; lastBytes = 0;
    setState('preparing');
    try {
      if (typeof restart === 'function') await restart();
      if (!isCurrent(run)) return false;
      await frame(); await frame();
      if (!isCurrent(run)) return false;
      const video = canvas.captureStream(Math.max(1, Math.min(60, fps)));
      run.ownedTracks = [...video.getVideoTracks()];
      if (!run.ownedTracks.length) throw new Error('Canvas ไม่ได้ส่งภาพให้ตัวบันทึก');
      const tracks = [...run.ownedTracks];
      if (withAudio) {
        for (const original of audio.capture.stream.getAudioTracks()) {
          if (original.readyState !== 'live' || !original.enabled) continue;
          if (typeof original.clone === 'function') {
            const copy = original.clone(); run.ownedTracks.push(copy); tracks.push(copy);
          } else tracks.push(original);
        }
      }
      const stream = new environment.MediaStream(tracks);
      const videoRate = Number.isFinite(videoBitsPerSecond) ? Math.round(Math.max(1_000_000, Math.min(12_000_000, videoBitsPerSecond))) : 6_000_000;
      const options = { videoBitsPerSecond: videoRate, audioBitsPerSecond: 160_000 };
      if (mimeType) options.mimeType = mimeType;
      const currentRecorder = new MediaRecorderType(stream, options);
      run.recorder = currentRecorder;
      const started = new Promise((resolve, reject) => { run.resolve = resolve; run.reject = reject; });
      currentRecorder.addEventListener('start', () => {
        if (!isCurrent(run) || state !== 'preparing') {
          try { currentRecorder.stop(); } catch {}
          resolvePending(run, false); return;
        }
        run.startedAt = now(); run.activeStartedAt = run.startedAt; setState('recording');
        try { run.launch?.(); run.launch = null; resolvePending(run, true); }
        catch (error) { rejectPending(run, error); onError(error); stop(); }
      });
      currentRecorder.addEventListener('dataavailable', event => {
        if (!isCurrent(run) || !event.data?.size) return;
        run.chunks.push(event.data); run.totalBytes += event.data.size;
        if (run.totalBytes >= maxBytes && currentRecorder.state !== 'inactive') stop();
        emit();
      });
      currentRecorder.addEventListener('error', event => {
        if (!isCurrent(run)) return;
        const error = event.error || new Error('เกิดข้อผิดพลาดระหว่างอัดคลิป');
        rejectPending(run, error); onError(error);
        run.durationMs ??= accumulateTime(run);
        setState('finalizing');
        if (currentRecorder.state !== 'inactive') { try { currentRecorder.stop(); } catch {} }
        else { releaseTracks(run); session = null; setState('idle'); }
      });
      currentRecorder.addEventListener('stop', async () => {
        releaseTracks(run); resolvePending(run, false); run.launch = null;
        if (!isCurrent(run) || run.finalizationStarted) return;
        run.finalizationStarted = true;
        run.durationMs ??= accumulateTime(run);
        if (state !== 'finalizing') setState('finalizing');
        let metadataWarning = null, nextURL = null;
        try {
          if (run.chunks.length) {
            const type = currentRecorder.mimeType || mimeType || run.chunks[0].type || 'video/webm';
            let blob = new environment.Blob(run.chunks, { type });
            run.chunks = [];
            if (/^video\/webm(?:;|$)/i.test(type)) {
              try { blob = await finalizeMetadata(blob, run.durationMs); }
              catch (error) { metadataWarning = new Error(`คลิปยังดาวน์โหลดได้ แต่เติมระยะเวลาไม่สำเร็จ: ${error.message}`); }
            }
            // Finalization may outlive a page teardown. Never publish a stale
            // clip or revoke the prior URL before its replacement is ready.
            if (!isCurrent(run)) return;
            nextURL = environment.URL.createObjectURL(blob);
            ownedURLs.add(nextURL);
            const extension = type.includes('mp4') ? 'mp4' : 'webm';
            const stamp = new Date().toISOString().replace(/[:.]/g, '-');
            onComplete({ blob, url: nextURL, filename: `Morning-Counter-${stamp}.${extension}`, mimeType: type, bytes: blob.size, duration: run.durationMs / 1000, metadataFinalized: !metadataWarning });
            if (!isCurrent(run)) { revokeURL(nextURL); return; }
            const previousURL = outputURL;
            outputURL = nextURL; nextURL = null; lastBytes = blob.size;
            revokeURL(previousURL);
          }
        } catch (error) {
          revokeURL(nextURL);
          if (isCurrent(run)) onError(error);
        } finally {
          run.chunks = [];
          if (isCurrent(run)) { session = null; setState('idle'); }
        }
        if (metadataWarning && !disposed) onError(metadataWarning);
      });
      try { currentRecorder.start(1000); }
      catch (error) { resolvePending(run, false); throw error; }
      return await started;
    } catch (error) {
      releaseTracks(run);
      if (isCurrent(run)) { session = null; setState('idle'); }
      throw error;
    }
  }

  function stop() {
    const run = session;
    if (!run) return false;
    if (state === 'preparing') {
      generation++; run.launch = null; resolvePending(run, false);
      if (run.recorder && run.recorder.state !== 'inactive') { try { run.recorder.stop(); } catch {} }
      releaseTracks(run); run.chunks = []; session = null; setState('idle');
      return true;
    }
    if (!run.recorder || !['recording', 'paused'].includes(state)) return false;
    run.durationMs = accumulateTime(run);
    setState('finalizing');
    try { run.recorder.requestData(); } catch {}
    try { run.recorder.stop(); return true; }
    catch (error) { onError(error); releaseTracks(run); session = null; setState('idle'); return false; }
  }

  return {
    available, mimeType, start, stop,
    requestStop() { return state === 'recording' && stop(); },
    get state() { return state; },
    get active() { return ['recording', 'paused'].includes(state); },
    get busy() { return state !== 'idle'; },
    pause() { if (state !== 'recording') return false; session.recorder.pause(); accumulateTime(session); setState('paused'); return true; },
    resume() { if (state !== 'paused') return false; session.recorder.resume(); session.activeStartedAt = now(); setState('recording'); return true; },
    dispose() {
      if (disposed) return;
      const run = session;
      stop(); disposed = true; generation++;
      if (run) { resolvePending(run, false); releaseTracks(run); }
      session = null;
      for (const url of [...ownedURLs]) revokeURL(url);
      outputURL = null;
    },
  };
}
