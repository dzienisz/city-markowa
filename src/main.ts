import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import './style.css';
import {
  loadQualityProfile,
  nextQualityTier,
  saveQualityTier,
} from './config/quality';
import { MarkowaData } from './types';
import { TerrainSystem } from './world/terrain';
import { RoadsAndWaterSystem } from './world/roadsAndWater';
import { RoadSignsSystem } from './world/roadSigns';
import { FencesSystem } from './world/fences';
import { BuildingsSystem } from './world/buildings';
import { CropsSystem } from './world/crops';
import { TreesSystem } from './world/trees';
import { LandmarksSystem } from './world/landmarks';
import { PlacesSystem } from './world/places';
import { LocationResolver } from './world/locationResolver';
import { BuildingInspector } from './world/buildingInspector';
import { LivingWorldSystem } from './world/livingWorld';
import { buildTours, TourTrailSystem } from './world/tourSystem';
import { SkyAndLightingSystem } from './world/skyAndLighting';
import { HumanController } from './player/humanController';
import { SpatialSoundscape } from './audio/soundscape';
import { HudSystem } from './ui/hud';

function createLoadingOverlay(): {
  el: HTMLElement;
  setProgress: (pct: number, msg: string) => void;
} {
  const el = document.createElement('div');
  el.className = 'loading-overlay';
  el.innerHTML = `
    <div class="loading-card">
      <div class="hud-region-tag">MARKOWA • PODKARPACIE</div>
      <h2 style="font-family: 'Fraunces', Georgia, serif; font-size: 24px; margin-top: 6px;">
        Budowanie świata 3D Markowej...
      </h2>
      <p id="loading-msg" style="font-size: 13px; color: #b6c0c9; margin-top: 6px;">
        Wczytywanie danych OpenStreetMap i rzeźby terenu Markowej...
      </p>
      <div class="loading-bar-track">
        <div class="loading-bar-fill" id="loading-fill"></div>
      </div>
    </div>
  `;
  document.body.appendChild(el);
  const msgEl = el.querySelector('#loading-msg')!;
  const fillEl = el.querySelector('#loading-fill') as HTMLElement;
  return {
    el,
    setProgress: (pct, msg) => {
      fillEl.style.width = `${pct}%`;
      msgEl.textContent = msg;
    },
  };
}

async function bootstrap(): Promise<void> {
  const quality = loadQualityProfile();
  const loader = createLoadingOverlay();

  loader.setProgress(20, 'Pobieranie mapy budynków LoD2, adresów PRG i rzeźby NMT Markowej...');
  const [resp, demBuf, lod2Buf] = await Promise.all([
    fetch('/data/markowa.json'),
    fetch('/data/dem_markowa.bin')
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null),
    fetch('/data/lod2_mesh.bin')
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null),
  ]);
  if (!resp.ok) {
    loader.setProgress(100, `Nie udało się wczytać danych Markowej (${resp.status}).`);
    return;
  }
  const data = (await resp.json()) as MarkowaData;

  loader.setProgress(48, 'Nakładanie ortofotomapy Geoportalu i rzeźby NMT...');
  const canvas = document.getElementById('world-canvas') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  const dpr = Math.min(window.devicePixelRatio, quality.maxDpr);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    62,
    window.innerWidth / window.innerHeight,
    0.25,
    6000
  );

  // Only allocate offscreen EffectComposer + Bloom on High tier;
  // Low/Medium render directly to screen for massive GPU & mobile speedup (no GTAOPass).
  let composer: EffectComposer | null = null;
  if (quality.useBloom) {
    const renderTarget = new THREE.WebGLRenderTarget(
      Math.floor(window.innerWidth * dpr),
      Math.floor(window.innerHeight * dpr),
      {
        type: THREE.HalfFloatType,
        samples: renderer.capabilities.isWebGL2 ? 2 : 0,
      }
    );
    composer = new EffectComposer(renderer, renderTarget);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.2,
      0.4,
      0.9
    );
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }

  const sky = new SkyAndLightingSystem(scene, renderer, camera, quality);
  const atmo = sky.sharedUniforms;
  const terrain = new TerrainSystem(
    data,
    renderer.capabilities.getMaxAnisotropy(),
    quality,
    demBuf,
    atmo
  );
  scene.add(terrain.group);

  loader.setProgress(65, 'Układanie dróg, mostków nad Markówką i realnych dachów LoD2...');
  const roadsAndWater = new RoadsAndWaterSystem(data, terrain, atmo);
  terrain.setSurfaceLiftProvider((x, z) => roadsAndWater.getSurfaceLiftAt(x, z));
  scene.add(roadsAndWater.group);

  const roadSigns = new RoadSignsSystem(data, terrain, roadsAndWater.crosswalks);
  scene.add(roadSigns.group);

  const fences = new FencesSystem(data, terrain);
  scene.add(fences.group);

  const buildings = new BuildingsSystem(data, terrain, lod2Buf, atmo);
  scene.add(buildings.group);

  loader.setProgress(82, 'Budowa 3 szkół, piekarni, upraw rolnych i ożywianie wsi...');
  const landmarks = new LandmarksSystem(data, terrain, buildings.collision, atmo);
  scene.add(landmarks.group);

  const places = new PlacesSystem(data, terrain, buildings.collision, atmo);
  scene.add(places.group);

  const trees = new TreesSystem(data, terrain, quality, atmo);
  scene.add(trees.group);

  const crops = new CropsSystem(data, terrain, quality);
  scene.add(crops.group);

  const tours = buildTours(data);
  const tourTrail = new TourTrailSystem(tours);
  scene.add(tourTrail.group);

  const livingWorld = new LivingWorldSystem(data, terrain);
  scene.add(livingWorld.group);

  const locationResolver = new LocationResolver(data);
  const buildingInspector = new BuildingInspector(data, terrain, locationResolver);
  scene.add(buildingInspector.selectionGroup);
  const soundscape = new SpatialSoundscape(data.waterways);

  let hud: HudSystem;
  const player = new HumanController(
    scene,
    camera,
    canvas,
    terrain,
    buildings.collision,
    () => hud.showBoundaryWarning()
  );

  // Patch all lit scene materials (world + player models) for CSM
  sky.setupSceneMaterials(scene);
  // Bake global village sun shadow map once (and auto-rebake when time of day changes)
  sky.bakeVillageSunMap([buildings.group, landmarks.group, places.group]);

  const churchLm = data.landmarks.find((l) => l.id === 'kosciol-sw-doroty') || data.landmarks[0];
  player.teleportTo(
    churchLm.x + churchLm.spawnOffset[0],
    churchLm.z + churchLm.spawnOffset[1],
    -Math.PI * 0.42
  );
  terrain.updateHdOrtho(player.position.x, player.position.z);
  player.setInputLocked(true);

  const hudRoot = document.getElementById('hud-root')!;
  hud = new HudSystem(
    hudRoot,
    data,
    {
      onEnterWorld: () => {
        player.setInputLocked(false);
        soundscape.unlock();
      },
      onToggleCamera: () => player.toggleCameraMode(),
      onCycleTimeOfDay: () => {
        const { mood, config } = sky.cycleMood();
        roadsAndWater.setNightGlow(config.nightGlow);
        buildings.setNightWarmth(config.nightGlow);
        landmarks.setNightGlow(config.nightGlow);
        places.setNightGlow(config.nightGlow);
        livingWorld.setNightGlow(config.nightGlow);
        player.setNightGlow(config.nightGlow);
        return { mood, label: config.label };
      },
      onCycleWeather: () => {
        const { weather, config } = sky.cycleWeather();
        terrain.setWeatherWetness(config.wetness);
        roadsAndWater.setWeatherWetness(config.wetness);
        buildings.setWeatherWetness(config.wetness);
        trees.setSeason(config.isAutumn);
        crops.setSeason(config.isAutumn);
        return { weather, label: config.label };
      },
      onSelectTravelMode: (mode) => {
        player.setTravelMode(mode);
      },
      onToggleMute: () => soundscape.toggleMute(),
      onTeleportCoords: (tx, tz, targetX, targetZ) => {
        const dx = targetX - tx;
        const dz = targetZ - tz;
        const yaw = Math.hypot(dx, dz) < 0.01 ? player.yaw : Math.atan2(-dx, -dz);
        player.teleportTo(tx, tz, yaw, targetX, targetZ);
      },
      onSetWaypointCoords: (wx, wz) => {
        landmarks.setWaypointCoords(wx, wz, terrain);
      },
      onModalStateChange: (isOpen) => {
        player.setInputLocked(isOpen);
      },
      onVirtualInput: (forward, right, ascend) => {
        player.setVirtualInput(forward, right, ascend);
      },
      onStartTour: (tourId) => {
        tourTrail.startTour(tourId, terrain);
      },
      onTourStopChange: (stopIdx) => {
        tourTrail.setActiveStop(stopIdx, terrain);
      },
      onStopTour: () => {
        tourTrail.stopTour();
      },
      onCycleQuality: () => {
        const next = nextQualityTier(quality.tier);
        saveQualityTier(next);
        window.location.reload();
      },
      onClearSelection: () => {
        buildingInspector.clearSelection();
      },
    },
    tours,
    quality.label
  );

  // Clean click-to-inspect building handler (zero conflict with camera drag or right-click)
  let pickDownX = 0;
  let pickDownY = 0;
  let pickDownTime = 0;
  let pickArmed = false;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 0 && !document.pointerLockElement) {
      pickArmed = true;
      pickDownX = e.clientX;
      pickDownY = e.clientY;
      pickDownTime = performance.now();
    } else {
      pickArmed = false;
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!pickArmed || e.button !== 0 || document.pointerLockElement) {
      pickArmed = false;
      return;
    }
    pickArmed = false;
    const moved = Math.hypot(e.clientX - pickDownX, e.clientY - pickDownY);
    const dtClick = performance.now() - pickDownTime;
    if (moved < 5 && dtClick < 300) {
      const rect = canvas.getBoundingClientRect();
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const picked = buildingInspector.pick(ndcX, ndcY, camera, [
        landmarks.group,
        places.group,
        buildings.group,
      ]);
      if (picked) {
        hud.showInspectedEntity(picked);
      } else {
        hud.hideInspectedEntity();
      }
    }
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const nextDpr = Math.min(window.devicePixelRatio, quality.maxDpr);
    renderer.setPixelRatio(nextDpr);
    renderer.setSize(w, h);
    if (composer) composer.setSize(w, h);
    sky.handleResize();
  });

  loader.setProgress(100, 'Gotowe!');
  loader.el.remove();

  let prevTime = performance.now();
  let elapsed = 0;
  let hudTickAccum = 0.2;
  let cachedPlaque = locationResolver.resolveLocation(player.position.x, player.position.z);
  let fpsFrames = 0;
  let fpsAccum = 0;

  function animate(now: number): void {
    requestAnimationFrame(animate);
    const rawDt = Math.max(0.001, (now - prevTime) / 1000);
    const dt = Math.min(0.05, rawDt);
    prevTime = now;
    elapsed += dt;

    fpsFrames++;
    fpsAccum += rawDt;
    if (fpsAccum >= 0.5) {
      hud.updateFps(Math.round(fpsFrames / fpsAccum));
      fpsFrames = 0;
      fpsAccum = 0;
    }

    player.update(dt);
    terrain.updateHdOrtho(player.position.x, player.position.z);
    sky.update(player.position, elapsed, dt);
    roadsAndWater.update(dt);
    landmarks.update(dt, elapsed);
    trees.update(elapsed);
    crops.update(elapsed);
    tourTrail.update(elapsed);
    livingWorld.update(dt, elapsed, player.position);

    const skyState = sky.getState();
    const churchDist = Math.hypot(
      player.position.x - churchLm.x,
      player.position.z - churchLm.z
    );
    const speedKmh = player.getSpeedKmh();
    soundscape.update(
      elapsed,
      player.position.x,
      player.position.z,
      player.isMovingOnGround(),
      player.isSprinting(),
      player.travelMode,
      speedKmh,
      skyState.mood === 'night',
      skyState.weatherConfig.isRain,
      churchDist
    );

    const altitudeMeters =
      player.travelMode === 'drone'
        ? data.meta.minElev + player.position.y
        : terrain.getAltitudeMeters(player.position.x, player.position.z);

    hudTickAccum += dt;
    const refreshText = hudTickAccum >= 0.1;
    if (refreshText) {
      hudTickAccum = 0;
      cachedPlaque = locationResolver.resolveLocation(player.position.x, player.position.z);
    }

    hud.update(
      player.position.x,
      player.position.z,
      player.yaw,
      altitudeMeters,
      speedKmh,
      cachedPlaque,
      refreshText
    );

    if (composer) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  }

  requestAnimationFrame(animate);
}

bootstrap().catch((err) => {
  console.error('Błąd uruchomienia Markowa 3D:', err);
});
