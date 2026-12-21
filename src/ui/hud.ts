import {
  LandmarkData,
  MarkowaData,
  PlaceCategory,
  PlaceData,
  TimeOfDay,
  TravelMode,
  WeatherType,
} from '../types';
import { LocationPlaque } from '../world/locationResolver';
import { pointInPolygon } from '../world/terrain';

export interface HudCallbacks {
  onEnterWorld: () => void;
  onToggleCamera: () => boolean;
  onCycleTimeOfDay: () => { mood: TimeOfDay; label: string };
  onCycleWeather: () => { weather: WeatherType; label: string };
  onSelectTravelMode: (mode: TravelMode) => void;
  onToggleMute: () => boolean;
  onTeleportCoords: (x: number, z: number, targetX: number, targetZ: number) => void;
  onSetWaypointCoords: (x: number | null, z: number | null) => void;
  onModalStateChange: (isOpen: boolean) => void;
  onVirtualInput: (forward: number, right: number, ascend: number) => void;
}

const LANDMARK_PHOTOS: Record<string, { src: string; caption: string }> = {
  'muzeum-ulmow': {
    src: '/images/muzeum.webp',
    caption: 'Muzeum Polaków Ratujących Żydów podczas II wojny światowej im. Rodziny Ulmów w Markowej (fot. Wikimedia Commons)',
  },
  'kosciol-sw-doroty': {
    src: '/images/kosciol.webp',
    caption: 'Kościół parafialny pw. św. Doroty w Markowej (fot. Wikimedia Commons)',
  },
  'skansen-markowa': {
    src: '/images/skansen.webp',
    caption: 'Zagroda-Muzeum Wsi Markowa — Skansen (fot. Wikimedia Commons)',
  },
};

const TIMELINE_EVENTS = [
  {
    year: 'ok. 1384',
    title: 'Lokacja wsi Markowa',
    text: 'Za panowania Kazimierza Wielkiego w dolinie potoku Markówka powstaje rozległa wieś łańcuchowa, zasiedlana m.in. przez osadników niemieckich, którzy do XVII w. ulegli całkowitej polonizacji.',
  },
  {
    year: 'ok. 1401',
    title: 'Erygowanie parafii',
    text: 'Powstaje pierwsza drewniana świątynia parafialna w Markowej. Przez stulecia kościół pozostaje sercem życia religijnego i społecznego wsi.',
  },
  {
    year: '1874',
    title: 'Budowa Chałupy Kmiecej',
    text: 'Powstaje tradycyjna rzeszowska chałupa o konstrukcji przysłupowej kryta strzechą — dziś najcenniejszy zabytek markowskiego Skansenu.',
  },
  {
    year: '1904–1910',
    title: 'Kościół pw. św. Doroty',
    text: 'Według projektu Stanisława Majerskiego wzniesiono monumentalny neogotycki kościół murowany z cegły z wysoką wieżą zegarową.',
  },
  {
    year: 'Lata 20.–30. XX w.',
    title: 'Rozkwit spółdzielczości i kultury',
    text: 'Markowa słynie na całą Galicję z kółek rolniczych, spółdzielni mleczarskiej, kasy Stefczyka oraz amatorskich teatrów, w których grała Wiktoria Ulma.',
  },
  {
    year: '24 marca 1944',
    title: 'Męczeństwo Rodziny Ulmów',
    text: 'Niemieccy żandarmi mordują Józefa i Wiktorię Ulmów, ich siedmioro dzieci oraz ośmioro ukrywanych Żydów z rodzin Szallów i Goldmanów.',
  },
  {
    year: '1985',
    title: 'Powstanie Skansenu w Markowej',
    text: 'Z inicjatywy Towarzystwa Przyjaciół Markowej powstaje Zagroda-Muzeum Wsi Markowa na Szlaku Architektury Drewnianej Podkarpacia.',
  },
  {
    year: '2016',
    title: 'Otwarcie Muzeum Polaków Ratujących Żydów',
    text: 'Pierwsze w Polsce muzeum poświęcone Polakom niosącym pomoc Żydom w czasie II wojny światowej, wraz z Sadem Pamięci.',
  },
  {
    year: '10 września 2023',
    title: 'Beatyfikacja Rodziny Ulmów',
    text: 'Historyczna beatyfikacja całej dziewięcioosobowej rodziny w Markowej. Relikwie Błogosławionych spoczywają w kościele św. Doroty.',
  },
];

const STORAGE_KEY = 'markowa3d_discovered_v1';

const CATEGORY_LABELS: Record<PlaceCategory, string> = {
  school: 'Szkoła',
  bakery: 'Piekarnia',
  shop: 'Sklep',
  service: 'Usługi',
};

const ZOOM_LEVELS = [
  { label: 'Cała wieś', span: 0 },
  { label: 'Dzielnica', span: 2600 },
  { label: 'Okolica', span: 1200 },
  { label: 'Ulica', span: 520 },
  { label: 'Blisko', span: 240 },
] as const;

export class HudSystem {
  private readonly data: MarkowaData;
  private readonly callbacks: HudCallbacks;

  private readonly altitudeEl: HTMLElement;
  private readonly speedEl: HTMLElement;
  private readonly questEl: HTMLElement;
  private readonly nearestEl: HTMLElement;
  private readonly plaqueHeaderEl: HTMLElement;
  private readonly plaqueRoadEl: HTMLElement;
  private readonly plaqueDetailEl: HTMLElement;
  private readonly promptEl: HTMLElement;
  private readonly promptTitleEl: HTMLElement;
  private readonly boundaryToastEl: HTMLElement;
  private readonly discoveryToastEl: HTMLElement;
  private readonly crosshairEl: HTMLElement;
  private readonly compassTrackEl: HTMLElement;
  private readonly cameraBtnEl: HTMLButtonElement;
  private readonly timeBtnEl: HTMLButtonElement;
  private readonly weatherBtnEl: HTMLButtonElement;
  private readonly muteBtnEl: HTMLButtonElement;
  private readonly guideDrawerEl: HTMLElement;
  private readonly storyModalEl: HTMLElement;
  private readonly storyPhotoWrapEl: HTMLElement;
  private readonly storyPhotoEl: HTMLImageElement;
  private readonly storyPhotoCaptionEl: HTMLElement;
  private readonly storyEraEl: HTMLElement;
  private readonly storyTitleEl: HTMLElement;
  private readonly storyBodyEl: HTMLElement;
  private readonly storyMetaEl: HTMLElement;
  private readonly minimapWrapEl: HTMLElement;
  private readonly minimapCanvas: HTMLCanvasElement;
  private readonly minimapCtx: CanvasRenderingContext2D;
  private readonly minimapZoomLabelEl: HTMLElement;
  private readonly minimapTooltipEl: HTMLElement;
  private readonly minimapExpandBtn: HTMLElement;
  private readonly modeBtns: Record<TravelMode, HTMLButtonElement>;

  private zoomIndex = 0;
  private isMinimapExpanded = false;
  private lastMapCenterX = 0;
  private lastMapCenterZ = 0;
  private lastMapSpan = 7200;
  private activeLandmark: LandmarkData | null = null;
  private waypointCoords: { id: string; x: number; z: number } | null = null;
  private placeFilter: PlaceCategory | 'all' = 'all';
  private boundaryToastTimer: number | null = null;
  private discoveryToastTimer: number | null = null;
  private isGuideOpen = false;
  private isStoryOpen = false;
  private discovered = new Set<string>();

  constructor(root: HTMLElement, data: MarkowaData, callbacks: HudCallbacks) {
    this.data = data;
    this.callbacks = callbacks;

    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) arr.forEach((id) => this.discovered.add(String(id)));
      }
    } catch {
      // ignore
    }

    const placesCount = (data.places || []).length;

    root.innerHTML = `
      <div class="hud-top-left glass-panel hud-interactive">
        <div class="hud-region-tag">MARKOWA • PODKARPACIE</div>
        <div class="hud-title">Wieś Markowa 3D</div>
        <div class="hud-meta-row">
          <span class="hud-meta-pill" id="hud-altitude">243 m n.p.m.</span>
          <span class="hud-meta-pill" id="hud-speed">0 km/h</span>
          <span class="hud-meta-pill accent" id="hud-quest">Odkryto: 0/9</span>
        </div>
        <div class="hud-nearest" id="hud-nearest">Centrum Markowej</div>
      </div>

      <div class="street-plaque" id="hud-street-plaque">
        <div class="plaque-header" id="plaque-header">MARKOWA • FOLWARCZNE</div>
        <div class="plaque-road" id="plaque-road">Droga Główna (DW 881)</div>
        <div class="plaque-detail" id="plaque-detail">Markowa • 37-120</div>
      </div>

      <div class="hud-compass glass-panel" aria-hidden="true">
        <div class="compass-viewport">
          <div class="compass-track" id="compass-track"></div>
          <div class="compass-center-pin"></div>
        </div>
      </div>

      <div class="hud-top-center">
        <div class="discovery-toast" id="hud-discovery-toast"></div>
        <div class="boundary-toast" id="hud-boundary-toast">
          Dotarłeś do granicy wsi Markowa — pozostajemy wyłącznie na jej terenie
        </div>
        <button class="prompt-pill hud-interactive" id="hud-prompt" style="display:none;">
          <span class="key-kbd">E</span>
          <span id="hud-prompt-title">Poznaj historię miejsca</span>
        </button>
      </div>

      <div class="hud-minimap-wrap glass-panel hud-interactive" id="minimap-wrap">
        <canvas class="minimap-canvas" id="minimap-canvas" width="368" height="368" title="Kliknij, aby się przenieść • PPM: ustaw cel • Kółko: przybliż"></canvas>
        <div class="minimap-tooltip" id="minimap-tooltip">Kliknij na mapę, aby się przenieść</div>
        <div class="minimap-legend">
          <span>🟡 Zabytki</span>
          <span>🔵 Szkoły</span>
          <span>🟠 Sklepy / Piekarnie</span>
          <span>🟢 Usługi</span>
          <span>• Klik = teleport • PPM = cel</span>
        </div>
        <div class="minimap-footer">
          <div class="minimap-zoom-controls">
            <button class="minimap-zoom-btn" id="minimap-zoom-out" title="Oddal">−</button>
            <button class="minimap-zoom-btn label" id="minimap-zoom-label" title="Zmień tryb przybliżenia">Cała wieś</button>
            <button class="minimap-zoom-btn" id="minimap-zoom-in" title="Przybliż">+</button>
          </div>
          <button class="minimap-zoom-btn" id="minimap-expand-btn" title="Powiększ / zmniejsz mapę [Tab]">⤢ Duża</button>
        </div>
      </div>

      <div class="crosshair" id="hud-crosshair"></div>

      <div class="hud-bottom-left glass-panel">
        <span class="ctrl-item"><strong>WASD</strong> ruch</span>
        <span class="ctrl-item"><strong>Shift</strong> szybko</span>
        <span class="ctrl-item"><strong>Spacja/C</strong> góra/dół</span>
        <span class="ctrl-item"><strong>1/2/3/4</strong> pieszo/rower/UFO/auto</span>
        <span class="ctrl-item"><strong>Mysz</strong> obrót</span>
        <span class="ctrl-item"><strong>E</strong> historia</span>
      </div>

      <div class="hud-bottom-right hud-interactive">
        <div class="mode-group glass-panel">
          <button class="mode-btn active" id="mode-walk" title="Spacer pieszo [1]">🚶 1</button>
          <button class="mode-btn" id="mode-bike" title="Rower [2]">🚲 2</button>
          <button class="mode-btn" id="mode-drone" title="Statek UFO [3]">🛸 3</button>
          <button class="mode-btn" id="mode-car" title="Samochód [4]">🚗 4</button>
        </div>
        <button class="hud-btn hud-btn-accent" id="btn-guide">📍 Przewodnik [M]</button>
        <button class="hud-btn" id="btn-camera" title="Przełącz kamerę [V]">🎥 3. os. [V]</button>
        <button class="hud-btn" id="btn-time" title="Zmień porę dnia [T]">☀️ Popołudnie [T]</button>
        <button class="hud-btn" id="btn-weather" title="Zmień pogodę [G]">🌤️ Pogodnie [G]</button>
        <button class="hud-btn" id="btn-mute" title="Wycisz dźwięki [N]">🔊</button>
      </div>

      <aside class="guide-drawer hud-interactive" id="guide-drawer">
        <div class="drawer-header">
          <h2>Przewodnik po Markowej</h2>
          <button class="close-btn" id="btn-close-guide" aria-label="Zamknij">✕</button>
        </div>
        <div class="drawer-tabs">
          <button class="tab-btn active" id="tab-landmarks">Zabytki (9)</button>
          <button class="tab-btn" id="tab-places">Szkoły i Usługi (${placesCount})</button>
          <button class="tab-btn" id="tab-timeline">Oś czasu</button>
        </div>
        <div id="panel-landmarks" class="drawer-panel active">
          <div class="history-intro">
            <strong>Markowa</strong> (pow. łańcucki) — zał. w XIV w. Odwiedź 9 miejsc historycznych lub kliknij <strong>Ustaw cel</strong>, aby naprowadzić kompas i promień świetlny.
          </div>
          <div class="landmark-list" id="landmark-list"></div>
        </div>
        <div id="panel-places" class="drawer-panel">
          <div class="filter-chips" id="place-filter-chips">
            <button class="chip-btn active" data-cat="all">Wszystkie (${placesCount})</button>
            <button class="chip-btn" data-cat="school">Szkoły (3)</button>
            <button class="chip-btn" data-cat="bakery">Piekarnie (2)</button>
            <button class="chip-btn" data-cat="shop">Sklepy</button>
            <button class="chip-btn" data-cat="service">Usługi</button>
          </div>
          <div class="landmark-list" id="places-list"></div>
        </div>
        <div id="panel-timeline" class="drawer-panel">
          <div class="timeline-list" id="timeline-list"></div>
        </div>
      </aside>

      <div class="touch-controls hud-interactive" id="touch-controls" aria-label="Sterowanie dotykowe">
        <div class="touch-dpad">
          <button class="touch-btn up" data-vkey="fwd" aria-label="Naprzód">▲</button>
          <button class="touch-btn left" data-vkey="left" aria-label="W lewo">◀</button>
          <button class="touch-btn right" data-vkey="right" aria-label="W prawo">▶</button>
          <button class="touch-btn down" data-vkey="back" aria-label="Do tyłu">▼</button>
        </div>
        <div class="touch-vert">
          <button class="touch-btn" data-vkey="up" aria-label="W górę">⬆</button>
          <button class="touch-btn" data-vkey="down" aria-label="W dół">⬇</button>
        </div>
      </div>

      <div class="story-modal-backdrop hud-interactive" id="story-modal">
        <div class="story-modal">
          <div class="story-photo-wrap" id="story-photo-wrap" style="display:none;">
            <img class="story-photo" id="story-photo" alt="" loading="lazy" />
            <div class="story-photo-caption" id="story-photo-caption"></div>
          </div>
          <span class="era-badge" id="story-era"></span>
          <h2 id="story-title"></h2>
          <p id="story-body"></p>
          <div class="story-modal-footer">
            <span id="story-meta"></span>
            <button class="mini-btn primary" id="btn-close-story">Zamknij [Esc / E]</button>
          </div>
        </div>
      </div>

      <div class="welcome-overlay hud-interactive" id="welcome-overlay">
        <div class="welcome-card">
          <div class="hud-region-tag">WOJEWÓDZTWO PODKARPACKIE • POWIAT ŁAŃCUCKI</div>
          <h1>Markowa w 3D</h1>
          <p>
            Interaktywna rekonstrukcja wsi <strong>Markowa</strong> z ortofotomapą Geoportalu, rzeźbą terenu, zabytkami, <strong>3 szkołami, piekarniami, sklepami i punktami usługowymi</strong> oraz tabliczką aktualnej części wsi i drogi.
          </p>
          <div class="welcome-stats">
            <div class="stat-box">
              <strong>${data.meta.stats.buildings.toLocaleString('pl-PL')}</strong>
              <span>budynków</span>
            </div>
            <div class="stat-box">
              <strong>${placesCount}</strong>
              <span>szkół i usług</span>
            </div>
            <div class="stat-box">
              <strong>${data.meta.stats.trees.toLocaleString('pl-PL')}</strong>
              <span>drzew i sadów</span>
            </div>
          </div>
          <button class="enter-btn" id="btn-enter-world">Wejdź do Markowej i zacznij zwiedzanie</button>
        </div>
      </div>
    `;

    this.altitudeEl = root.querySelector('#hud-altitude')!;
    this.speedEl = root.querySelector('#hud-speed')!;
    this.questEl = root.querySelector('#hud-quest')!;
    this.nearestEl = root.querySelector('#hud-nearest')!;
    this.plaqueHeaderEl = root.querySelector('#plaque-header')!;
    this.plaqueRoadEl = root.querySelector('#plaque-road')!;
    this.plaqueDetailEl = root.querySelector('#plaque-detail')!;
    this.promptEl = root.querySelector('#hud-prompt')!;
    this.promptTitleEl = root.querySelector('#hud-prompt-title')!;
    this.boundaryToastEl = root.querySelector('#hud-boundary-toast')!;
    this.discoveryToastEl = root.querySelector('#hud-discovery-toast')!;
    this.crosshairEl = root.querySelector('#hud-crosshair')!;
    this.compassTrackEl = root.querySelector('#compass-track')!;
    this.cameraBtnEl = root.querySelector('#btn-camera')!;
    this.timeBtnEl = root.querySelector('#btn-time')!;
    this.weatherBtnEl = root.querySelector('#btn-weather')!;
    this.muteBtnEl = root.querySelector('#btn-mute')!;
    this.guideDrawerEl = root.querySelector('#guide-drawer')!;
    this.storyModalEl = root.querySelector('#story-modal')!;
    this.storyPhotoWrapEl = root.querySelector('#story-photo-wrap')!;
    this.storyPhotoEl = root.querySelector('#story-photo')!;
    this.storyPhotoCaptionEl = root.querySelector('#story-photo-caption')!;
    this.storyEraEl = root.querySelector('#story-era')!;
    this.storyTitleEl = root.querySelector('#story-title')!;
    this.storyBodyEl = root.querySelector('#story-body')!;
    this.storyMetaEl = root.querySelector('#story-meta')!;
    this.minimapWrapEl = root.querySelector('#minimap-wrap')!;
    this.minimapCanvas = root.querySelector('#minimap-canvas')!;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.minimapZoomLabelEl = root.querySelector('#minimap-zoom-label')!;
    this.minimapTooltipEl = root.querySelector('#minimap-tooltip')!;
    this.minimapExpandBtn = root.querySelector('#minimap-expand-btn')!;
    this.modeBtns = {
      walk: root.querySelector('#mode-walk')!,
      bike: root.querySelector('#mode-bike')!,
      drone: root.querySelector('#mode-drone')!,
      car: root.querySelector('#mode-car')!,
    };

    this.populateGuideList();
    this.populatePlacesList();
    this.populateTimeline();
    this.updateQuestBadge();
    this.bindEvents(root);
  }

  private saveDiscovered(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...this.discovered]));
    } catch {
      // ignore
    }
  }

  private updateQuestBadge(): void {
    this.questEl.textContent = `Odkryto: ${this.discovered.size}/${this.data.landmarks.length}`;
  }

  private markDiscovered(lm: LandmarkData): void {
    if (this.discovered.has(lm.id)) return;
    this.discovered.add(lm.id);
    this.saveDiscovered();
    this.updateQuestBadge();
    this.populateGuideList();

    this.discoveryToastEl.textContent = `✨ Odkryto: ${lm.name} (${this.discovered.size}/${this.data.landmarks.length})`;
    this.discoveryToastEl.classList.add('visible');
    if (this.discoveryToastTimer !== null) {
      window.clearTimeout(this.discoveryToastTimer);
    }
    this.discoveryToastTimer = window.setTimeout(() => {
      this.discoveryToastEl.classList.remove('visible');
    }, 3400);
  }

  private populateGuideList(): void {
    const listEl = document.getElementById('landmark-list');
    if (!listEl) return;
    listEl.innerHTML = '';
    for (const lm of this.data.landmarks) {
      const isFound = this.discovered.has(lm.id);
      const isTarget = this.waypointCoords?.id === lm.id;
      const card = document.createElement('div');
      card.className = `landmark-card${isFound ? ' discovered' : ''}`;
      card.innerHTML = `
        <div class="landmark-card-top">
          <h3>${isFound ? '✓ ' : ''}${lm.name}</h3>
          <span class="era-badge">${lm.era}</span>
        </div>
        <p>${lm.shortDesc}</p>
        <div class="landmark-actions">
          <button class="mini-btn primary" data-go="${lm.id}">Idź tutaj</button>
          <button class="mini-btn" data-target="${lm.id}">${isTarget ? 'Usuń cel' : 'Ustaw cel'}</button>
          <button class="mini-btn" data-read="${lm.id}">Historia</button>
        </div>
      `;
      card.querySelector(`[data-go="${lm.id}"]`)!.addEventListener('click', () => {
        this.callbacks.onTeleportCoords(
          lm.x + lm.spawnOffset[0],
          lm.z + lm.spawnOffset[1],
          lm.x,
          lm.z
        );
        this.markDiscovered(lm);
        this.toggleGuide(false);
      });
      card.querySelector(`[data-target="${lm.id}"]`)!.addEventListener('click', () => {
        if (this.waypointCoords?.id === lm.id) {
          this.waypointCoords = null;
          this.callbacks.onSetWaypointCoords(null, null);
        } else {
          this.waypointCoords = { id: lm.id, x: lm.x, z: lm.z };
          this.callbacks.onSetWaypointCoords(lm.x, lm.z);
        }
        this.populateGuideList();
        this.populatePlacesList();
      });
      card.querySelector(`[data-read="${lm.id}"]`)!.addEventListener('click', () => {
        this.openStory(lm);
      });
      listEl.appendChild(card);
    }
  }

  private populatePlacesList(): void {
    const listEl = document.getElementById('places-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    const filtered = (this.data.places || []).filter(
      (p: PlaceData) => this.placeFilter === 'all' || p.category === this.placeFilter
    );

    for (const p of filtered) {
      const isTarget = this.waypointCoords?.id === p.id;
      const card = document.createElement('div');
      card.className = 'landmark-card';
      card.innerHTML = `
        <div class="landmark-card-top">
          <h3>${p.name}</h3>
          <span class="era-badge">${CATEGORY_LABELS[p.category]}</span>
        </div>
        <p><strong>${p.address}</strong> (${p.hamlet}) — ${p.desc}</p>
        <div class="landmark-actions">
          <button class="mini-btn primary" data-pgo="${p.id}">Idź tutaj</button>
          <button class="mini-btn" data-ptarget="${p.id}">${isTarget ? 'Usuń cel' : 'Ustaw cel'}</button>
        </div>
      `;
      card.querySelector(`[data-pgo="${p.id}"]`)!.addEventListener('click', () => {
        this.callbacks.onTeleportCoords(
          p.x + p.spawnOffset[0],
          p.z + p.spawnOffset[1],
          p.x,
          p.z
        );
        this.toggleGuide(false);
      });
      card.querySelector(`[data-ptarget="${p.id}"]`)!.addEventListener('click', () => {
        if (this.waypointCoords?.id === p.id) {
          this.waypointCoords = null;
          this.callbacks.onSetWaypointCoords(null, null);
        } else {
          this.waypointCoords = { id: p.id, x: p.x, z: p.z };
          this.callbacks.onSetWaypointCoords(p.x, p.z);
        }
        this.populateGuideList();
        this.populatePlacesList();
      });
      listEl.appendChild(card);
    }
  }

  private populateTimeline(): void {
    const tlEl = document.getElementById('timeline-list');
    if (!tlEl) return;
    tlEl.innerHTML = '';
    for (const ev of TIMELINE_EVENTS) {
      const item = document.createElement('div');
      item.className = 'timeline-item';
      item.innerHTML = `
        <div class="timeline-year">${ev.year}</div>
        <div class="timeline-content">
          <h4>${ev.title}</h4>
          <p>${ev.text}</p>
        </div>
      `;
      tlEl.appendChild(item);
    }
  }

  private selectMode(mode: TravelMode): void {
    (Object.keys(this.modeBtns) as TravelMode[]).forEach((m) => {
      this.modeBtns[m].classList.toggle('active', m === mode);
    });
    this.callbacks.onSelectTravelMode(mode);
  }

  private bindEvents(root: HTMLElement): void {
    const welcomeEl = root.querySelector('#welcome-overlay') as HTMLElement;
    root.querySelector('#btn-enter-world')!.addEventListener('click', () => {
      welcomeEl.style.display = 'none';
      this.callbacks.onEnterWorld();
    });

    this.modeBtns.walk.addEventListener('click', () => this.selectMode('walk'));
    this.modeBtns.bike.addEventListener('click', () => this.selectMode('bike'));
    this.modeBtns.drone.addEventListener('click', () => this.selectMode('drone'));
    this.modeBtns.car.addEventListener('click', () => this.selectMode('car'));

    this.cameraBtnEl.addEventListener('click', () => {
      const fp = this.callbacks.onToggleCamera();
      this.updateCameraLabel(fp);
    });

    this.timeBtnEl.addEventListener('click', () => {
      const res = this.callbacks.onCycleTimeOfDay();
      this.timeBtnEl.textContent = `☀️ ${res.label} [T]`;
    });

    this.weatherBtnEl.addEventListener('click', () => {
      const res = this.callbacks.onCycleWeather();
      this.weatherBtnEl.textContent = `🌤️ ${res.label} [G]`;
    });

    this.muteBtnEl.addEventListener('click', () => {
      const muted = this.callbacks.onToggleMute();
      this.muteBtnEl.textContent = muted ? '🔇' : '🔊';
    });

    root.querySelector('#btn-guide')!.addEventListener('click', () => this.toggleGuide());
    root.querySelector('#btn-close-guide')!.addEventListener('click', () => this.toggleGuide(false));

    // 3 Guide tabs
    const tabs = [
      { btn: root.querySelector('#tab-landmarks')!, panel: root.querySelector('#panel-landmarks')! },
      { btn: root.querySelector('#tab-places')!, panel: root.querySelector('#panel-places')! },
      { btn: root.querySelector('#tab-timeline')!, panel: root.querySelector('#panel-timeline')! },
    ];
    tabs.forEach((t) => {
      t.btn.addEventListener('click', () => {
        tabs.forEach((other) => {
          other.btn.classList.toggle('active', other === t);
          other.panel.classList.toggle('active', other === t);
        });
      });
    });

    // Place category filter chips
    root.querySelectorAll('#place-filter-chips .chip-btn').forEach((chip) => {
      chip.addEventListener('click', () => {
        root.querySelectorAll('#place-filter-chips .chip-btn').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        this.placeFilter = (chip.getAttribute('data-cat') as PlaceCategory | 'all') || 'all';
        this.populatePlacesList();
      });
    });

    this.promptEl.addEventListener('click', () => {
      if (this.activeLandmark) this.openStory(this.activeLandmark);
    });

    root.querySelector('#btn-close-story')!.addEventListener('click', () => this.closeStory());

    // Mobile touch D-pad & altitude buttons
    const activeTouchKeys = new Set<string>();
    const emitVirtual = () => {
      const fwd = (activeTouchKeys.has('fwd') ? 1 : 0) - (activeTouchKeys.has('back') ? 1 : 0);
      const right = (activeTouchKeys.has('right') ? 1 : 0) - (activeTouchKeys.has('left') ? 1 : 0);
      const asc = (activeTouchKeys.has('up') ? 1 : 0) - (activeTouchKeys.has('down') ? 1 : 0);
      this.callbacks.onVirtualInput(fwd, right, asc);
    };
    root.querySelectorAll('#touch-controls .touch-btn').forEach((btn) => {
      const key = btn.getAttribute('data-vkey');
      if (!key) return;
      const press = (e: Event) => {
        e.preventDefault();
        activeTouchKeys.add(key);
        btn.classList.add('pressed');
        emitVirtual();
      };
      const release = (e: Event) => {
        e.preventDefault();
        if (activeTouchKeys.delete(key)) {
          btn.classList.remove('pressed');
          emitVirtual();
        }
      };
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    });
    window.addEventListener('blur', () => {
      if (activeTouchKeys.size > 0) {
        activeTouchKeys.clear();
        root.querySelectorAll('#touch-controls .touch-btn.pressed').forEach((b) => b.classList.remove('pressed'));
        emitVirtual();
      }
    });

    const setZoomIndex = (next: number): void => {
      this.zoomIndex = Math.max(0, Math.min(ZOOM_LEVELS.length - 1, next));
      this.minimapZoomLabelEl.textContent = ZOOM_LEVELS[this.zoomIndex].label;
    };

    root.querySelector('#minimap-zoom-out')!.addEventListener('click', () => {
      setZoomIndex(this.zoomIndex - 1);
    });
    root.querySelector('#minimap-zoom-in')!.addEventListener('click', () => {
      setZoomIndex(this.zoomIndex + 1);
    });
    this.minimapZoomLabelEl.addEventListener('click', () => {
      setZoomIndex((this.zoomIndex + 1) % ZOOM_LEVELS.length);
    });
    this.minimapExpandBtn.addEventListener('click', () => {
      this.toggleMinimapExpanded();
    });

    this.minimapCanvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        setZoomIndex(this.zoomIndex + (e.deltaY < 0 ? 1 : -1));
      },
      { passive: false }
    );

    const canvasToWorld = (e: MouseEvent): { wx: number; wz: number; cssX: number; cssY: number; rect: DOMRect } => {
      const rect = this.minimapCanvas.getBoundingClientRect();
      const cssX = e.clientX - rect.left;
      const cssY = e.clientY - rect.top;
      const wx = this.lastMapCenterX + (cssX / rect.width - 0.5) * this.lastMapSpan;
      const wz = this.lastMapCenterZ + (cssY / rect.height - 0.5) * this.lastMapSpan;
      return { wx, wz, cssX, cssY, rect };
    };

    const findHoveredTarget = (
      cssX: number,
      cssY: number,
      rect: DOMRect
    ): {
      kind: 'landmark' | 'place';
      id: string;
      name: string;
      x: number;
      z: number;
      spawnOffset: [number, number];
      lm?: LandmarkData;
    } | null => {
      const worldPerPx = this.lastMapSpan / rect.width;
      const hitWorldR = 12 * worldPerPx;
      const clickWX = this.lastMapCenterX + (cssX / rect.width - 0.5) * this.lastMapSpan;
      const clickWZ = this.lastMapCenterZ + (cssY / rect.height - 0.5) * this.lastMapSpan;

      let best: ReturnType<typeof findHoveredTarget> = null;
      let bestD = hitWorldR;

      for (const lm of this.data.landmarks) {
        const d = Math.hypot(lm.x - clickWX, lm.z - clickWZ);
        if (d < bestD) {
          bestD = d;
          best = {
            kind: 'landmark',
            id: lm.id,
            name: lm.name,
            x: lm.x,
            z: lm.z,
            spawnOffset: lm.spawnOffset,
            lm,
          };
        }
      }
      for (const p of this.data.places || []) {
        const d = Math.hypot(p.x - clickWX, p.z - clickWZ);
        if (d < bestD) {
          bestD = d;
          best = {
            kind: 'place',
            id: p.id,
            name: p.name,
            x: p.x,
            z: p.z,
            spawnOffset: p.spawnOffset,
          };
        }
      }
      return best;
    };

    this.minimapCanvas.addEventListener('mousemove', (e) => {
      const { wx, wz, cssX, cssY, rect } = canvasToWorld(e);
      const hit = findHoveredTarget(cssX, cssY, rect);
      if (hit) {
        this.minimapTooltipEl.textContent = `${hit.name} (kliknij, aby przejść)`;
        return;
      }
      if (!pointInPolygon(wx, wz, this.data.boundary)) {
        this.minimapTooltipEl.textContent = 'Poza granicą wsi Markowa';
        return;
      }
      let hamlet = 'Markowa';
      let bestD = Infinity;
      for (const h of this.data.hamlets || []) {
        const d = Math.hypot(wx - h.x, wz - h.z);
        if (d < bestD) {
          bestD = d;
          hamlet = h.name;
        }
      }
      this.minimapTooltipEl.textContent = `${hamlet} • Klik: idź • PPM: cel`;
    });

    this.minimapCanvas.addEventListener('mouseleave', () => {
      this.minimapTooltipEl.textContent = 'Kliknij na mapę, aby się przenieść';
    });

    this.minimapCanvas.addEventListener('click', (e) => {
      const { wx, wz, cssX, cssY, rect } = canvasToWorld(e);
      const hit = findHoveredTarget(cssX, cssY, rect);

      if (e.shiftKey) {
        const tx = hit ? hit.x : wx;
        const tz = hit ? hit.z : wz;
        if (!pointInPolygon(tx, tz, this.data.boundary)) {
          this.showBoundaryWarning();
          return;
        }
        this.waypointCoords = { id: hit?.id || 'map-pin', x: tx, z: tz };
        this.callbacks.onSetWaypointCoords(tx, tz);
        this.populateGuideList();
        this.populatePlacesList();
        return;
      }

      if (hit) {
        this.callbacks.onTeleportCoords(
          hit.x + hit.spawnOffset[0],
          hit.z + hit.spawnOffset[1],
          hit.x,
          hit.z
        );
        if (hit.lm) this.markDiscovered(hit.lm);
        if (this.isMinimapExpanded) this.toggleMinimapExpanded(false);
        return;
      }

      if (!pointInPolygon(wx, wz, this.data.boundary)) {
        this.showBoundaryWarning();
        return;
      }
      this.callbacks.onTeleportCoords(wx, wz, wx, wz);
      if (this.isMinimapExpanded) this.toggleMinimapExpanded(false);
    });

    this.minimapCanvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const { wx, wz, cssX, cssY, rect } = canvasToWorld(e);
      const hit = findHoveredTarget(cssX, cssY, rect);
      const tx = hit ? hit.x : wx;
      const tz = hit ? hit.z : wz;
      if (!pointInPolygon(tx, tz, this.data.boundary)) {
        this.showBoundaryWarning();
        return;
      }
      this.waypointCoords = { id: hit?.id || 'map-pin', x: tx, z: tz };
      this.callbacks.onSetWaypointCoords(tx, tz);
      this.populateGuideList();
      this.populatePlacesList();
      this.minimapTooltipEl.textContent = `Ustawiono cel: ${hit ? hit.name : 'punkt na mapie'}`;
    });

    window.addEventListener('keydown', (e) => {
      if (welcomeEl.style.display !== 'none') return;

      if (e.code === 'Digit1') {
        this.selectMode('walk');
      } else if (e.code === 'Digit2') {
        this.selectMode('bike');
      } else if (e.code === 'Digit3') {
        this.selectMode('drone');
      } else if (e.code === 'Digit4') {
        this.selectMode('car');
      } else if (e.code === 'KeyV') {
        const fp = this.callbacks.onToggleCamera();
        this.updateCameraLabel(fp);
      } else if (e.code === 'KeyT') {
        const res = this.callbacks.onCycleTimeOfDay();
        this.timeBtnEl.textContent = `☀️ ${res.label} [T]`;
      } else if (e.code === 'KeyG') {
        const res = this.callbacks.onCycleWeather();
        this.weatherBtnEl.textContent = `🌤️ ${res.label} [G]`;
      } else if (e.code === 'KeyN') {
        const muted = this.callbacks.onToggleMute();
        this.muteBtnEl.textContent = muted ? '🔇' : '🔊';
      } else if (e.code === 'KeyM') {
        if (this.isStoryOpen) this.closeStory();
        this.toggleGuide();
      } else if (e.code === 'KeyE') {
        if (this.isStoryOpen) {
          this.closeStory();
        } else if (this.activeLandmark) {
          this.openStory(this.activeLandmark);
        }
      } else if (e.code === 'Tab') {
        e.preventDefault();
        this.toggleMinimapExpanded();
      } else if (e.code === 'Escape') {
        if (this.isStoryOpen) this.closeStory();
        else if (this.isMinimapExpanded) this.toggleMinimapExpanded(false);
        else if (this.isGuideOpen) this.toggleGuide(false);
      }
    });
  }

  private updateCameraLabel(isFirstPerson: boolean): void {
    this.cameraBtnEl.textContent = isFirstPerson ? '🎥 1. os. [V]' : '🎥 3. os. [V]';
    this.crosshairEl.classList.toggle('visible', isFirstPerson);
  }

  public toggleMinimapExpanded(force?: boolean): void {
    this.isMinimapExpanded = force !== undefined ? force : !this.isMinimapExpanded;
    this.minimapWrapEl.classList.toggle('expanded', this.isMinimapExpanded);
    this.minimapExpandBtn.textContent = this.isMinimapExpanded ? '⤡ Mała' : '⤢ Duża';
    const targetRes = this.isMinimapExpanded ? 1000 : 368;
    if (this.minimapCanvas.width !== targetRes) {
      this.minimapCanvas.width = targetRes;
      this.minimapCanvas.height = targetRes;
    }
    this.callbacks.onModalStateChange(
      this.isGuideOpen || this.isStoryOpen || this.isMinimapExpanded
    );
  }

  public toggleGuide(force?: boolean): void {
    this.isGuideOpen = force !== undefined ? force : !this.isGuideOpen;
    if (this.isGuideOpen && this.isMinimapExpanded) {
      this.isMinimapExpanded = false;
      this.minimapWrapEl.classList.remove('expanded');
      this.minimapExpandBtn.textContent = '⤢ Duża';
      this.minimapCanvas.width = 368;
      this.minimapCanvas.height = 368;
    }
    this.guideDrawerEl.classList.toggle('open', this.isGuideOpen);
    this.callbacks.onModalStateChange(
      this.isGuideOpen || this.isStoryOpen || this.isMinimapExpanded
    );
  }

  public openStory(lm: LandmarkData): void {
    this.markDiscovered(lm);
    this.isStoryOpen = true;
    const photo = LANDMARK_PHOTOS[lm.id];
    if (photo) {
      this.storyPhotoEl.src = photo.src;
      this.storyPhotoEl.alt = lm.name;
      this.storyPhotoCaptionEl.textContent = photo.caption;
      this.storyPhotoWrapEl.style.display = 'block';
    } else {
      this.storyPhotoWrapEl.style.display = 'none';
      this.storyPhotoEl.removeAttribute('src');
    }
    this.storyEraEl.textContent = lm.era;
    this.storyTitleEl.textContent = lm.name;
    this.storyBodyEl.textContent = lm.fullHistory;
    this.storyMetaEl.textContent = `Markowa • kategoria: ${lm.category}`;
    this.storyModalEl.classList.add('open');
    this.callbacks.onModalStateChange(true);
  }

  public closeStory(): void {
    this.isStoryOpen = false;
    this.storyModalEl.classList.remove('open');
    this.callbacks.onModalStateChange(this.isGuideOpen);
  }

  public showBoundaryWarning(): void {
    this.boundaryToastEl.classList.add('visible');
    if (this.boundaryToastTimer !== null) {
      window.clearTimeout(this.boundaryToastTimer);
    }
    this.boundaryToastTimer = window.setTimeout(() => {
      this.boundaryToastEl.classList.remove('visible');
    }, 2800);
  }

  private updateCompass(px: number, pz: number, yaw: number): void {
    const bearingDeg = (((-yaw * 180) / Math.PI) % 360 + 360) % 360;
    const dirs: [number, string][] = [
      [0, 'N'],
      [45, 'NE'],
      [90, 'E'],
      [135, 'SE'],
      [180, 'S'],
      [225, 'SW'],
      [270, 'W'],
      [315, 'NW'],
    ];

    const pxPerDeg = 2.0;
    const items: string[] = [];

    for (const [deg, label] of dirs) {
      let diff = deg - bearingDeg;
      if (diff > 180) diff -= 360;
      if (diff < -180) diff += 360;
      if (Math.abs(diff) <= 68) {
        items.push(
          `<span class="compass-dir" style="left:calc(50% + ${(diff * pxPerDeg).toFixed(1)}px)">${label}</span>`
        );
      }
    }

    for (const lm of this.data.landmarks) {
      const dx = lm.x - px;
      const dz = lm.z - pz;
      const d = Math.hypot(dx, dz);
      if (d < 4) continue;
      const lmDeg = (((Math.atan2(dx, -dz) * 180) / Math.PI) % 360 + 360) % 360;
      let diff = lmDeg - bearingDeg;
      if (diff > 180) diff -= 360;
      if (diff < -180) diff += 360;
      if (Math.abs(diff) <= 68) {
        const isTarget = this.waypointCoords?.id === lm.id;
        items.push(
          `<span class="compass-marker${isTarget ? ' target' : ''}" style="left:calc(50% + ${(diff * pxPerDeg).toFixed(1)}px)">◆</span>`
        );
      }
    }

    if (this.waypointCoords && !this.data.landmarks.some((l) => l.id === this.waypointCoords!.id)) {
      const dx = this.waypointCoords.x - px;
      const dz = this.waypointCoords.z - pz;
      const lmDeg = (((Math.atan2(dx, -dz) * 180) / Math.PI) % 360 + 360) % 360;
      let diff = lmDeg - bearingDeg;
      if (diff > 180) diff -= 360;
      if (diff < -180) diff += 360;
      if (Math.abs(diff) <= 68) {
        items.push(
          `<span class="compass-marker target" style="left:calc(50% + ${(diff * pxPerDeg).toFixed(1)}px)">◆</span>`
        );
      }
    }

    this.compassTrackEl.innerHTML = items.join('');
  }

  public update(
    playerX: number,
    playerZ: number,
    playerYaw: number,
    altitudeMeters: number,
    speedKmh: number,
    plaque: LocationPlaque
  ): void {
    this.altitudeEl.textContent = `${Math.round(altitudeMeters)} m n.p.m.`;
    this.speedEl.textContent = `${speedKmh} km/h`;

    this.plaqueHeaderEl.textContent = `MARKOWA • ${plaque.hamlet.toUpperCase()}`;
    this.plaqueRoadEl.textContent = plaque.roadTitle;
    this.plaqueDetailEl.textContent = plaque.detailLine;

    let nearest: LandmarkData | null = null;
    let nearestDist = Infinity;
    for (const lm of this.data.landmarks) {
      const px = lm.x + lm.spawnOffset[0] * 0.55;
      const pz = lm.z + lm.spawnOffset[1] * 0.55;
      const d = Math.min(
        Math.hypot(playerX - lm.x, playerZ - lm.z),
        Math.hypot(playerX - px, playerZ - pz)
      );
      if (d < nearestDist) {
        nearestDist = d;
        nearest = lm;
      }
    }

    if (nearest) {
      this.nearestEl.textContent = `Zabytek: ${nearest.name} (${Math.round(nearestDist)} m)`;
      if (nearestDist <= 20) {
        this.markDiscovered(nearest);
      }
    }

    if (this.waypointCoords && Math.hypot(playerX - this.waypointCoords.x, playerZ - this.waypointCoords.z) <= 20) {
      this.waypointCoords = null;
      this.callbacks.onSetWaypointCoords(null, null);
      this.populateGuideList();
      this.populatePlacesList();
    }

    if (nearest && nearestDist <= 20) {
      this.activeLandmark = nearest;
      this.promptTitleEl.textContent = `Poznaj historię: ${nearest.name}`;
      this.promptEl.style.display = 'flex';
    } else {
      this.activeLandmark = null;
      this.promptEl.style.display = 'none';
    }

    this.updateCompass(playerX, playerZ, playerYaw);
    this.drawMinimap(playerX, playerZ, playerYaw);
  }

  private drawMinimap(px: number, pz: number, yaw: number): void {
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#0c1319';
    ctx.fillRect(0, 0, w, h);

    const { minX, maxX, minZ, maxZ } = this.data.meta;
    const level = ZOOM_LEVELS[this.zoomIndex];
    const fullSpan = Math.max(maxX - minX, maxZ - minZ) * 1.08;
    const span = level.span === 0 ? fullSpan : level.span;
    const cxWorld = level.span === 0 ? (minX + maxX) * 0.5 : px;
    const czWorld = level.span === 0 ? (minZ + maxZ) * 0.5 : pz;

    this.lastMapCenterX = cxWorld;
    this.lastMapCenterZ = czWorld;
    this.lastMapSpan = span;

    const toMapX = (wx: number) => w * 0.5 + ((wx - cxWorld) / span) * w;
    const toMapY = (wz: number) => h * 0.5 + ((wz - czWorld) / span) * h;

    ctx.beginPath();
    this.data.boundary.forEach(([bx, bz], i) => {
      const mx = toMapX(bx);
      const my = toMapY(bz);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(72, 107, 64, 0.28)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(234, 179, 8, 0.78)';
    ctx.lineWidth = this.isMinimapExpanded ? 3 : 2;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(74, 155, 204, 0.65)';
    ctx.lineWidth = span <= 600 ? 3.2 : 1.6;
    for (const ww of this.data.waterways) {
      if (ww.p.length < 2) continue;
      ctx.beginPath();
      ww.p.forEach(([x, z], i) => {
        if (i === 0) ctx.moveTo(toMapX(x), toMapY(z));
        else ctx.lineTo(toMapX(x), toMapY(z));
      });
      ctx.stroke();
    }

    // Draw real OSM building footprints when zoomed in (Okolica / Ulica / Blisko) or expanded
    if (span <= 1400 || this.isMinimapExpanded) {
      const halfVis = span * 0.55;
      ctx.fillStyle = 'rgba(214, 198, 172, 0.52)';
      for (const b of this.data.buildings) {
        if (b.p.length < 3) continue;
        const [bx0, bz0] = b.p[0];
        if (Math.abs(bx0 - cxWorld) > halfVis || Math.abs(bz0 - czWorld) > halfVis) continue;
        ctx.beginPath();
        b.p.forEach(([vx, vz], i) => {
          if (i === 0) ctx.moveTo(toMapX(vx), toMapY(vz));
          else ctx.lineTo(toMapX(vx), toMapY(vz));
        });
        ctx.closePath();
        ctx.fill();
      }
    }

    for (const r of this.data.roads) {
      if (r.p.length < 2) continue;
      if (r.k === 'path' && span > 1300) continue;
      ctx.strokeStyle =
        r.k === 'main'
          ? 'rgba(241, 245, 249, 0.82)'
          : r.k === 'local'
          ? 'rgba(148, 163, 184, 0.45)'
          : 'rgba(148, 163, 184, 0.24)';
      ctx.lineWidth = r.k === 'main' ? (span <= 600 ? 4.5 : 2.4) : span <= 600 ? 2.2 : 1.0;
      ctx.beginPath();
      r.p.forEach(([x, z], i) => {
        if (i === 0) ctx.moveTo(toMapX(x), toMapY(z));
        else ctx.lineTo(toMapX(x), toMapY(z));
      });
      ctx.stroke();
    }

    // Hamlet labels on expanded map or medium Dzielnica zoom (avoid clutter on compact Cała wieś)
    if (this.isMinimapExpanded || (span >= 1200 && span <= 3000)) {
      ctx.font = this.isMinimapExpanded ? 'bold 20px sans-serif' : 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
      for (const hm of this.data.hamlets || []) {
        const hx = toMapX(hm.x);
        const hy = toMapY(hm.z);
        if (hx < 20 || hx > w - 20 || hy < 20 || hy > h - 20) continue;
        const shortName = hm.name.replace(' (Centrum)', '');
        ctx.fillText(shortName, hx, hy - 8);
      }
    }

    // Color-coded places (schools=blue, bakeries/shops=orange, services=teal)
    const pinScale = this.isMinimapExpanded ? 1.55 : 1.0;
    for (const p of this.data.places || []) {
      const lx = toMapX(p.x);
      const ly = toMapY(p.z);
      const isTarget = this.waypointCoords?.id === p.id;
      ctx.fillStyle = isTarget
        ? '#38bdf8'
        : p.category === 'school'
        ? '#60a5fa'
        : p.category === 'bakery' || p.category === 'shop'
        ? '#fb923c'
        : '#2dd4bf';
      ctx.beginPath();
      ctx.arc(lx, ly, (isTarget ? 6.0 : 3.5) * pinScale, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const lm of this.data.landmarks) {
      const lx = toMapX(lm.x);
      const ly = toMapY(lm.z);
      const isTarget = this.waypointCoords?.id === lm.id;
      ctx.fillStyle = isTarget ? '#38bdf8' : this.discovered.has(lm.id) ? '#4ade80' : '#facc15';
      ctx.beginPath();
      ctx.arc(lx, ly, (isTarget ? 6.5 : 4.5) * pinScale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Arbitrary map waypoint pin if set
    if (this.waypointCoords && this.waypointCoords.id === 'map-pin') {
      const wx = toMapX(this.waypointCoords.x);
      const wy = toMapY(this.waypointCoords.z);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(wx, wy, 8 * pinScale, 0, Math.PI * 2);
      ctx.stroke();
    }

    const mx = toMapX(px);
    const my = toMapY(pz);
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(-yaw);
    ctx.scale(pinScale, pinScale);
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
