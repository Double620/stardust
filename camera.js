// Shared by the particle scene and the gesture inspector. The caller owns the render loop.
export function createCamera(video, { onHands, onState, message }) {
  let session = null,
    recentAssets = null,
    releaseAssets = 0;
  function forgetAssets() {
    clearTimeout(releaseAssets);
    recentAssets = null;
  }
  function cameraUI() {
    onState(!!session?.recognizing, !!session);
  }
  function stopCamera() {
    const old = session;
    session = null;
    if (old) {
      old.controller.abort();
      clearTimeout(old.loadTimeout);
      clearTimeout(old.inferenceTimeout);
      old.worker?.terminate();
      old.rejectWorker?.(Error('Stopped'));
      old.tracker?.close();
      old.stream?.getTracks().forEach((t) => t.stop());
    }
    video.pause();
    video.srcObject = null;
    cameraUI();
  }
  function dispatchHands(s, landmarks, labels) {
    if (s !== session) return;
    s.busy = false;
    clearTimeout(s.inferenceTimeout);
    const duration = performance.now() - s.sent;
    s.cost = s.cost * 0.75 + duration * 0.25;
    if (!s.recognizing) {
      s.recognizing = true;
      performance.clearMeasures('stardust:first-inference');
      performance.measure('stardust:first-inference', { start: s.sent });
      cameraUI();
      message('手势识别已就绪，将手掌放进画面。');
    }
    onHands(landmarks, video.videoWidth / Math.max(1, video.videoHeight), labels);
  }
  async function loadRecognition(s) {
    if (window.Worker && window.createImageBitmap && window.OffscreenCanvas) {
      try {
        await new Promise((resolve, reject) => {
          s.rejectWorker = reject;
          const w = (s.worker = new Worker(new URL('./tracker-worker.js?v=3', import.meta.url)));
          s.loadTimeout = setTimeout(() => reject(Error('Worker initialization stalled')), 30000);
          w.onerror = () => reject(Error('Worker unavailable'));
          w.onmessage = ({ data }) => {
            if (data.type === 'ready') resolve();
            if (data.type === 'error') reject(Error(data.message));
          };
          w.postMessage({ type: 'load', assets: s.assets });
        });
        if (session !== s) return;
        clearTimeout(s.loadTimeout);
        s.rejectWorker = null;
        s.worker.onmessage = ({ data }) => {
          if (data.type === 'hands') dispatchHands(s, data.landmarks, data.labels);
          else if (data.type === 'error') runtimeFailure(s);
        };
        s.worker.onerror = () => runtimeFailure(s);
        return;
      } catch (error) {
        clearTimeout(s.loadTimeout);
        s.worker?.terminate();
        s.worker = null;
        s.rejectWorker = null;
        if (session !== s) throw error;
      }
    }
    s.loadTimeout = setTimeout(() => {
      if (session === s && !s.ready) {
        stopCamera();
        message('手部识别初始化超时，可重新开启摄像头。');
      }
    }, 45000);
    const tracker = await s.createTracker(s.assets);
    if (session !== s) {
      tracker.close();
      return;
    }
    s.tracker = tracker;
  }
  async function runtimeFailure(s) {
    if (s !== session) return;
    clearTimeout(s.inferenceTimeout);
    if (!s.worker) {
      stopCamera();
      message('当前设备无法继续识别，请重新开启摄像头。');
      return;
    }
    s.worker.terminate();
    s.worker = null;
    s.busy = true;
    try {
      const tracker = await s.createTracker(s.assets);
      if (s !== session) {
        tracker.close();
        return;
      }
      s.tracker = tracker;
      s.busy = false;
    } catch {
      if (s === session) {
        stopCamera();
        message('手势识别暂时不可用，请检查设备或浏览器设置。');
      }
    }
  }
  async function capture(s, time) {
    if (
      !s.ready ||
      s.busy ||
      video.readyState < 2 ||
      video.currentTime === s.videoTime ||
      time - s.lastTime <
        Math.max(
          s.worker ? 50 : 82,
          Math.min(220, s.cost * (s.worker ? 1.3 : 2.5)),
          s.renderInterval || 0,
        )
    )
      return;
    s.busy = true;
    s.sent = performance.now();
    s.lastTime = time;
    s.videoTime = video.currentTime;
    try {
      if (s.worker) {
        const frame = await createImageBitmap(video);
        if (s !== session || !s.worker) {
          frame.close();
          return;
        }
        s.worker.postMessage({ frame, time }, [frame]);
        s.inferenceTimeout = setTimeout(() => runtimeFailure(s), 8000);
      } else {
        const result = s.tracker.detectForVideo(video, time);
        dispatchHands(
          s,
          result.landmarks,
          result.handedness?.map((h) => h[0]?.categoryName),
        );
      }
    } catch {
      if (s === session) runtimeFailure(s);
    }
  }
  async function toggle() {
    if (session) {
      stopCamera();
      message('');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      message('此浏览器无法调用摄像头，请检查设备或浏览器设置。');
      return;
    }
    const s = (session = {
      controller: new AbortController(),
      ready: false,
      busy: false,
      cost: 30,
      lastTime: 0,
      videoTime: -1,
    });
    cameraUI();
    message('请允许使用前置摄像头。', 0);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 24, max: 30 },
        },
      });
      if (session !== s) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      s.stream = stream;
      video.srcObject = stream;
      stream.getVideoTracks()[0].addEventListener(
        'ended',
        () => {
          if (s === session) {
            stopCamera();
            message('摄像头已断开。');
          }
        },
        { once: true },
      );
      message('正在准备手部识别资源…', 0);
      const { prepareTracker, createTracker } = await import('./tracker-assets.js');
      if (session !== s) return;
      let received = 0,
        lastUpdate = 0;
      const phases = {};
      function report(force = false) {
        if (session !== s || (!force && performance.now() - lastUpdate < 240)) return;
        lastUpdate = performance.now();
        const detail = Object.entries(phases)
          .map(([name, phase]) => name + ' ' + phase)
          .join(' · ');
        message(detail + (received ? ' · ' + (received / 1000000).toFixed(1) + ' MB' : ''), 0);
      }
      const [assets] = await Promise.all([
        recentAssets ||
          prepareTracker(
            s.controller.signal,
            (bytes) => {
              received += bytes;
              report();
            },
            (name, phase) => {
              phases[name] = phase;
              report(true);
            },
          ),
        video.play(),
      ]);
      if (session !== s) return;
      s.assets = assets;
      s.createTracker = createTracker;
      // A quick off/on reuses only the verified model and runtime, never frames.
      recentAssets = assets;
      clearTimeout(releaseAssets);
      releaseAssets = setTimeout(forgetAssets, 90000);
      message('正在初始化手部识别…', 0);
      const initStart = performance.now();
      await loadRecognition(s);
      if (s !== session) return;
      performance.clearMeasures('stardust:initialize');
      performance.measure('stardust:initialize', { start: initStart });
      clearTimeout(s.loadTimeout);
      s.ready = true;
      cameraUI();
      message('正在识别第一帧…', 0);
    } catch (e) {
      if (session !== s) return;
      stopCamera();
      const tip = {
        NotAllowedError: '未获得摄像头权限，可在浏览器中允许后重试。',
        NotFoundError: '未找到摄像头，请检查设备或浏览器设置。',
        NotReadableError: '摄像头正被占用，请关闭占用它的应用后重试。',
      };
      message(tip[e.name] || '手部识别未能启动，请检查网络和浏览器版本。');
    }
  }

  function dispose() {
    stopCamera();
    forgetAssets();
  }
  addEventListener('pagehide', dispose);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (session) message('');
      dispose();
    }
  });
  return {
    toggle,
    stop: stopCamera,
    tick(time) {
      if (session?.ready) capture(session, time);
    },
    setRenderInterval(ms) {
      if (session) session.renderInterval = ms;
    },
  };
}
