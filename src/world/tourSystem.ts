import * as THREE from 'three';
import { MarkowaData } from '../types';
import { TerrainSystem } from './terrain';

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

  const lmOrFallback = (id: string, fx = 0, fz = 0): { x: number; z: number; spawnOffset: [number, number] } => {
    const l = findLm(id);
    if (l) return { x: l.x, z: l.z, spawnOffset: l.spawnOffset };
    return { x: fx, z: fz, spawnOffset: [0, 14] };
  };
  const plOrFallback = (id: string, fx = 0, fz = 0): { x: number; z: number; spawnOffset: [number, number] } => {
    const p = findPl(id);
    if (p) return { x: p.x, z: p.z, spawnOffset: p.spawnOffset };
    return { x: fx, z: fz, spawnOffset: [0, 14] };
  };

  const kosciol = lmOrFallback('kosciol-sw-doroty');
  const muzeum = lmOrFallback('muzeum-ulmow');
  const sad = lmOrFallback('sad-pamieci');
  const cmentarz = lmOrFallback('cmentarz-parafialny');
  const skansen = lmOrFallback('skansen-markowa');
  const rzeka = lmOrFallback('rzeka-markowka');
  const urzad = lmOrFallback('urzad-gminy');
  const spMain = plOrFallback('szkola-glowna');
  const piekarnia = plOrFallback('piekarnia-stary-mlyn');
  const poczta = plOrFallback('poczta-polska', urzad.x, urzad.z);
  const filia1 = plOrFallback('szkola-filialna-1');
  const filia2 = plOrFallback('szkola-filialna-2');

  return [
    {
      id: 'szlak-ulmow',
      name: 'Szlak Rodziny Ulmów',
      subtitle: '5 przystanków • historia, pamięć i beatyfikacja',
      stops: [
        {
          title: 'Kościół pw. św. Doroty',
          ...kosciol,
          photo: '/images/kosciol.webp',
          narration:
            'Rozpoczynamy spacer przed neogotyckim kościołem parafialnym świętej Doroty, wzniesionym w latach 1904–1910. To właśnie tutaj spoczywają relikwie Błogosławionej Rodziny Ulmów, beatyfikowanych 10 września 2023 roku jako pierwsza cała rodzina w historii Kościoła.',
        },
        {
          title: 'Pomnik Pamięci 2004 i Sad',
          ...sad,
          narration:
            'W sąsiedztwie muzeum znajduje się kamienny pomnik z 2004 roku oraz Sad Pamięci. Symbolizuje on odwagę mieszkańców Markowej i całej Polski, którzy w czasie niemieckiej okupacji ratowali swoich żydowskich sąsiadów.',
        },
        {
          title: 'Muzeum Polaków Ratujących Żydów',
          ...muzeum,
          photo: '/images/muzeum.webp',
          narration:
            'Charakterystyczny pawilon ze stali kortenowskiej przypomina kształtem tradycyjny wiejski dom. Przeszklona Brama z archiwalnym zdjęciem rodziny Józefa i Wiktorii Ulmów prowadzi do wystawy poświęconej historii pomocy w trakcie II wojny światowej.',
        },
        {
          title: 'Ściana Pamięci i Plac',
          x: muzeum.x + 12,
          z: muzeum.z + 8,
          spawnOffset: [8, 12],
          photo: '/images/muzeum.webp',
          narration:
            'Tuż obok głównej bryły wznosi się granitowa Ściana Pamięci z nazwiskami Polaków zamordowanych za pomoc Żydom. Na betonowym placu świecą tablice upamiętniające ratujących oraz ofiary.',
        },
        {
          title: 'Cmentarz Parafialny',
          ...cmentarz,
          narration:
            'Ostatnim punktem szlaku jest zabytkowy Cmentarz Parafialny w Markowej, gdzie przez dziesięciolecia spoczywała Rodzina Ulmów przed uroczystą ekshumacją i przeniesieniem relikwii do świątyni parafialnej.',
        },
      ],
    },
    {
      id: 'dawna-wies',
      name: 'Śladami Dawnej Wsi',
      subtitle: '5 przystanków • architektura drewniana i przyroda',
      stops: [
        {
          title: 'Centrum i Kościół św. Doroty',
          ...kosciol,
          photo: '/images/kosciol.webp',
          narration:
            'Markowa powstała około 1384 roku jako długa wieś łańcuchowa w dolinie potoku Markówka. Sercem miejscowości od ponad stulecia pozostaje kościół św. Doroty z charakterystyczną turkusową sygnaturką.',
        },
        {
          title: 'Skansen — Zagroda Muzeum',
          ...skansen,
          photo: '/images/skansen.webp',
          narration:
            'W Zagrodzie-Muzeum Wsi Markowa zobaczymy bieloną chałupę kmiecą o konstrukcji przysłupowej z 1874 roku, krytą grubą strzechą z drewnianymi koźlinami na kalenicy.',
        },
        {
          title: 'Wiatrak Koźlak i obejście',
          x: skansen.x + 18,
          z: skansen.z - 6,
          spawnOffset: [10, 12],
          photo: '/images/skansen.webp',
          narration:
            'Obok chałupy zachowano tradycyjną zabudowę gospodarczą: drewniany wiatrak koźlak, kuźnię, stodołę, studnię z żurawiem oraz zabytkowy wóz drabiniasty.',
        },
        {
          title: 'Urząd Gminy i Dawna Spółdzielczość',
          ...urzad,
          narration:
            'W okresie międzywojennym Markowa słynęła w całej Polsce z kółek rolniczych, spółdzielni mleczarskiej, kasy Stefczyka i amatorskich teatrów, w których występowała Wiktoria Ulma.',
        },
        {
          title: 'Dolina Potoku Markówka',
          ...rzeka,
          narration:
            'Potok Markówka wyznacza oś całej wsi od zachodu na wschód. Jej żyzne doliny i łagodne podkarpackie wzgórza sprzyjały uprawie pszenicy, rzepaku i sadów owocowych.',
        },
      ],
    },
    {
      id: 'markowa-dzis',
      name: 'Markowa Dziś — Szkoły i Centrum',
      subtitle: '5 przystanków • codzienne życie mieszkańców',
      stops: [
        {
          title: 'Szkoła Podstawowa nr 1351 i Orlik',
          ...spMain,
          narration:
            'Główna Szkoła Podstawowa imienia Błogosławionej Rodziny Ulmów w centrum Markowej z nowoczesnym kompleksem sportowym Orlik, boiskiem tartanowym i oświetleniem.',
        },
        {
          title: 'Piekarnia „W Starym Młynie”',
          ...piekarnia,
          narration:
            'Jedna z dwóch znanych piekarni w Markowej, ceniona przez mieszkańców za tradycyjny chleb i świeże wypieki tuż przy głównej drodze wojewódzkiej 881.',
        },
        {
          title: 'Poczta i Centrum Handlowe',
          ...poczta,
          narration:
            'Ścisłe centrum usługowe wsi z Urzędem Pocztowym, sklepami i przystankami autobusowymi wzdłuż głównej ulicy Markowej.',
        },
        {
          title: 'Szkoła Filialna Nr 1 (1685)',
          ...filia1,
          narration:
            'Pierwsza ze szkół filialnych zapewniająca edukację najmłodszym mieszkańcom w zachodniej części rozległej wsi.',
        },
        {
          title: 'Szkoła Filialna Nr 2 (1127)',
          ...filia2,
          narration:
            'Druga szkoła filialna w Markowej z własnym boiskiem i placem zabaw — kończymy trasę współczesną po całej miejscowości.',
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

export class TourTrailSystem {
  public readonly group = new THREE.Group();
  private readonly tours: TourDefinition[];
  private ribbonMesh: THREE.Mesh | null = null;
  private beaconGroup: THREE.Group;
  private beaconRing: THREE.Mesh;
  private beaconPillar: THREE.Mesh;
  private activeTour: TourDefinition | null = null;
  private activeStopIdx = 0;

  constructor(tours: TourDefinition[]) {
    this.tours = tours;

    this.beaconGroup = new THREE.Group();
    this.beaconGroup.visible = false;

    const ringGeom = new THREE.RingGeometry(2.6, 3.6, 32);
    ringGeom.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.beaconRing = new THREE.Mesh(ringGeom, ringMat);
    this.beaconRing.position.y = 0.42;

    const pillarGeom = new THREE.CylinderGeometry(0.28, 0.95, 22, 16, 1, true);
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.beaconPillar = new THREE.Mesh(pillarGeom, pillarMat);
    this.beaconPillar.position.y = 11;

    this.beaconGroup.add(this.beaconRing, this.beaconPillar);
    this.group.add(this.beaconGroup);
  }

  public startTour(tourId: string, terrain: TerrainSystem): TourDefinition | null {
    const tour = this.tours.find((t) => t.id === tourId) || null;
    this.stopTour();
    if (!tour || tour.stops.length === 0) return null;

    this.activeTour = tour;
    this.activeStopIdx = 0;
    this.buildRibbon(tour, terrain);
    this.setActiveStop(0, terrain);
    return tour;
  }

  public setActiveStop(index: number, terrain: TerrainSystem): void {
    if (!this.activeTour) return;
    const clamped = Math.max(0, Math.min(this.activeTour.stops.length - 1, index));
    this.activeStopIdx = clamped;
    const s = this.activeTour.stops[clamped];
    this.beaconGroup.position.set(s.x, terrain.getHeightAt(s.x, s.z), s.z);
    this.beaconGroup.visible = true;
  }

  public stopTour(): void {
    this.activeTour = null;
    this.activeStopIdx = 0;
    this.beaconGroup.visible = false;
    if (this.ribbonMesh) {
      this.group.remove(this.ribbonMesh);
      this.ribbonMesh.geometry.dispose();
      (this.ribbonMesh.material as THREE.Material).dispose();
      this.ribbonMesh = null;
    }
  }

  private buildRibbon(tour: TourDefinition, terrain: TerrainSystem): void {
    const pts: [number, number][] = [];
    for (let i = 1; i < tour.stops.length; i++) {
      const a = tour.stops[i - 1];
      const b = tour.stops[i];
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.max(4, Math.ceil(dist / 6));
      const startS = i === 1 ? 0 : 1;
      for (let s = startS; s <= steps; s++) {
        const t = s / steps;
        pts.push([a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t]);
      }
    }
    if (pts.length < 2) return;

    const halfW = 0.72;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [px, pz] = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const dx = next[0] - prev[0];
      const dz = next[1] - prev[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      const y = terrain.getHeightAt(px, pz) + 0.36;
      pos.push(px - nx * halfW, y, pz - nz * halfW);
      pos.push(px + nx * halfW, y, pz + nz * halfW);
      if (i < pts.length - 1) {
        const b = i * 2;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geom.setIndex(idx);
    geom.computeVertexNormals();

    const mat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.ribbonMesh = new THREE.Mesh(geom, mat);
    this.group.add(this.ribbonMesh);
  }

  public getActiveStopIndex(): number {
    return this.activeStopIdx;
  }

  public update(elapsed: number): void {
    if (!this.beaconGroup.visible) return;
    const pulse = 1.0 + Math.sin(elapsed * 3.2) * 0.16;
    this.beaconRing.scale.set(pulse, pulse, 1);
    const pMat = this.beaconPillar.material as THREE.MeshBasicMaterial;
    pMat.opacity = 0.16 + Math.sin(elapsed * 2.4) * 0.08;
  }
}
