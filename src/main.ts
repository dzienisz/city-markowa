import * as THREE from 'three';
import './style.css';
import { MarkowaData, ViewMode } from './types';
import { LightController } from './engine/light';
import { VillageSunMap } from './engine/sunMap';
import { skyFragment, skyVertex } from './engine/shaders';
import { TerrainEngine } from './engine/terrain';
import { BuildingsEngine, CollisionGrid } from './engine/buildings';
import { TreesEngine } from './engine/trees';
import { RoadsAndWaterEngine } from './engine/roadsAndWater';
import { LandmarksEngine } from './engine/landmarks';
import { LocationResolver } from './engine/location';
import { OrbitCamera } from './engine/camera';
import { ExploreController } from './engine/explore';
import { BuildingInspector } from './engine/inspector';
import { SpatialSoundscape } from './audio/soundscape';
import { buildTours, TourTrail } from './ui/tours';
import { HudSystem } from './ui/hud';

function createRainSystem(count: number): {
  mesh: THREE.InstancedMesh;
  update: (dt: number, cx: number, cy: number, cz: number, active: boolean) => void;
} {
  const geom = new THREE.BoxGeometry(0.035, 1.35, 0.035);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xd0deea,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const mesh = new THREE.InstancedMesh(geom, mat, count);
  mesh.frustumCulled = false;
  mesh.visible = false;

  const ox = new Float32Array(count);
  const oy = new Float32Array(count);
  const oz = new Float32Array(count);
  const sp = new Float32Array(count);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < count; i++) {
    ox[i] = (Math.random() - 0.5) * 90;
    oy[i] = Math.random() * 44;
    oz[i] = (Math.random() - 0.5) * 90;
    sp[i] = 24 + Math.random() * 14;
  }

  let fade = 0;
  return {
    mesh,
    update(dt: number, cx: number, cy: number, cz: number, active: boolean) {
      fade += ((active ? 1 : 0) - fade) * Math.min(1, dt * 4);
      if (fade < 0.02) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      mat.opacity = 0.32 * fade;
      for (let i = 0; i < count; i++) {
        oy[i] -= sp[i] * dt;
        ox[i] += 2.2 * dt;
        if (oy[i] < -6) oy[i] += 48;
        if (ox[i] > 45) ox[i] -= 90;
        dummy.position.set(cx + ox[i], cy + oy[i], cz + oz[i]);
        dummy.rotation.set(0, 0, -0.09);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

async function fetchOptionalBinary(url: string): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

async function boot(): Promise<void> {
  const canvas = document.getElementById('world-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root') as HTMLElement | null;
  if (!canvas || !hudRoot) {
    throw new Error('Brakuje elementów #world-canvas lub #hud-root');
  }

  const isMobile = window.innerWidth <= 768 || /Mobi|Android/i.test(navigator.userAgent);

  // Parallel load of Markowa datasets
  const [dataRes, demBuf, lod2Buf, treesBuf] = await Promise.all([
    fetch('/data/markowa.json'),
    fetchOptionalBinary('/data/dem_markowa.bin'),
    fetchOptionalBinary('/data/lod2_mesh.bin'),
    fetchOptionalBinary('/data/trees_lidar.bin'),
  ]);
  if (!dataRes.ok) {
    throw new Error(`Nie udało się wczytać markowa.json (HTTP ${dataRes.status})`);
  }
  const data = (await dataRes.json()) as MarkowaData;

  // Renderer — unified OpenCities GLSL ShaderMaterial pipeline (no CSM, no MeshStandardMaterial!)
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isMobile,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2.0));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = false;

  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    45,
    window.innerWidth / window.innerHeight,
    0.5,
    12000
  );

  // Lighting & shared uniforms
  const light = new LightController();
  const uniforms = light.uniforms;

  // Dual static sun shadow maps (far village + near sliding focus)
  const sunMap = new VillageSunMap(renderer, uniforms, isMobile);

  // Procedural sky dome (pass shared uniforms directly so uSky/uMid/uHorizon/uDisc/uGlare/uNight/uStorm/uTime match COMMON_GLSL!)
  const skyGeom = new THREE.SphereGeometry(5500, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: skyVertex,
    fragmentShader: skyFragment,
    uniforms: uniforms,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const skyMesh = new THREE.Mesh(skyGeom, skyMat);
  skyMesh.frustumCulled = false;
  scene.add(skyMesh);

  // Calibrated Three.js lights specifically for MeshStandardMaterial explorer rigs & DW 881 traffic cars
  const rigHemi = new THREE.HemisphereLight(0xcce2ff, 0x5a5042, 1.35);
  scene.add(rigHemi);
  const rigSun = new THREE.DirectionalLight(0xfff1dc, 1.85);
  rigSun.position.copy(uniforms.uSun.value).multiplyScalar(120);
  scene.add(rigSun);

  // World engines
  const terrain = new TerrainEngine(data, uniforms, maxAnisotropy, isMobile, demBuf);
  scene.add(terrain.group);

  const roadsAndWater = new RoadsAndWaterEngine(data, terrain, uniforms);
  scene.add(roadsAndWater.group);

  // Shared collision grid so handcrafted landmarks register before buildings/trees apply exclusions
  const collision = new CollisionGrid();
  const landmarks = new LandmarksEngine(data, terrain, collision, uniforms);
  const buildings = new BuildingsEngine(data, terrain, uniforms, lod2Buf, landmarks.exclusions, collision);
  scene.add(buildings.group);

  const trees = new TreesEngine(data, terrain, uniforms, isMobile, treesBuf, landmarks.exclusions);
  scene.add(trees.shadowGroup);
  scene.add(trees.group);

  scene.add(landmarks.group);

  // Tours & golden waypoint trail
  const tours = buildTours(data);
  const tourTrail = new TourTrail(tours);
  scene.add(tourTrail.group);

  // Subtle instanced rain streaks
  const rain = createRainSystem(isMobile ? 450 : 950);
  scene.add(rain.mesh);

  // Location resolver, entity inspector & soundscape
  const locationResolver = new LocationResolver(data);
  const inspector = new BuildingInspector(data, terrain, locationResolver);
  scene.add(inspector.selectionGroup);

  const soundscape = new SpatialSoundscape(data.waterways || []);

  // Cameras & exploration controller (includes live DW 881 traffic!)
  const orbitCam = new OrbitCamera(camera, canvas, terrain);
  let activeMode: ViewMode = 'orbit';
  let worldEntered = false;
  let hud: HudSystem | null = null;

  const explore = new ExploreController(
    scene,
    camera,
    canvas,
    terrain,
    buildings.collision,
    roadsAndWater.mainRoads,
    uniforms,
    () => hud?.showBoundaryWarning()
  );

  // Framing the opening aerial vista between Kościół św. Doroty and Muzeum Rodziny Ulmów
  const churchLm = data.landmarks.find((l) => l.id === 'kosciol-sw-doroty');
  const museumLm = data.landmarks.find((l) => l.id === 'muzeum-ulmow');
  const openX = churchLm && museumLm ? (churchLm.x + museumLm.x) * 0.5 : churchLm?.x ?? 0;
  const openZ = churchLm && museumLm ? (churchLm.z + museumLm.z) * 0.5 : churchLm?.z ?? 0;

  orbitCam.flyTo(openX, openZ, 340, -0.68, 0.42, true);
  terrain.updateHdOrtho(openX, openZ);

  // Bake static village sun maps
  sunMap.setOccluders([buildings.group, landmarks.group]);
  light.settle(1 / 60, 0);
  sunMap.bakeFar(scene);
  sunMap.updateNear(scene, openX, terrain.getHeightAt(openX, openZ), openZ, true);

  light.setSunMovedHandler(() => {
    sunMap.bakeFar(scene);
    const fx = activeMode === 'orbit' ? orbitCam.target.x : explore.position.x;
    const fz = activeMode === 'orbit' ? orbitCam.target.z : explore.position.z;
    sunMap.updateNear(scene, fx, terrain.getHeightAt(fx, fz), fz, true);
  });

  // Switch between Aerial Orbit and Street/Fly exploration
  const setMode = (mode: ViewMode, focusX?: number, focusZ?: number): void => {
    const prevMode = activeMode;
    activeMode = mode;

    if (mode === 'orbit') {
      const fx = focusX ?? (prevMode !== 'orbit' ? explore.position.x : orbitCam.target.x);
      const fz = focusZ ?? (prevMode !== 'orbit' ? explore.position.z : orbitCam.target.z);
      explore.setMode('orbit', fx, fz);
      orbitCam.setEnabled(true);
      if (focusX !== undefined && focusZ !== undefined) {
        orbitCam.flyTo(fx, fz, 190, orbitCam.yaw, 0.46, false);
      } else if (prevMode !== 'orbit') {
        orbitCam.flyTo(fx, fz, Math.min(260, orbitCam.distance), orbitCam.yaw, 0.44, false);
      }
    } else {
      const fx = focusX ?? (prevMode === 'orbit' ? orbitCam.target.x : explore.position.x);
      const fz = focusZ ?? (prevMode === 'orbit' ? orbitCam.target.z : explore.position.z);
      orbitCam.setEnabled(false);
      explore.setMode(mode, fx, fz);
    }
    hud?.setActiveMode(mode);
  };

  // HUD
  hud = new HudSystem(
    hudRoot,
    data,
    {
      onEnterWorld: () => {
        worldEntered = true;
        soundscape.unlock();
        orbitCam.flyTo(openX, openZ, 285, -0.64, 0.40, false);
      },
      onSelectMode: (mode) => {
        soundscape.unlock();
        setMode(mode);
      },
      onToggleCamera: () => explore.toggleFirstPerson(),
      onCycleTime: () => {
        soundscape.unlock();
        const { time, preset } = light.cycleTime();
        return { time, label: preset.label, icon: preset.icon };
      },
      onCycleWeather: () => {
        soundscape.unlock();
        const { weather, preset } = light.cycleWeather();
        return { weather, label: preset.label, icon: preset.icon };
      },
      onToggleMute: () => {
        soundscape.unlock();
        return soundscape.toggleMute();
      },
      onFlyTo: (x, z, dist, yaw, pitch) => {
        soundscape.unlock();
        if (activeMode !== 'orbit') {
          activeMode = 'orbit';
          explore.setMode('orbit', x, z);
          orbitCam.setEnabled(true);
          hud?.setActiveMode('orbit');
        }
        orbitCam.flyTo(x, z, dist ?? 145, yaw, pitch, false);
      },
      onWalkTo: (x, z, targetX, targetZ) => {
        soundscape.unlock();
        const heading = Math.atan2(targetX - x, targetZ - z);
        if (activeMode !== 'walk') {
          activeMode = 'walk';
          orbitCam.setEnabled(false);
          explore.setMode('walk', x, z);
          hud?.setActiveMode('walk');
        }
        explore.teleportTo(x, z, heading);
      },
      onSetWaypoint: (x, z) => {
        landmarks.setWaypointCoords(x, z, terrain);
      },
      onModalStateChange: (isOpen) => {
        explore.setInputLocked(isOpen);
        orbitCam.setEnabled(!isOpen && activeMode === 'orbit');
      },
      onVirtualInput: (forward, right, ascend) => {
        explore.setVirtualInput(forward, right, ascend);
      },
      onStartTour: (tourId) => {
        soundscape.unlock();
        const tour = tourTrail.start(tourId, terrain);
        if (tour && tour.stops[0]) {
          const stop = tour.stops[0];
          setMode('orbit');
          orbitCam.flyTo(stop.x, stop.z, 150, -0.58, 0.44, false);
          landmarks.setWaypointCoords(stop.x, stop.z, terrain);
        }
      },
      onTourStopChange: (stopIdx) => {
        tourTrail.setStop(stopIdx, terrain);
      },
      onStopTour: () => {
        tourTrail.stop();
        landmarks.setWaypointCoords(null, null, terrain);
      },
      onClearSelection: () => {
        inspector.clearSelection();
      },
    },
    tours,
    trees.count
  );

  // Clean click-vs-drag entity picking (buildings, landmarks, terrain)
  let downX = 0;
  let downY = 0;
  let downTime = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    downX = e.clientX;
    downY = e.clientY;
    downTime = performance.now();
  });
  canvas.addEventListener('pointerup', (e) => {
    if (e.button !== 0 || !worldEntered) return;
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    const dt = performance.now() - downTime;
    if (moved < 5 && dt < 320) {
      const rect = canvas.getBoundingClientRect();
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const picked = inspector.pick(ndcX, ndcY, camera, [
        landmarks.group,
        buildings.group,
        terrain.mesh,
      ]);
      if (picked) {
        hud?.showInspectedEntity(picked);
      } else {
        inspector.clearSelection();
        hud?.hideInspectedEntity();
      }
    }
  });

  // Expose lightweight debug handle for automated inspection & Playwright audit
  (window as unknown as Record<string, unknown>).__markowa = {
    scene,
    camera,
    orbitCam,
    explore,
    light,
    terrain,
    inspector,
    hud,
    setMode,
    setTime: (t: 'sunrise' | 'noon' | 'afternoon' | 'sunset' | 'night', instant = true) => {
      light.setTime(t, instant);
      sunMap.bakeFar(scene);
      const fx = activeMode === 'orbit' ? orbitCam.target.x : explore.position.x;
      const fz = activeMode === 'orbit' ? orbitCam.target.z : explore.position.z;
      sunMap.updateNear(scene, fx, terrain.getHeightAt(fx, fz), fz, true);
    },
    setWeather: (w: 'clear' | 'mist' | 'rain' | 'autumn', instant = true) => {
      light.setWeather(w, instant);
    },
    flyTo: (x: number, z: number, dist: number, yaw: number, pitch: number, instant = true) => {
      if (activeMode !== 'orbit') setMode('orbit');
      orbitCam.flyTo(x, z, dist, yaw, pitch, instant);
      terrain.updateHdOrtho(x, z);
      sunMap.updateNear(scene, x, terrain.getHeightAt(x, z), z, true);
    },
    pickAt: (x: number, z: number) => {
      const entity = inspector.pick(
        0,
        0,
        camera,
        [landmarks.group, buildings.group, terrain.mesh]
      );
      if (entity) hud?.showInspectedEntity(entity);
      return { x, z, entity };
    },
    getStats: () => ({
      mode: activeMode,
      trees: trees.count,
      exclusions: landmarks.exclusions.length,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      focus: {
        x: activeMode === 'orbit' ? orbitCam.target.x : explore.position.x,
        z: activeMode === 'orbit' ? orbitCam.target.z : explore.position.z,
      },
    }),
  };

  // Resize handler
  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });

  // Main animation loop
  let lastTime = performance.now();
  let elapsed = 0;
  let lastHudTextTime = 0;
  let fpsFrames = 0;
  let fpsTimer = 0;

  const animate = (now: number): void => {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
    lastTime = now;
    elapsed += dt;

    fpsFrames++;
    fpsTimer += dt;
    if (fpsTimer >= 0.5) {
      hud?.updateFps(Math.round(fpsFrames / fpsTimer));
      fpsFrames = 0;
      fpsTimer = 0;
    }

    // Smooth atmospheric lighting & wind
    light.settle(dt, elapsed);

    // Sync lights for explorer rigs & live traffic cars
    const nightAmt = uniforms.uNight.value;
    const stormAmt = uniforms.uStorm.value;
    rigSun.position.copy(uniforms.uSun.value).multiplyScalar(120);
    rigSun.intensity = 1.85 * (1 - nightAmt * 0.88) * (1 - stormAmt * 0.65);
    rigHemi.intensity = 1.35 * (1 - nightAmt * 0.72) * (1 - stormAmt * 0.2);

    // Subtle cinematic aerial drift on welcome screen until user clicks Enter
    if (!worldEntered && activeMode === 'orbit') {
      orbitCam.yaw += dt * 0.025;
    }

    if (activeMode === 'orbit') {
      orbitCam.update(dt);
    }
    explore.update(dt, elapsed);

    // Keep sky centered on active camera
    skyMesh.position.copy(camera.position);

    const focusX = activeMode === 'orbit' ? orbitCam.target.x : explore.position.x;
    const focusZ = activeMode === 'orbit' ? orbitCam.target.z : explore.position.z;
    const focusY = terrain.getHeightAt(focusX, focusZ);

    // Stream HD 2x2 aerial composite + sliding near shadow map
    terrain.updateHdOrtho(focusX, focusZ);
    sunMap.updateNear(scene, focusX, focusY, focusZ);

    // Dynamic world animations
    landmarks.update(dt, elapsed);
    tourTrail.update(elapsed);
    rain.update(dt, camera.position.x, camera.position.y, camera.position.z, light.isRain());

    // HUD & Spatial Audio
    const refreshText = elapsed - lastHudTextTime > 0.16;
    if (refreshText) lastHudTextTime = elapsed;

    const plaque = locationResolver.resolve(focusX, focusZ);
    const altM =
      activeMode === 'orbit'
        ? Math.max(0, camera.position.y - terrain.getHeightAt(camera.position.x, camera.position.z))
        : activeMode === 'fly'
          ? Math.max(0, explore.position.y - focusY)
          : terrain.getAltitudeMeters(focusX, focusZ);
    const yawForHud = activeMode === 'orbit' ? orbitCam.yaw : explore.yaw;
    const speedKmh = activeMode === 'orbit' ? 0 : explore.getSpeedKmh();

    hud?.update(focusX, focusZ, yawForHud, altM, speedKmh, plaque, refreshText);

    const churchDist = churchLm
      ? Math.hypot(focusX - churchLm.x, focusZ - churchLm.z)
      : Infinity;
    soundscape.update(
      elapsed,
      focusX,
      focusZ,
      explore.isMovingOnGround(),
      explore.isSprinting(),
      activeMode,
      speedKmh,
      light.currentTime === 'night',
      light.isRain(),
      churchDist
    );

    renderer.render(scene, camera);
  };

  requestAnimationFrame(animate);
}

boot().catch((err) => {
  console.error('Markowa 3D boot failed:', err);
  const hudRoot = document.getElementById('hud-root');
  if (hudRoot) {
    hudRoot.innerHTML = `<div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#11161d;color:#f5ede0;font-family:sans-serif;padding:24px;text-align:center;"><div><h2>Nie udało się uruchomić Markowa 3D</h2><p style="opacity:0.75;margin-top:8px;">${String(err)}</p></div></div>`;
  }
});
