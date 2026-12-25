import * as THREE from 'three';
import { MarkowaData } from '../types';

export interface HeightSampler {
  getHeightAt(x: number, z: number): number;
}

export interface TourStop {
  title: string;
  x: number;
  z: number;
  spawnOffset: [number, number];
  narration: string;
  photo?: string;
}

export interface TourDefinition {
  id: string;
  name: string;
  subtitle: string;
  stops: TourStop[];
}

export function buildTours(data: MarkowaData): TourDefinition[] {
  const findLm = (id: string) => data.landmarks.find((l) => l.id === id);
  const findPl = (id: string) => (data.places || []).find((p) => p.id === id);

  const lmOrFallback = (
    id: string,
    fx = 0,
    fz = 0
  ): { x: number; z: number; spawnOffset: [number, number] } => {
    const l = findLm(id);
    if (l) return { x: l.x, z: l.z, spawnOffset: l.spawnOffset };
    return { x: fx, z: fz, spawnOffset: [0, 14] };
  };

  const plOrFallback = (
    id: string,
    fx = 0,
    fz = 0
  ): { x: number; z: number; spawnOffset: [number, number] } => {
    const p = findPl(id);
    if (p) return { x: p.x, z: p.z, spawnOffset: p.spawnOffset };
    return { x: fx, z: fz, spawnOffset: [0, 14] };
  };

  const kosciol = lmOrFallback('kosciol-sw-doroty');
  const muzeum = lmOrFallback('muzeum-ulmow');
  const sad = lmOrFallback('sad-pamieci');
  const cmentarz = lmOrFallback('cmentarz-parafialny');
  const skansen = lmOrFallback('skansen-markowa');
  const ospLm = lmOrFallback('osp-markowa');

  const spMain = plOrFallback('szkola-glowna');
  const bank = plOrFallback('bank-spoldzielczy');
  const delikatesy = plOrFallback('delikatesy-centrum', bank.x, bank.z);
  const piekarnia = plOrFallback('piekarnia-stary-mlyn');
  const osp = plOrFallback('osp-markowa-1', ospLm.x, ospLm.z);
  const filia = plOrFallback('szkola-filialna-1');

  return [
    {
      id: 'szlak-ulmow',
      name: 'Szlak Rodziny Ulmów i Historii Markowej',
      subtitle: '5 przystanków • dziedzictwo, pamięć i beatyfikacja',
      stops: [
        {
          title: 'Kościół pw. św. Doroty',
          ...kosciol,
          photo: '/images/kosciol.webp',
          narration:
            'Rozpoczynamy spacer przed neogotyckim kościołem parafialnym świętej Doroty, wzniesionym w latach 1904–1910 według projektu Stanisława Majerskiego. To tutaj spoczywają relikwie Błogosławionej Rodziny Ulmów, beatyfikowanych 10 września 2023 roku jako pierwsza cała rodzina w historii Kościoła.',
        },
        {
          title: 'Muzeum Polaków Ratujących Żydów',
          ...muzeum,
          photo: '/images/muzeum.webp',
          narration:
            'Charakterystyczny pawilon ze stali kortenowskiej przypomina kształtem tradycyjny wiejski dom. Przeszklona Brama z archiwalną fotografią rodziny Józefa i Wiktorii Ulmów prowadzi do ekspozycji poświęconej odwadze Polaków ratujących Żydów podczas II wojny światowej.',
        },
        {
          title: 'Sad Pamięci i Pomnik 2004',
          ...sad,
          narration:
            'W bezpośrednim sąsiedztwie muzeum rośnie Sad Pamięci z kamiennym pomnikiem z 2004 roku. Drzewa i świetliste tablice upamiętniają mieszkańców Markowej i całej Polski, którzy z narażeniem życia nieśli pomoc swoim żydowskim sąsiadom.',
        },
        {
          title: 'Cmentarz Parafialny',
          ...cmentarz,
          narration:
            'Na zabytkowym Cmentarzu Parafialnym w Markowej przez dziesięciolecia spoczywała Rodzina Ulmów przed uroczystym przeniesieniem relikwii do świątyni parafialnej. To miejsce ciszy, modlitwy i pamięci o dawnych mieszkańcach wsi.',
        },
        {
          title: 'Skansen — Zagroda Muzeum Wsi Markowa',
          ...skansen,
          photo: '/images/skansen.webp',
          narration:
            'Spacer zamykamy w Zagrodzie-Muzeum Wsi Markowa na Szlaku Architektury Drewnianej Podkarpacia. Bielona chałupa kmieca o konstrukcji przysłupowej z 1874 roku, kryta grubą strzechą, oraz drewniany wiatrak koźlak przenoszą nas w realia XIX-wiecznej Markowej.',
        },
      ],
    },
    {
      id: 'codzienna-markowa',
      name: 'Codzienna Markowa — Szkoły i Centrum',
      subtitle: '5 przystanków • szkoły, rzemiosło i życie mieszkańców',
      stops: [
        {
          title: 'Szkoła Podstawowa im. Bł. Rodziny Ulmów',
          ...spMain,
          narration:
            'Główna Szkoła Podstawowa w sercu Markowej nosi imię Błogosławionej Rodziny Ulmów. Wokół budynku tętni życie edukacyjne i sportowe wsi, w tym nowoczesne boisko Orlik służące dzieciom i młodzieży przez cały rok.',
        },
        {
          title: 'Bank Spółdzielczy i Delikatesy Centrum',
          x: (bank.x + delikatesy.x) * 0.5,
          z: (bank.z + delikatesy.z) * 0.5,
          spawnOffset: bank.spawnOffset,
          narration:
            'Centrum usługowo-handlowe przy drodze wojewódzkiej 881 nawiązuje do przedwojennej tradycji markowskiej spółdzielczości — słynnych kas Stefczyka, spółdzielni mleczarskiej i kółek rolniczych, z których Markowa była znana w całej Polsce.',
        },
        {
          title: 'Piekarnia „W Starym Młynie”',
          ...piekarnia,
          narration:
            'Jedna z najbardziej lubianych piekarni w miejscowości, znana z tradycyjnego chleba i świeżych wypieków. Jej zapach od wczesnego poranka towarzyszy mieszkańcom zmierzającym wzdłuż głównej ulicy wsi.',
        },
        {
          title: 'OSP Markowa — Remiza Krzyżówka',
          ...osp,
          narration:
            'Ochotnicza Straż Pożarna od pokoleń stanowi filar bezpieczeństwa i wspólnoty Markowej. Druhowie dbają nie tylko o gotowość ratowniczą, ale także współtworzą najważniejsze uroczystości parafialne i gminne.',
        },
        {
          title: 'Szkoła Filialna Nr 1',
          ...filia,
          narration:
            'W rozległej wsi łańcuchowej ważną rolę odgrywają szkoły filialne blisko domów najmłodszych uczniów. Tutaj kończymy trasę pokazującą codzienne, współczesne oblicze Markowej.',
        },
      ],
    },
  ];
}

export function speakPolish(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'pl-PL';
    utter.rate = 0.98;
    const voices = window.speechSynthesis.getVoices();
    const plVoice = voices.find((v) => v.lang.toLowerCase().startsWith('pl'));
    if (plVoice) utter.voice = plVoice;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore unsupported speech API
  }
}

export function stopPolishSpeech(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export class TourTrail {
  public readonly group = new THREE.Group();
  private readonly tours: TourDefinition[];
  private trailGroup = new THREE.Group();
  private beaconGroup = new THREE.Group();
  private beaconInnerRing: THREE.Mesh;
  private beaconOuterRing: THREE.Mesh;
  private beaconPillar: THREE.Mesh;
  private activeTour: TourDefinition | null = null;
  private activeStopIdx = 0;

  constructor(tours: TourDefinition[]) {
    this.tours = tours;
    this.group.add(this.trailGroup);

    this.beaconGroup.visible = false;

    const innerRingGeom = new THREE.RingGeometry(2.1, 2.75, 40);
    innerRingGeom.rotateX(-Math.PI / 2);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0xeab308,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.beaconInnerRing = new THREE.Mesh(innerRingGeom, innerRingMat);
    this.beaconInnerRing.position.y = 0.42;

    const outerRingGeom = new THREE.RingGeometry(3.4, 3.85, 48);
    outerRingGeom.rotateX(-Math.PI / 2);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.beaconOuterRing = new THREE.Mesh(outerRingGeom, outerRingMat);
    this.beaconOuterRing.position.y = 0.38;

    const pillarGeom = new THREE.CylinderGeometry(0.18, 0.72, 20, 18, 1, true);
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.beaconPillar = new THREE.Mesh(pillarGeom, pillarMat);
    this.beaconPillar.position.y = 10.2;

    this.beaconGroup.add(this.beaconInnerRing, this.beaconOuterRing, this.beaconPillar);
    this.group.add(this.beaconGroup);
  }

  public start(tourId: string, terrain: HeightSampler): TourDefinition | null {
    const tour = this.tours.find((t) => t.id === tourId) || null;
    this.stop();
    if (!tour || tour.stops.length === 0) return null;

    this.activeTour = tour;
    this.activeStopIdx = 0;
    this.buildTrail(tour, terrain);
    this.setStop(0, terrain);
    return tour;
  }

  public setStop(index: number, terrain: HeightSampler): void {
    if (!this.activeTour) return;
    const clamped = Math.max(0, Math.min(this.activeTour.stops.length - 1, index));
    this.activeStopIdx = clamped;
    const s = this.activeTour.stops[clamped];
    this.beaconGroup.position.set(s.x, terrain.getHeightAt(s.x, s.z), s.z);
    this.beaconGroup.visible = true;
  }

  public stop(): void {
    this.activeTour = null;
    this.activeStopIdx = 0;
    this.beaconGroup.visible = false;
    this.clearTrail();
  }

  public getActiveStopIndex(): number {
    return this.activeStopIdx;
  }

  public update(elapsed: number): void {
    if (!this.beaconGroup.visible) return;
    const pulseOuter = 1.0 + Math.sin(elapsed * 2.4) * 0.22;
    this.beaconOuterRing.scale.set(pulseOuter, pulseOuter, 1);
    const outerMat = this.beaconOuterRing.material as THREE.MeshBasicMaterial;
    outerMat.opacity = 0.22 + (1 - Math.sin(elapsed * 2.4) * 0.5) * 0.28;

    const pulseInner = 1.0 + Math.sin(elapsed * 3.1) * 0.08;
    this.beaconInnerRing.scale.set(pulseInner, pulseInner, 1);

    const pMat = this.beaconPillar.material as THREE.MeshBasicMaterial;
    pMat.opacity = 0.12 + Math.sin(elapsed * 2.2) * 0.06;
  }

  private clearTrail(): void {
    while (this.trailGroup.children.length > 0) {
      const child = this.trailGroup.children[0] as THREE.Mesh;
      this.trailGroup.remove(child);
      if (child.geometry) child.geometry.dispose();
      const mat = child.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    }
  }

  private buildTrail(tour: TourDefinition, terrain: HeightSampler): void {
    const pos: number[] = [];
    const idx: number[] = [];
    const dashLen = 4.2;
    const gapLen = 3.2;
    const period = dashLen + gapLen;
    const halfW = 0.58;
    const sampleStep = 2.0;

    let cumDist = 0;
    let vertOffset = 0;

    for (let i = 1; i < tour.stops.length; i++) {
      const a = tour.stops[i - 1];
      const b = tour.stops[i];
      const dxTotal = b.x - a.x;
      const dzTotal = b.z - a.z;
      const segLen = Math.hypot(dxTotal, dzTotal);
      if (segLen < 1) continue;

      const dirX = dxTotal / segLen;
      const dirZ = dzTotal / segLen;
      const nx = -dirZ;
      const nz = dirX;

      let localD = 0;
      while (localD < segLen) {
        const mod = (cumDist + localD) % period;
        if (mod < dashLen) {
          const remainingDash = Math.min(dashLen - mod, segLen - localD);
          if (remainingDash > 0.6) {
            const subSteps = Math.max(1, Math.ceil(remainingDash / sampleStep));
            const baseVert = vertOffset;
            for (let s = 0; s <= subSteps; s++) {
              const d = localD + (remainingDash * s) / subSteps;
              const px = a.x + dirX * d;
              const pz = a.z + dirZ * d;
              const y = terrain.getHeightAt(px, pz) + 0.34;
              pos.push(px - nx * halfW, y, pz - nz * halfW);
              pos.push(px + nx * halfW, y, pz + nz * halfW);
              vertOffset += 2;
            }
            for (let s = 0; s < subSteps; s++) {
              const bIdx = baseVert + s * 2;
              idx.push(bIdx, bIdx + 1, bIdx + 2, bIdx + 1, bIdx + 3, bIdx + 2);
            }
          }
          localD += Math.max(0.6, remainingDash);
        } else {
          localD += period - mod;
        }
      }
      cumDist += segLen;
    }

    if (idx.length > 0) {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geom.setIndex(idx);
      geom.computeVertexNormals();

      const mat = new THREE.MeshBasicMaterial({
        color: 0xeab308,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.trailGroup.add(new THREE.Mesh(geom, mat));
    }

    // Subtle golden ground rings at every stop on the tour
    const ringGeom = new THREE.RingGeometry(1.75, 2.25, 32);
    ringGeom.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (const stop of tour.stops) {
      const ring = new THREE.Mesh(ringGeom, ringMat);
      ring.position.set(stop.x, terrain.getHeightAt(stop.x, stop.z) + 0.36, stop.z);
      this.trailGroup.add(ring);
    }
  }
}
