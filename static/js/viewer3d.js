/* WinG-HMR Studio Interactive 3D Viewer (Three.js)
 * Renders compact gzipped int16-delta SMPL tracks at 30 FPS with studio lighting,
 * soft ground shadows, damped orbit controls, camera presets, and synced PiP input video.
 */
import * as THREE from 'https://esm.sh/three@0.170.0';
import { OrbitControls } from 'https://esm.sh/three@0.170.0/examples/jsm/controls/OrbitControls.js';

const SCENES = {
  pool: {
    meta: 'static/3d/pool.json',
    bin: 'static/3d/pool.bin.gz',
    video: 'static/videos/pool_input.mp4',
  },
};

const CAMERA_PRESETS = {
  elevated: { pos: [2.4, 2.3, 5.8], target: [0, 0.9, 0] },
  front: { pos: [0.0, 1.35, 6.2], target: [0, 0.95, 0] },
  side: { pos: [5.8, 1.6, 1.8], target: [0, 0.9, 0] },
  top: { pos: [0.0, 7.2, 2.2], target: [0, 0.5, 0] },
};

// Soft, distinct matte pastel palette (sRGB -> linear via Three.js)
const MATTE_PALETTE = [
  '#9b8ec4', // Soft Lavender
  '#d99694', // Dusty Coral
  '#d9b982', // Warm Sand
  '#7ca6c9', // Muted Sky Blue
  '#82b89a', // Soft Sage
  '#7ab5b8', // Soft Teal
  '#cc95b0', // Dusty Mauve
  '#a3b386', // Muted Olive
  '#d4a085', // Soft Terracotta
  '#8a9cd1', // Periwinkle
];

async function decompressGzip(arrayBuffer) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser does not support DecompressionStream(gzip)');
  }
  const ds = new DecompressionStream('gzip');
  const stream = new Response(arrayBuffer).body.pipeThrough(ds);
  return await new Response(stream).arrayBuffer();
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

async function initHeroViewer3D() {
  const root = document.getElementById('hero-viewer-3d');
  if (!root) return;

  const canvasHost = root.querySelector('.v3d-canvas-host');
  const loadingEl = root.querySelector('.v3d-loading');
  const hintEl = root.querySelector('.v3d-hint');
  const pipWrap = root.querySelector('.v3d-pip');
  const pipVideo = root.querySelector('.v3d-pip video');
  const playBtn = root.querySelector('[data-v3d="play"]');
  const scrubber = root.querySelector('[data-v3d="scrubber"]');
  const timeEl = root.querySelector('[data-v3d="time"]');
  const speedBtn = root.querySelector('[data-v3d="speed"]');
  const presetBtns = Array.from(root.querySelectorAll('[data-v3d-cam]'));

  // Renderer
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  canvasHost.appendChild(renderer.domElement);

  // Scene & Studio Backdrop
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xffffff);
  scene.fog = new THREE.Fog(0xffffff, 11.5, 22);

  // Camera & Controls
  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 60);
  camera.position.set(...CAMERA_PRESETS.elevated.pos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.target.set(...CAMERA_PRESETS.elevated.target);
  controls.minDistance = 2.0;
  controls.maxDistance = 15.0;
  controls.maxPolarAngle = Math.PI / 2 - 0.025;
  controls.update();

  // Hide orbit hint after first user interaction
  let hintDismissed = false;
  controls.addEventListener('start', () => {
    if (!hintDismissed && hintEl) {
      hintDismissed = true;
      hintEl.classList.add('hidden');
    }
    camAnim = null;
  });

  // Studio 3-point lighting (balanced for velvety matte materials without bleaching)
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0xdbe4ef, 0.85);
  hemiLight.position.set(0, 12, 0);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfffdf9, 1.2);
  keyLight.position.set(4.5, 8.5, 5.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 24;
  const d = 5.5;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.radius = 3.5;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xeef5ff, 0.55);
  fillLight.position.set(-6.0, 4.0, 3.0);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xffffff, 0.4);
  rimLight.position.set(0.0, 5.0, -6.5);
  scene.add(rimLight);

  // Subtle studio ground plane (shadow receiver) + crisp light grid
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 36),
    new THREE.ShadowMaterial({ opacity: 0.16 })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.0;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);

  const grid = new THREE.GridHelper(22, 22, 0xcbd5e1, 0xe2e8f0);
  grid.position.y = 0.001;
  grid.material.transparent = true;
  grid.material.opacity = 0.65;
  scene.add(grid);

  // Resize observer
  const resize = () => {
    const w = canvasHost.clientWidth || 960;
    const h = canvasHost.clientHeight || 540;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvasHost);

  // Smooth camera preset transition
  let camAnim = null;
  const moveCameraTo = (presetKey) => {
    const p = CAMERA_PRESETS[presetKey];
    if (!p) return;
    camAnim = {
      t: 0,
      dur: 0.55,
      fromPos: camera.position.clone(),
      toPos: new THREE.Vector3(...p.pos),
      fromTgt: controls.target.clone(),
      toTgt: new THREE.Vector3(...p.target),
    };
    presetBtns.forEach((b) =>
      b.classList.toggle('active', b.getAttribute('data-v3d-cam') === presetKey)
    );
  };
  presetBtns.forEach((b) =>
    b.addEventListener('click', () => moveCameraTo(b.getAttribute('data-v3d-cam')))
  );

  // Playback state
  let meta = null;
  let allPos = null; // Int16Array decoded to cumulative Int16 positions: P * L * V * 3
  let meshes = [];
  let isPlaying = true;
  let speed = 1.0;
  let curTime = 0;
  let lastFrameIdx = -1;

  const updatePlayIcon = () => {
    if (!playBtn) return;
    playBtn.innerHTML = isPlaying
      ? '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
    playBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
  };

  const applyFrame = (frameIdx) => {
    if (!meta || !allPos || frameIdx === lastFrameIdx) return;
    lastFrameIdx = frameIdx;
    const { P, L, V, scale } = meta;
    const invScale = 1.0 / scale;
    const strideFrame = V * 3;
    const stridePerson = L * strideFrame;

    for (let p = 0; p < P; p++) {
      const geo = meshes[p].geometry;
      const posAttr = geo.getAttribute('position');
      const arr = posAttr.array;
      const base = p * stridePerson + frameIdx * strideFrame;
      for (let i = 0; i < strideFrame; i++) {
        arr[i] = allPos[base + i] * invScale;
      }
      posAttr.needsUpdate = true;
      geo.computeVertexNormals();
    }
  };

  const syncVideo = (force = false) => {
    if (!pipVideo || !meta || pipVideo.readyState < 1) return;
    const dur = (meta.L - 1) / meta.fps;
    const target = Math.min(Math.max(curTime, 0), dur);
    if (force || Math.abs(pipVideo.currentTime - target) > 0.14) {
      pipVideo.currentTime = target;
    }
    if (isPlaying && pipVideo.paused) {
      pipVideo.playbackRate = speed;
      pipVideo.play().catch(() => {});
    } else if (!isPlaying && !pipVideo.paused) {
      pipVideo.pause();
    }
  };

  if (playBtn) {
    playBtn.addEventListener('click', () => {
      isPlaying = !isPlaying;
      updatePlayIcon();
      syncVideo(true);
    });
  }

  if (speedBtn) {
    speedBtn.addEventListener('click', () => {
      speed = speed === 1.0 ? 0.5 : 1.0;
      speedBtn.textContent = `${speed}\u00d7`;
      if (pipVideo) pipVideo.playbackRate = speed;
    });
  }

  if (scrubber) {
    scrubber.addEventListener('input', () => {
      if (!meta) return;
      const f = parseInt(scrubber.value, 10);
      curTime = f / meta.fps;
      applyFrame(f);
      syncVideo(true);
      if (timeEl) {
        const dur = (meta.L - 1) / meta.fps;
        timeEl.textContent = `${formatTime(curTime)} / ${formatTime(dur)}`;
      }
    });
  }

  // Load scene data
  async function loadScene(key) {
    const cfg = SCENES[key];
    if (!cfg) return;
    if (loadingEl) loadingEl.classList.remove('hidden');

    try {
      const [metaResp, binResp] = await Promise.all([
        fetch(cfg.meta),
        fetch(cfg.bin),
      ]);
      if (!metaResp.ok || !binResp.ok) {
        throw new Error('Failed to fetch 3D track assets');
      }
      meta = await metaResp.json();
      const gzBuf = await binResp.arrayBuffer();
      const rawBuf = await decompressGzip(gzBuf);

      const { P, L, V, F, colors } = meta;
      const facesBytes = F * 3 * 2;
      const faces = new Uint16Array(rawBuf, 0, F * 3);
      const deltas = new Int16Array(rawBuf, facesBytes, P * L * V * 3);

      // Reconstruct cumulative int16 positions in place (fast: ~15 ms)
      const strideFrame = V * 3;
      const stridePerson = L * strideFrame;
      for (let p = 0; p < P; p++) {
        const pOff = p * stridePerson;
        for (let l = 1; l < L; l++) {
          const cur = pOff + l * strideFrame;
          const prev = cur - strideFrame;
          for (let i = 0; i < strideFrame; i++) {
            deltas[cur + i] = deltas[prev + i] + deltas[cur + i];
          }
        }
      }
      allPos = deltas;

      // Clear previous meshes
      meshes.forEach((m) => {
        scene.remove(m);
        m.geometry.dispose();
        m.material.dispose();
      });
      meshes = [];

      const indexAttr = new THREE.BufferAttribute(new Uint16Array(faces), 1);

      for (let p = 0; p < P; p++) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(V * 3), 3));
        geo.setIndex(indexAttr);

        const hex = MATTE_PALETTE[p % MATTE_PALETTE.length];
        const mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(hex),
          roughness: 0.78,
          metalness: 0.0,
        });

        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);
        meshes.push(mesh);
      }

      if (scrubber) {
        scrubber.max = String(L - 1);
        scrubber.value = '0';
      }

      if (pipVideo) {
        pipVideo.src = cfg.video;
        pipVideo.load();
      }

      curTime = 0;
      lastFrameIdx = -1;
      applyFrame(0);
      updatePlayIcon();
      syncVideo(true);

      if (loadingEl) loadingEl.classList.add('hidden');
    } catch (err) {
      console.error('Hero 3D Viewer error:', err);
      if (loadingEl) {
        loadingEl.innerHTML =
          '<span>3D preview requires HTTP(S) (e.g. <code>python3 -m http.server 8765 --directory webpage</code>).</span>';
      }
    }
  }

  // Render loop
  let prevNow = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - prevNow) / 1000, 0.1);
    prevNow = now;

    if (camAnim) {
      camAnim.t += dt / camAnim.dur;
      const k = Math.min(camAnim.t, 1);
      const ease = 1 - Math.pow(1 - k, 3);
      camera.position.lerpVectors(camAnim.fromPos, camAnim.toPos, ease);
      controls.target.lerpVectors(camAnim.fromTgt, camAnim.toTgt, ease);
      if (k >= 1) camAnim = null;
    }

    if (meta && allPos && isPlaying) {
      const dur = (meta.L - 1) / meta.fps;
      curTime += dt * speed;
      if (curTime > dur) {
        curTime = curTime % dur;
        syncVideo(true);
      }
      const frameIdx = Math.min(Math.floor(curTime * meta.fps), meta.L - 1);
      applyFrame(frameIdx);

      if (scrubber) scrubber.value = String(frameIdx);
      if (timeEl) timeEl.textContent = `${formatTime(curTime)} / ${formatTime(dur)}`;
      syncVideo(false);
    }

    controls.update();
    renderer.render(scene, camera);
  }

  requestAnimationFrame(animate);
  await loadScene('pool');
}

/* ============================================================================
 * Linked 3-Way Interactive 3D Comparison Viewers (WinG-HMR vs GVHMR vs Multi-HMR)
 * ============================================================================ */
const COMP_SCENES = {
  doncic: {
    presets: {
      elevated: { pos: [-0.98, 5.71, 14.16], target: [0.0, 0.9, 0.0] },
      front: { pos: [0.0, 1.8, 12.5], target: [0, 0.9, 0] },
      side: { pos: [11.5, 2.4, 2.2], target: [0, 0.9, 0] },
      top: { pos: [0.0, 14.0, 2.5], target: [0, 0.5, 0] },
    },
    gridSize: 28,
    shadowExtent: 9.0,
    methods: {
      ours: { meta: 'static/3d/doncic_ours.json', bin: 'static/3d/doncic_ours.bin.gz' },
      gv: { meta: 'static/3d/doncic_gv.json', bin: 'static/3d/doncic_gv.bin.gz' },
      mhr: { meta: 'static/3d/doncic_mhr.json', bin: 'static/3d/doncic_mhr.bin.gz' },
    },
  },
  workers: {
    presets: {
      elevated: { pos: [2.8, 2.6, 6.8], target: [0, 0.9, 0] },
      front: { pos: [0.0, 1.5, 7.2], target: [0, 0.9, 0] },
      side: { pos: [7.0, 1.8, 1.8], target: [0, 0.9, 0] },
      top: { pos: [0.0, 9.0, 2.2], target: [0, 0.5, 0] },
    },
    gridSize: 24,
    shadowExtent: 7.0,
    methods: {
      ours: { meta: 'static/3d/workers_ours.json', bin: 'static/3d/workers_ours.bin.gz' },
      gv: { meta: 'static/3d/workers_gv.json', bin: 'static/3d/workers_gv.bin.gz' },
      mhr: { meta: 'static/3d/workers_mhr.json', bin: 'static/3d/workers_mhr.bin.gz' },
    },
  },
};

function createComparisonPane(stageEl, sceneCfg) {
  const canvasHost = stageEl.querySelector('.comp-v3d-canvas');
  const loadingEl = stageEl.querySelector('.comp-v3d-loading');

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  canvasHost.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xffffff);
  scene.fog = new THREE.Fog(0xffffff, 22, 65);

  const initPreset = sceneCfg.presets.elevated;
  const camera = new THREE.PerspectiveCamera(38, 4 / 3, 0.1, 180);
  camera.position.set(...initPreset.pos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.target.set(...initPreset.target);
  controls.minDistance = 2.0;
  controls.maxDistance = 32.0;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.update();

  // Studio 3-point lighting matching hero viewer
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0xdbe4ef, 0.85);
  hemiLight.position.set(0, 14, 0);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfffdf9, 1.2);
  keyLight.position.set(5.5, 10.5, 6.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 36;
  const d = sceneCfg.shadowExtent || 8.0;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.radius = 3.0;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xeef5ff, 0.55);
  fillLight.position.set(-7.0, 5.0, 3.5);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xffffff, 0.4);
  rimLight.position.set(0.0, 6.0, -8.0);
  scene.add(rimLight);

  // Studio ground plane + crisp light grid
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(56, 56),
    new THREE.ShadowMaterial({ opacity: 0.15 })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.0;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);

  const gridSize = sceneCfg.gridSize || 26;
  const grid = new THREE.GridHelper(gridSize, gridSize, 0xcbd5e1, 0xe2e8f0);
  grid.position.y = 0.001;
  grid.material.transparent = true;
  grid.material.opacity = 0.6;
  scene.add(grid);

  const resize = () => {
    const w = canvasHost.clientWidth;
    const h = canvasHost.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvasHost);

  let meta = null;
  let allPos = null;
  let meshes = [];
  let lastFrameIdx = -1;

  const applyFrame = (frameIdx) => {
    if (!meta || !allPos || frameIdx === lastFrameIdx) return;
    lastFrameIdx = frameIdx;
    const { P, L, V, scale, visible } = meta;
    const invScale = 1.0 / scale;
    const strideFrame = V * 3;
    const stridePerson = L * strideFrame;

    for (let p = 0; p < P; p++) {
      const isVis = !visible || Boolean(visible[p][frameIdx]);
      meshes[p].visible = isVis;
      if (!isVis) continue;

      const geo = meshes[p].geometry;
      const posAttr = geo.getAttribute('position');
      const arr = posAttr.array;
      const base = p * stridePerson + frameIdx * strideFrame;
      for (let i = 0; i < strideFrame; i++) {
        arr[i] = allPos[base + i] * invScale;
      }
      posAttr.needsUpdate = true;
      geo.computeVertexNormals();
    }
  };

  async function loadTrack(cfg) {
    try {
      const [metaResp, binResp] = await Promise.all([fetch(cfg.meta), fetch(cfg.bin)]);
      if (!metaResp.ok || !binResp.ok) {
        throw new Error(`Failed to fetch ${cfg.bin}`);
      }
      meta = await metaResp.json();
      const gzBuf = await binResp.arrayBuffer();
      const rawBuf = await decompressGzip(gzBuf);

      const { P, L, V, F } = meta;
      const facesBytes = F * 3 * 2;
      const faces = new Uint16Array(rawBuf, 0, F * 3);
      const deltas = new Int16Array(rawBuf, facesBytes, P * L * V * 3);

      const strideFrame = V * 3;
      const stridePerson = L * strideFrame;
      for (let p = 0; p < P; p++) {
        const pOff = p * stridePerson;
        for (let l = 1; l < L; l++) {
          const cur = pOff + l * strideFrame;
          const prev = cur - strideFrame;
          for (let i = 0; i < strideFrame; i++) {
            deltas[cur + i] = deltas[prev + i] + deltas[cur + i];
          }
        }
      }
      allPos = deltas;

      const indexAttr = new THREE.BufferAttribute(new Uint16Array(faces), 1);
      for (let p = 0; p < P; p++) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(V * 3), 3));
        geo.setIndex(indexAttr);

        const hex = MATTE_PALETTE[p % MATTE_PALETTE.length];
        const mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(hex),
          roughness: 0.78,
          metalness: 0.0,
        });

        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);
        meshes.push(mesh);
      }

      lastFrameIdx = -1;
      applyFrame(0);
      if (loadingEl) loadingEl.classList.add('hidden');
    } catch (err) {
      console.error('Comparison 3D error:', err);
      if (loadingEl) loadingEl.innerHTML = '<span>Failed to load 3D</span>';
    }
  }

  return {
    camera,
    controls,
    resize,
    loadTrack,
    setTime(sec) {
      if (!meta || !allPos) return;
      const f = Math.min(Math.max(Math.floor((sec || 0) * meta.fps), 0), meta.L - 1);
      applyFrame(f);
    },
    render() {
      controls.update();
      renderer.render(scene, camera);
    },
  };
}

function initComparisonViewers3D() {
  document.querySelectorAll('.comparison-grid[data-comp-scene]').forEach((gridEl) => {
    const sceneKey = gridEl.getAttribute('data-comp-scene');
    const sceneCfg = COMP_SCENES[sceneKey];
    const wrapper = gridEl.closest('.sync-comparison-wrapper');
    if (!sceneCfg || !wrapper) return;

    const masterVideo = wrapper.querySelector('video.pip-overlay') || wrapper.querySelector('video');
    const camBtns = Array.from(wrapper.querySelectorAll('[data-comp-cam]'));
    const hintEl = gridEl.querySelector('.comp-v3d-hint');

    let initialized = false;
    let panes = [];
    let camAnim = null;
    let isSyncingCam = false;

    const initGroup = () => {
      if (initialized) return;
      initialized = true;

      const stageEls = Array.from(gridEl.querySelectorAll('.comp-v3d-stage[data-comp-method]'));
      panes = stageEls.map((stageEl) => {
        const methodKey = stageEl.getAttribute('data-comp-method');
        const pane = createComparisonPane(stageEl, sceneCfg);
        pane.loadTrack(sceneCfg.methods[methodKey]);
        return pane;
      });

      // Link OrbitControls across all 3 panes
      panes.forEach((src) => {
        src.controls.addEventListener('start', () => {
          camAnim = null;
          if (hintEl) hintEl.classList.add('hidden');
        });
        src.controls.addEventListener('change', () => {
          if (isSyncingCam) return;
          isSyncingCam = true;
          panes.forEach((dst) => {
            if (dst === src) return;
            dst.camera.position.copy(src.camera.position);
            dst.controls.target.copy(src.controls.target);
            dst.controls.update();
          });
          isSyncingCam = false;
        });
      });

      // Camera preset buttons animate all 3 panes together
      camBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const presetKey = btn.getAttribute('data-comp-cam');
          const p = sceneCfg.presets[presetKey];
          if (!p || !panes.length) return;
          camAnim = {
            t: 0,
            dur: 0.5,
            fromPos: panes[0].camera.position.clone(),
            toPos: new THREE.Vector3(...p.pos),
            fromTgt: panes[0].controls.target.clone(),
            toTgt: new THREE.Vector3(...p.target),
          };
          camBtns.forEach((b) => b.classList.toggle('active', b === btn));
        });
      });

      let prevNow = performance.now();
      const loop = (now) => {
        requestAnimationFrame(loop);
        const dt = Math.min((now - prevNow) / 1000, 0.1);
        prevNow = now;

        // Skip rendering while tab is hidden
        if (!wrapper.classList.contains('active')) return;

        if (camAnim && panes.length) {
          camAnim.t += dt / camAnim.dur;
          const k = Math.min(camAnim.t, 1);
          const ease = 1 - Math.pow(1 - k, 3);
          isSyncingCam = true;
          panes.forEach((pane) => {
            pane.camera.position.lerpVectors(camAnim.fromPos, camAnim.toPos, ease);
            pane.controls.target.lerpVectors(camAnim.fromTgt, camAnim.toTgt, ease);
          });
          isSyncingCam = false;
          if (k >= 1) camAnim = null;
        }

        const t = masterVideo ? masterVideo.currentTime : 0;
        for (let i = 0; i < panes.length; i++) {
          panes[i].setTime(t);
          panes[i].render();
        }
      };
      requestAnimationFrame(loop);
    };

    // Lazy-init: Basketball when scrolled near viewport; Dance when its tab becomes active
    if (wrapper.classList.contains('active')) {
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            io.disconnect();
            initGroup();
          }
        },
        { rootMargin: '350px 0px' }
      );
      io.observe(wrapper);
    }

    // Also watch tab activation for Dance (or resize on re-activation)
    const mo = new MutationObserver(() => {
      if (wrapper.classList.contains('active')) {
        if (!initialized) {
          initGroup();
        } else {
          panes.forEach((p) => p.resize());
        }
      }
    });
    mo.observe(wrapper, { attributes: true, attributeFilter: ['class'] });
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initHeroViewer3D();
  initComparisonViewers3D();
});
