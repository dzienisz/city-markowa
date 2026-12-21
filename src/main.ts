import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import './style.css';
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

  loader.setProgress(48, 'Nakładanie ortofotomapy Geoportalu i rzeźby EU-DEM...');
  const canvas = document.getElementById('world-canvas') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  const dpr = Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    62,
    window.innerWidth / window.innerHeight,
    0.25,
    6000
  );

  const renderTarget = new THREE.WebGLRenderTarget(
    Math.floor(window.innerWidth * dpr),
    Math.floor(window.innerHeight * dpr),
    {
      type: THREE.HalfFloatType,
      samples: renderer.capabilities.isWebGL2 ? 4 : 0,
    }
  );
  const composer = new EffectComposer(renderer, renderTarget);
  composer.addPass(new RenderPass(scene, camera));
  const gtaoPass = new GTAOPass(scene, camera, window.innerWidth, window.innerHeight);
  gtaoPass.output = GTAOPass.OUTPUT.Default;
  gtaoPass.blendIntensity = 0.62;
  gtaoPass.updateGtaoMaterial({
    radius: 0.75,
    distanceExponent: 1.5,
    thickness: 1.2,
    samples: 12,
  });
  gtaoPass.updatePdMaterial({
    lumaPhi: 10,
    depthPhi: 2,
    normalPhi: 3,
    radius: 6,
    samples: 8,
  });
  composer.addPass(gtaoPass);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.22,
    0.42,
    0.88
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  const sky = new SkyAndLightingSystem(scene, renderer, camera);
  const terrain = new TerrainSystem(data, renderer.capabilities.getMaxAnisotropy(), demBuf);
  scene.add(terrain.group);

  loader.setProgress(65, 'Układanie dróg, mostków nad Markówką i realnych dachów LoD2...');
  const roadsAndWater = new RoadsAndWaterSystem(data, terrain);
  scene.add(roadsAndWater.group);

  const roadSigns = new RoadSignsSystem(data, terrain, roadsAndWater.crosswalks);
  scene.add(roadSigns.group);

  const fences = new FencesSystem(data, terrain);
  scene.add(fences.group);

  const buildings = new BuildingsSystem(data, terrain, lod2Buf);
  scene.add(buildings.group);

  loader.setProgress(82, 'Budowa 3 szkół, piekarni, upraw rolnych i ożywianie wsi...');
  const landmarks = new LandmarksSystem(data, terrain, buildings.collision);
  scene.add(landmarks.group);

  const places = new PlacesSystem(data, terrain, buildings.collision);
  scene.add(places.group);

  const trees = new TreesSystem(data, terrain);
  scene.add(trees.group);

  const crops = new CropsSystem(data, terrain);
  scene.add(crops.group);

  const tours = buildTours(data);
  const tourTrail = new TourTrailSystem(tours);
  scene.add(tourTrail.group);

  const livingWorld = new LivingWorldSystem(data, terrain);
  scene.add(livingWorld.group);

  const locationResolver = new LocationResolver(data);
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

  // Patch all lit scene materials (world + player models) for 3-cascade CSM
  sky.setupSceneMaterials(scene);

  const churchLm = data.landmarks.find((l) => l.id === 'kosciol-sw-doroty') || data.landmarks[0];
  player.teleportTo(
    churchLm.x + churchLm.spawnOffset[0],
    churchLm.z + churchLm.spawnOffset[1],
    -Math.PI * 0.42
  );
  player.setInputLocked(true);

  const hudRoot = document.getElementById('hud-root')!;
  hud = new HudSystem(hudRoot, data, {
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
  }, tours);

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    gtaoPass.setSize(w, h);
    sky.handleResize();
  });

  loader.setProgress(100, 'Gotowe!');
  loader.el.remove();

  let prevTime = performance.now();
  let elapsed = 0;

  function animate(now: number): void {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - prevTime) / 1000);
    prevTime = now;
    elapsed += dt;

    player.update(dt);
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

    const plaque = locationResolver.resolveLocation(
      player.position.x,
      player.position.z
    );

    hud.update(
      player.position.x,
      player.position.z,
      player.yaw,
      altitudeMeters,
      speedKmh,
      plaque
    );

    composer.render();
  }

  requestAnimationFrame(animate);
}

bootstrap().catch((err) => {
  console.error('Błąd uruchomienia Markowa 3D:', err);
});
