// Image to 3D Studio 3D Viewer — Created by Arpit (https://github.com/arpitdev99)
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const LIGHT_PRESETS = {
  studio: { key: [0xffffff, 2.2], fill: [0xdbeafe, 0.9], rim: [0xfde68a, 1.0], hemi: [0xf8fafc, 0x1e2430, 0.4], bg: 0x0c0f14 },
  warm:   { key: [0xffd8a8, 2.6], fill: [0xfed7aa, 0.85], rim: [0xf59e0b, 1.2], hemi: [0xfff7ed, 0x2b1d12, 0.45], bg: 0x120f0b },
  cool:   { key: [0xe0f2fe, 2.4], fill: [0x93c5fd, 1.15], rim: [0x38bdf8, 1.1], hemi: [0xf0f9ff, 0x0f172a, 0.45], bg: 0x090d14 },
  flat:   { key: [0xffffff, 0.45], fill: [0xffffff, 0.45], rim: [0xffffff, 0.35], hemi: [0xffffff, 0xffffff, 1.25], bg: 0x161b24 },
};

const CAM_DIRS = {
  front: new THREE.Vector3(0, 0.08, 1),
  back: new THREE.Vector3(0, 0.08, -1),
  left: new THREE.Vector3(-1, 0.08, 0),
  right: new THREE.Vector3(1, 0.08, 0),
  top: new THREE.Vector3(0, 1, 0.001),
  reset: new THREE.Vector3(0.55, 0.32, 0.92),
};

export function createViewer({ mountEl, statusEl, hudEl }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.shadowMap.enabled = false;
  mountEl.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(LIGHT_PRESETS.studio.bg);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const envTex = pmrem.fromScene(envScene, 0.04).texture;
  scene.environment = envTex;
  envScene.dispose();
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 200);
  camera.position.set(1.8, 1.35, 2.5);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;

  const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(3.5, 5, 4);
  const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.9);
  fillLight.position.set(-4, 2, 2);
  const rimLight = new THREE.DirectionalLight(0xfde68a, 1.0);
  rimLight.position.set(0, 3.5, -4.5);
  const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x1e2430, 0.4);
  scene.add(keyLight, keyLight.target, fillLight, rimLight, hemiLight);

  const grid = new THREE.GridHelper(6, 24, 0x3b4454, 0x1e2430);
  scene.add(grid);

  const clayMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.72, metalness: 0.05 });
  const normalMat = new THREE.MeshNormalMaterial();
  const origMats = new WeakMap();
  let wireMats = new WeakMap();
  const clonedWireList = new Set();
  const loader = new GLTFLoader();

  let root = null;
  let center = new THREE.Vector3(0, 0.6, 0);
  let radius = 1;
  let spinning = false;
  let needsRender = true;
  let active = true;
  let disposed = false;
  let contextLost = false;
  let loadSeq = 0;
  let stem = "model";

  function moveCamera(dirKey) {
    const dir = CAM_DIRS[dirKey] || CAM_DIRS.reset;
    camera.position.copy(center).addScaledVector(dir.clone().normalize(), Math.max(radius * 2.55, 0.8));
    controls.target.copy(center);
    controls.update();
    needsRender = true;
  }

  function resize() {
    if (disposed) return;
    const w = mountEl.clientWidth;
    const h = mountEl.clientHeight;
    if (w > 0 && h > 0) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      needsRender = true;
    }
  }

  function clearClonedWireMats() {
    for (const m of clonedWireList) {
      m.dispose?.();
    }
    clonedWireList.clear();
    wireMats = new WeakMap();
  }

  function disposeObject(obj) {
    clearClonedWireMats();
    if (!obj) return;
    const disposedTex = new Set();
    const disposedMat = new Set();
    obj.traverse((node) => {
      if (!node.isMesh) return;
      node.geometry?.dispose?.();
      const orig = origMats.get(node);
      const list = Array.isArray(orig) ? orig : orig ? [orig] : [];
      for (const m of list) {
        if (!m || disposedMat.has(m)) continue;
        disposedMat.add(m);
        for (const v of Object.values(m)) {
          if (v && v.isTexture && !disposedTex.has(v)) {
            disposedTex.add(v);
            v.dispose();
          }
        }
        m.dispose?.();
      }
    });
  }

  function showStatus(msg) {
    if (!msg) {
      statusEl.hidden = true;
      statusEl.textContent = "";
      return;
    }
    statusEl.textContent = msg;
    statusEl.hidden = false;
  }

  function loadBuffer(arrayBuffer, meta = {}) {
    if (disposed) return;
    const seq = ++loadSeq;
    stem = meta.stem || "model";
    if (!arrayBuffer || !(arrayBuffer instanceof ArrayBuffer) || arrayBuffer.byteLength < 12) {
      showStatus("This 3D file is empty or incomplete.");
      return;
    }
    const isGlbHint = !meta.filename || /\.glb$/i.test(meta.filename);
    if (isGlbHint) {
      const magic = new DataView(arrayBuffer, 0, 4).getUint32(0, true);
      if (magic !== 0x46546c67) {
        showStatus("Invalid .GLB file header. Try downloading the file again.");
        return;
      }
    }
    showStatus("Parsing 3D model...");
    try {
      loader.parse(
        arrayBuffer,
        "",
        (gltf) => {
          if (disposed || seq !== loadSeq) return;
          if (root) {
            scene.remove(root);
            disposeObject(root);
          }
          root = gltf.scene;
          let tris = 0;
          root.traverse((obj) => {
            if (!obj.isMesh) return;
            origMats.set(obj, obj.material);
            tris += obj.geometry.index
              ? obj.geometry.index.count / 3
              : (obj.geometry.attributes.position?.count || 0) / 3;
          });
          scene.add(root);
          const box = new THREE.Box3().setFromObject(root);
          if (box.isEmpty()) {
            center.set(0, 0.5, 0);
            radius = 1;
          } else {
            const sphere = new THREE.Sphere();
            box.getCenter(center);
            box.getBoundingSphere(sphere);
            radius = Math.max(sphere.radius, 0.25);
          }
          moveCamera("reset");
          showStatus("");
          hudEl.textContent = `${stem} · ${Math.round(tris).toLocaleString()} tris`;
          needsRender = true;
        },
        (err) => {
          if (disposed || seq !== loadSeq) return;
          console.error("GLB parse error:", err);
          showStatus("Could not parse this 3D file. Try another .GLB.");
        },
      );
    } catch (err) {
      if (disposed || seq !== loadSeq) return;
      console.error("GLB load exception:", err);
      showStatus("Could not load this 3D file. It may be corrupted.");
    }
  }

  function setMode(mode) {
    if (!root) return;
    root.traverse((obj) => {
      if (!obj.isMesh) return;
      const base = origMats.get(obj);
      if (!base) return;
      if (mode === "pbr") {
        obj.material = base;
      } else if (mode === "wire") {
        let cloned = wireMats.get(obj);
        if (!cloned) {
          cloned = Array.isArray(base)
            ? base.map((m) => { const c = m.clone(); c.wireframe = true; clonedWireList.add(c); return c; })
            : (() => { const c = base.clone(); c.wireframe = true; clonedWireList.add(c); return c; })();
          wireMats.set(obj, cloned);
        }
        obj.material = cloned;
      } else if (mode === "clay") {
        obj.material = clayMat;
      } else {
        obj.material = normalMat;
      }
    });
    needsRender = true;
  }

  function setLight(presetName) {
    const p = LIGHT_PRESETS[presetName] || LIGHT_PRESETS.studio;
    keyLight.color.setHex(p.key[0]);
    keyLight.intensity = p.key[1];
    fillLight.color.setHex(p.fill[0]);
    fillLight.intensity = p.fill[1];
    rimLight.color.setHex(p.rim[0]);
    rimLight.intensity = p.rim[1];
    hemiLight.color.setHex(p.hemi[0]);
    hemiLight.groundColor.setHex(p.hemi[1]);
    hemiLight.intensity = p.hemi[2];
    scene.background.setHex(p.bg);
    needsRender = true;
  }

  function setSpin(on) {
    spinning = Boolean(on);
    needsRender = true;
  }

  function setGrid(on) {
    grid.visible = Boolean(on);
    needsRender = true;
  }

  function screenshot() {
    if (disposed || contextLost) return;
    renderer.render(scene, camera);
    const a = document.createElement("a");
    a.href = renderer.domElement.toDataURL("image/png");
    a.download = `${stem}.png`;
    a.click();
  }

  function renderFrame() {
    if (disposed || !active || contextLost) return;
    if (spinning && root) {
      root.rotation.y += 0.012;
      needsRender = true;
    }
    const moved = controls.update();
    if (needsRender || moved) {
      needsRender = false;
      renderer.render(scene, camera);
    }
  }

  function syncLoop() {
    if (disposed) return;
    const shouldRun = active && !contextLost && document.visibilityState === "visible";
    renderer.setAnimationLoop(shouldRun ? renderFrame : null);
    if (shouldRun) needsRender = true;
  }

  function setActive(on) {
    active = Boolean(on);
    syncLoop();
  }

  const onVisibility = () => syncLoop();
  const onControlsChange = () => { needsRender = true; };
  const onContextLost = (e) => {
    e.preventDefault();
    contextLost = true;
    syncLoop();
    showStatus("3D graphics context paused. Waiting to restore...");
  };
  const onContextRestored = () => {
    contextLost = false;
    showStatus("");
    needsRender = true;
    syncLoop();
  };

  document.addEventListener("visibilitychange", onVisibility);
  controls.addEventListener("change", onControlsChange);
  renderer.domElement.addEventListener("webglcontextlost", onContextLost);
  renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

  const ro = new ResizeObserver(resize);
  ro.observe(mountEl);
  resize();
  syncLoop();

  function dispose() {
    disposed = true;
    loadSeq++;
    renderer.setAnimationLoop(null);
    document.removeEventListener("visibilitychange", onVisibility);
    controls.removeEventListener("change", onControlsChange);
    renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
    renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);
    ro.disconnect();
    controls.dispose();
    disposeObject(root);
    grid.geometry?.dispose?.();
    if (Array.isArray(grid.material)) grid.material.forEach((m) => m.dispose?.());
    else grid.material?.dispose?.();
    clayMat.dispose();
    normalMat.dispose();
    envTex.dispose();
    renderer.renderLists?.dispose?.();
    renderer.dispose();
    renderer.domElement?.remove?.();
  }

  return { loadBuffer, moveCamera, setMode, setLight, setSpin, setGrid, screenshot, resize, setActive, dispose };
}
