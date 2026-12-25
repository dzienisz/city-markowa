import {
  InspectedEntity,
  LandmarkData,
  LocationPlaque,
  MarkowaData,
  PlaceCategory,
  PlaceData,
  TimeOfDay,
  ViewMode,
  WeatherType,
} from '../types';
import { pointInPolygon } from '../engine/terrain';
import { speakPolish, stopPolishSpeech, TourDefinition } from './tours';

export interface HudCallbacks {
  onEnterWorld: () => void;
  onSelectMode: (mode: ViewMode) => void;
  onToggleCamera: () => boolean;
  onCycleTime: () => { time: TimeOfDay; label: string; icon: string };
  onCycleWeather: () => { weather: WeatherType; label: string; icon: string };
  onToggleMute: () => boolean;
  onFlyTo: (x: number, z: number, dist?: number, yaw?: number, pitch?: number) => void;
  onWalkTo: (x: number, z: number, targetX: number, targetZ: number) => void;
  onSetWaypoint: (x: number | null, z: number | null) => void;
  onModalStateChange: (isOpen: boolean) => void;
  onVirtualInput: (forward: number, right: number, ascend: number) => void;
  onStartTour: (tourId: string) => void;
  onTourStopChange: (stopIdx: number) => void;
  onStopTour: () => void;
  onClearSelection: () => void;
}

const LANDMARK_PHOTOS: Record<string, { src: string; caption: string }> = {
  'muzeum-ulmow': {
    src: '/images/muzeum.webp',
    caption:
      'Muzeum Polaków Ratujących Żydów podczas II wojny światowej im. Rodziny Ulmów w Markowej (fot. Wikimedia Commons)',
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

const STORAGE_KEY = 'markowa3d_discovered_v2';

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

const MODE_LABELS: Record<ViewMode, string> = {
  orbit: 'Widok z lotu [1]',
  walk: 'Spacer [2]',
  bike: 'Rower [3]',
  car: 'Auto [4]',
  fly: 'Lot [5]',
};

export class HudSystem {
  private readonly root: HTMLElement;
  private readonly data: MarkowaData;
  private readonly callbacks: HudCallbacks;
  private readonly tours: TourDefinition[];
  private readonly treeCountFormatted: string;

  private readonly plaqueHeaderEl: HTMLElement;
  private readonly plaqueRoadEl: HTMLElement;
  private readonly plaqueDetailEl: HTMLElement;
  private readonly statusPillEl: HTMLElement;

  private readonly searchInputEl: HTMLInputElement;
  private readonly searchResultsEl: HTMLElement;

  private readonly modeBtns: Record<ViewMode, HTMLButtonElement>;
  private readonly cameraBtnEl: HTMLButtonElement;
  private readonly timeBtnEl: HTMLButtonElement;
  private readonly weatherBtnEl: HTMLButtonElement;
  private readonly muteBtnEl: HTMLButtonElement;
  private readonly guideBtnEl: HTMLButtonElement;
  private readonly minimapToggleBtnEl: HTMLButtonElement;

  private readonly tourCardEl: HTMLElement;
  private readonly tourPhotoWrapEl: HTMLElement;
  private readonly tourPhotoEl: HTMLImageElement;
  private readonly tourStepEl: HTMLElement;
  private readonly tourDistEl: HTMLElement;
  private readonly tourTitleEl: HTMLElement;
  private readonly tourTextEl: HTMLElement;
  private readonly tourSpeakBtn: HTMLButtonElement;

  private readonly promptEl: HTMLElement;
  private readonly promptTitleEl: HTMLElement;
  private readonly boundaryToastEl: HTMLElement;
  private readonly discoveryToastEl: HTMLElement;
  private readonly crosshairEl: HTMLElement;

  private readonly guideDrawerEl: HTMLElement;
  private readonly storyModalEl: HTMLElement;
  private readonly storyPhotoWrapEl: HTMLElement;
  private readonly storyPhotoEl: HTMLImageElement;
  private readonly storyPhotoCaptionEl: HTMLElement;
  private readonly storyEraEl: HTMLElement;
  private readonly storyTitleEl: HTMLElement;
  private readonly storyBodyEl: HTMLElement;
  private readonly storyMetaEl: HTMLElement;

  private readonly inspectorCardEl: HTMLElement;
  private readonly inspectorBadgeEl: HTMLElement;
  private readonly inspectorTitleEl: HTMLElement;
  private readonly inspectorSubtitleEl: HTMLElement;
  private readonly inspectorHamletEl: HTMLElement;
  private readonly inspectorStatsEl: HTMLElement;
  private readonly inspectorDescEl: HTMLElement;
  private readonly inspectorGoBtn: HTMLButtonElement;
  private readonly inspectorStoryBtn: HTMLButtonElement;

  private readonly minimapWrapEl: HTMLElement;
  private readonly minimapCanvas: HTMLCanvasElement;
  private readonly minimapCtx: CanvasRenderingContext2D;
  private readonly minimapBgCanvas: HTMLCanvasElement;
  private readonly minimapBgCtx: CanvasRenderingContext2D;
  private readonly minimapZoomLabelEl: HTMLElement;
  private readonly minimapTooltipEl: HTMLElement;
  private readonly minimapExpandBtn: HTMLElement;
  private readonly touchControlsEl: HTMLElement;

  private currentMode: ViewMode = 'orbit';
  private isFirstPerson = false;
  private isMinimapVisible: boolean;
  private isMinimapExpanded = false;
  private zoomIndex = 0;
  private lastMapCenterX = 0;
  private lastMapCenterZ = 0;
  private lastMapSpan = 7200;
  private lastMinimapBgKey = '';
  private lastFps = 60;
  private lastAlt = 228;
  private lastSpeed = 0;

  private inspectedEntity: InspectedEntity | null = null;
  private activeLandmark: LandmarkData | null = null;
  private waypointCoords: { id: string; x: number; z: number } | null = null;
  private placeFilter: PlaceCategory | 'all' = 'all';
  private boundaryToastTimer: number | null = null;
  private discoveryToastTimer: number | null = null;
  private isGuideOpen = false;
  private isStoryOpen = false;
  private discovered = new Set<string>();
  private activeTour: TourDefinition | null = null;
  private activeTourStopIdx = 0;
  private tourNarratorOn = false;
  private tourStopAnnounced = false;
  private tabSwitchers: { id: string; select: () => void }[] = [];

  constructor(
    root: HTMLElement,
    data: MarkowaData,
    callbacks: HudCallbacks,
    tours: TourDefinition[],
    treeCount: number
  ) {
    this.root = root;
    this.data = data;
    this.callbacks = callbacks;
    this.tours = tours;
    this.treeCountFormatted = treeCount.toLocaleString('pl-PL');
    this.isMinimapVisible = typeof window !== 'undefined' ? window.innerWidth > 768 : true;

    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) arr.forEach((id) => this.discovered.add(String(id)));
      }
    } catch {
      // ignore storage issues
    }

    const places = data.places || [];
    const placesCount = places.length;
    const schoolCount = places.filter((p) => p.category === 'school').length;
    const bakeryCount = places.filter((p) => p.category === 'bakery').length;
    const shopCount = places.filter((p) => p.category === 'shop').length;
    const serviceCount = places.filter((p) => p.category === 'service').length;

    root.innerHTML = `
      <!-- Top-left: Brand + Search -->
      <div class="oc-top-left hud-interactive">
        <div class="oc-brand-pill oc-glass">
          <span class="oc-brand-eyebrow">MARKOWA • PODKARPACIE</span>
          <h1 class="oc-brand-title">Markowa 3D</h1>
        </div>
        <div class="oc-search-wrap" id="hud-search">
          <input
            type="text"
            class="oc-search-input oc-glass"
            id="search-input"
            placeholder="Szukaj adresu, zabytku, szkoły... [/]"
            autocomplete="off"
            aria-label="Szukaj adresu, zabytku lub szkoły w Markowej"
          />
          <div class="oc-search-results oc-glass-strong" id="search-results" style="display:none;"></div>
        </div>
      </div>

      <!-- Right Vertical Floating Toolbar (OpenCities Signature) -->
      <nav class="oc-toolbar oc-glass hud-interactive" aria-label="Narzędzia widoku">
        <button class="oc-tool-btn active" id="mode-orbit" data-tooltip="${MODE_LABELS.orbit}" aria-label="Widok z lotu">🗺️</button>
        <button class="oc-tool-btn" id="mode-walk" data-tooltip="${MODE_LABELS.walk}" aria-label="Spacer">🚶</button>
        <button class="oc-tool-btn" id="mode-bike" data-tooltip="${MODE_LABELS.bike}" aria-label="Rower">🚲</button>
        <button class="oc-tool-btn" id="mode-car" data-tooltip="${MODE_LABELS.car}" aria-label="Auto">🚗</button>
        <button class="oc-tool-btn" id="mode-fly" data-tooltip="${MODE_LABELS.fly}" aria-label="Lot">🕊️</button>
        <div class="oc-tool-divider" aria-hidden="true"></div>
        <button class="oc-tool-btn" id="btn-time" data-tooltip="Popołudnie [T]" aria-label="Zmień porę dnia">☀️</button>
        <button class="oc-tool-btn" id="btn-weather" data-tooltip="Pogodnie [G]" aria-label="Zmień pogodę">🌤️</button>
        <button class="oc-tool-btn" id="btn-camera" data-tooltip="Kamera 3. os. [V]" aria-label="Przełącz kamerę 1./3. osoby" style="display:none;">🎥</button>
        <button class="oc-tool-btn" id="btn-mute" data-tooltip="Dźwięk włączony [N]" aria-label="Wycisz dźwięki">🔊</button>
        <button class="oc-tool-btn" id="btn-guide" data-tooltip="Przewodnik [M]" aria-label="Otwórz przewodnik">📍</button>
        <button class="oc-tool-btn${this.isMinimapVisible ? ' is-on' : ''}" id="btn-minimap-toggle" data-tooltip="Mapa [Tab]" aria-label="Pokaż lub ukryj minimapę">🧭</button>
      </nav>

      <!-- Bottom-left: Polish Enamel Location Plaque + Tiny Status Pill -->
      <div class="oc-bottom-left">
        <div class="oc-enamel-plaque" id="hud-street-plaque">
          <div class="oc-plaque-header" id="plaque-header">MARKOWA • FOLWARCZNE</div>
          <div class="oc-plaque-road" id="plaque-road">Droga Główna (DW 881)</div>
          <div class="oc-plaque-detail" id="plaque-detail">Markowa • 37-120</div>
        </div>
        <div class="oc-status-pill oc-glass" id="hud-status-pill">228 m n.p.m. • 60 FPS • ${this.treeCountFormatted} drzew</div>
      </div>

      <!-- Center Alerts & Landmark Proximity Prompt -->
      <div class="oc-center-alerts">
        <div class="oc-toast discovery" id="hud-discovery-toast"></div>
        <div class="oc-toast boundary" id="hud-boundary-toast">
          Dotarłeś do granicy wsi Markowa — pozostajemy na jej terenie
        </div>
        <button class="oc-prompt-pill oc-glass hud-interactive" id="hud-prompt" style="display:none;">
          <span class="oc-kbd">E</span>
          <span id="hud-prompt-title">Poznaj historię miejsca</span>
        </button>
      </div>

      <!-- Active Audio-Guided Tour Floating Card -->
      <section class="oc-tour-card oc-glass-strong hud-interactive" id="tour-hud-card" style="display:none;" aria-live="polite">
        <div class="oc-tour-photo-wrap" id="tour-photo-wrap" style="display:none;">
          <img class="oc-tour-photo" id="tour-photo" alt="" />
        </div>
        <div class="oc-tour-meta">
          <span class="oc-badge" id="tour-step-badge">Przystanek 1/5</span>
          <span class="oc-tour-dist" id="tour-dist">— m</span>
        </div>
        <h4 id="tour-title"></h4>
        <p id="tour-text"></p>
        <div class="oc-tour-actions">
          <button class="oc-mini-btn" id="tour-speak-btn" title="Włącz lub wyłącz polskiego lektora">🔊 Lektor PL</button>
          <button class="oc-mini-btn" id="tour-go-btn">Podejdź</button>
          <button class="oc-mini-btn" id="tour-prev-btn" aria-label="Poprzedni przystanek">◀</button>
          <button class="oc-mini-btn primary" id="tour-next-btn">Następny ▶</button>
          <button class="oc-mini-btn" id="tour-close-btn" aria-label="Zakończ spacer">✕</button>
        </div>
      </section>

      <!-- Bottom-right: Building Inspector Card (left of compact minimap) -->
      <aside class="oc-inspector oc-glass-strong hud-interactive${this.isMinimapVisible ? ' with-minimap' : ''}" id="inspector-card" style="display:none;" aria-live="polite">
        <div class="oc-inspector-top">
          <span class="oc-badge" id="inspector-badge">Zabudowa Markowej</span>
          <button class="oc-icon-close" id="inspector-close" aria-label="Zamknij kartę obiektu">✕</button>
        </div>
        <h3 class="oc-inspector-title" id="inspector-title">Markowa 1</h3>
        <div class="oc-inspector-sub" id="inspector-subtitle">Budynek mieszkalny</div>
        <div class="oc-inspector-hamlet" id="inspector-hamlet">Folwarczne</div>
        <div class="oc-inspector-stats" id="inspector-stats"></div>
        <p class="oc-inspector-desc" id="inspector-desc" style="display:none;"></p>
        <div class="oc-inspector-actions">
          <button class="oc-mini-btn primary" id="inspector-go-btn">Zbliż / Podejdź</button>
          <button class="oc-mini-btn" id="inspector-story-btn" style="display:none;">Pełna historia</button>
        </div>
      </aside>

      <!-- Bottom-right: Collapsible Interactive Minimap -->
      <div class="oc-minimap oc-glass hud-interactive${this.isMinimapVisible ? '' : ' is-hidden'}" id="minimap-wrap">
        <canvas class="oc-minimap-canvas" id="minimap-canvas" width="380" height="380" title="Kliknij = przenieś • PPM = cel • Kółko = przybliż"></canvas>
        <div class="oc-minimap-tooltip" id="minimap-tooltip">Kliknij, aby się przenieść</div>
        <div class="oc-minimap-legend">
          <span>🟡 Zabytki</span>
          <span>🔵 Szkoły</span>
          <span>🟠 Sklepy</span>
          <span>🟢 Usługi</span>
        </div>
        <div class="oc-minimap-footer">
          <div class="oc-zoom-group">
            <button class="oc-map-btn" id="minimap-zoom-out" aria-label="Oddal mapę">−</button>
            <button class="oc-map-btn oc-zoom-label" id="minimap-zoom-label">Cała wieś</button>
            <button class="oc-map-btn" id="minimap-zoom-in" aria-label="Przybliż mapę">+</button>
          </div>
          <button class="oc-map-btn" id="minimap-expand-btn" title="Powiększ mapę [Tab]">⤢ Duża</button>
        </div>
      </div>

      <!-- Crosshair (1st person only) -->
      <div class="oc-crosshair" id="hud-crosshair"></div>

      <!-- Slide-out Guide Drawer -->
      <aside class="oc-drawer oc-glass-strong hud-interactive" id="guide-drawer" aria-label="Przewodnik po Markowej">
        <div class="oc-drawer-header">
          <div>
            <span class="oc-brand-eyebrow">PRZEWODNIK</span>
            <h2>Markowa</h2>
          </div>
          <button class="oc-icon-close lg" id="btn-close-guide" aria-label="Zamknij przewodnik">✕</button>
        </div>
        <div class="oc-tabs">
          <button class="oc-tab active" id="tab-landmarks">Zabytki (${data.landmarks.length})</button>
          <button class="oc-tab" id="tab-places">Miejsca (${placesCount})</button>
          <button class="oc-tab" id="tab-tours">Spacery (${tours.length})</button>
          <button class="oc-tab" id="tab-timeline">Oś czasu</button>
        </div>
        <div id="panel-landmarks" class="oc-drawer-panel active">
          <div class="oc-drawer-intro">
            Historyczne serce wsi <strong>Markowa</strong> (pow. łańcucki, zał. ok. 1384). Wybierz obiekt, aby się przenieść lub wyznaczyć cel.
          </div>
          <div class="oc-scroll-list" id="landmark-list"></div>
        </div>
        <div id="panel-places" class="oc-drawer-panel">
          <div class="oc-chips" id="place-filter-chips">
            <button class="oc-chip active" data-cat="all">Wszystkie (${placesCount})</button>
            <button class="oc-chip" data-cat="school">Szkoły (${schoolCount})</button>
            <button class="oc-chip" data-cat="bakery">Piekarnie (${bakeryCount})</button>
            <button class="oc-chip" data-cat="shop">Sklepy (${shopCount})</button>
            <button class="oc-chip" data-cat="service">Usługi (${serviceCount})</button>
          </div>
          <div class="oc-scroll-list" id="places-list"></div>
        </div>
        <div id="panel-tours" class="oc-drawer-panel">
          <div class="oc-drawer-intro">
            Autorskie szlaki ze <strong>złotą trasą w terenie</strong> i polskim lektorem głosowym.
          </div>
          <div class="oc-scroll-list" id="tours-list"></div>
        </div>
        <div id="panel-timeline" class="oc-drawer-panel">
          <div class="oc-scroll-list" id="timeline-list"></div>
        </div>
      </aside>

      <!-- Mobile Touch D-pad (only visible on narrow screens when NOT in orbit mode) -->
      <div class="oc-touch-controls hud-interactive" id="touch-controls" aria-label="Sterowanie dotykowe">
        <div class="oc-dpad">
          <button class="oc-touch-btn up" data-vkey="fwd" aria-label="Naprzód">▲</button>
          <button class="oc-touch-btn left" data-vkey="left" aria-label="W lewo">◀</button>
          <button class="oc-touch-btn right" data-vkey="right" aria-label="W prawo">▶</button>
          <button class="oc-touch-btn down" data-vkey="back" aria-label="Do tyłu">▼</button>
        </div>
        <div class="oc-touch-vert">
          <button class="oc-touch-btn" data-vkey="up" aria-label="W górę">⬆</button>
          <button class="oc-touch-btn" data-vkey="down" aria-label="W dół">⬇</button>
        </div>
      </div>

      <!-- Story Modal -->
      <div class="oc-modal-backdrop hud-interactive" id="story-modal" role="dialog" aria-modal="true" aria-labelledby="story-title">
        <div class="oc-modal oc-glass-strong">
          <div class="oc-modal-photo-wrap" id="story-photo-wrap" style="display:none;">
            <img class="oc-modal-photo" id="story-photo" alt="" loading="lazy" />
            <div class="oc-modal-caption" id="story-photo-caption"></div>
          </div>
          <div class="oc-modal-body">
            <span class="oc-badge" id="story-era"></span>
            <h2 id="story-title"></h2>
            <p id="story-body"></p>
            <div class="oc-modal-footer">
              <span id="story-meta"></span>
              <button class="oc-mini-btn primary" id="btn-close-story">Zamknij [Esc]</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Subtle Welcome Overlay over Live 3D Aerial Village -->
      <div class="oc-welcome hud-interactive" id="welcome-overlay">
        <div class="oc-welcome-card oc-glass">
          <span class="oc-brand-eyebrow">WOJEWÓDZTWO PODKARPACKIE • POWIAT ŁAŃCUCKI</span>
          <h1>Markowa 3D</h1>
          <p>
            Interaktywna makieta wsi <strong>Markowa</strong> zbudowana z ortofotomapy 2024 i danych 3D Geoportalu oraz modeli budynków LoD2 — z zabytkami, szkołami i audio-przewodnikiem.
          </p>
          <div class="oc-welcome-stats">
            <div class="oc-stat-cell">
              <strong>${data.meta.stats.buildings.toLocaleString('pl-PL')}</strong>
              <span>budynków 3D</span>
            </div>
            <div class="oc-stat-cell">
              <strong>${placesCount}</strong>
              <span>szkół i usług</span>
            </div>
            <div class="oc-stat-cell">
              <strong>${this.treeCountFormatted}</strong>
              <span>drzew</span>
            </div>
          </div>
          <button class="oc-enter-btn" id="btn-enter-world">Zwiedzaj Markową</button>
        </div>
      </div>
    `;

    this.plaqueHeaderEl = root.querySelector('#plaque-header')!;
    this.plaqueRoadEl = root.querySelector('#plaque-road')!;
    this.plaqueDetailEl = root.querySelector('#plaque-detail')!;
    this.statusPillEl = root.querySelector('#hud-status-pill')!;

    this.searchInputEl = root.querySelector('#search-input')!;
    this.searchResultsEl = root.querySelector('#search-results')!;

    this.modeBtns = {
      orbit: root.querySelector('#mode-orbit')!,
      walk: root.querySelector('#mode-walk')!,
      bike: root.querySelector('#mode-bike')!,
      car: root.querySelector('#mode-car')!,
      fly: root.querySelector('#mode-fly')!,
    };
    this.cameraBtnEl = root.querySelector('#btn-camera')!;
    this.timeBtnEl = root.querySelector('#btn-time')!;
    this.weatherBtnEl = root.querySelector('#btn-weather')!;
    this.muteBtnEl = root.querySelector('#btn-mute')!;
    this.guideBtnEl = root.querySelector('#btn-guide')!;
    this.minimapToggleBtnEl = root.querySelector('#btn-minimap-toggle')!;

    this.tourCardEl = root.querySelector('#tour-hud-card')!;
    this.tourPhotoWrapEl = root.querySelector('#tour-photo-wrap')!;
    this.tourPhotoEl = root.querySelector('#tour-photo')!;
    this.tourStepEl = root.querySelector('#tour-step-badge')!;
    this.tourDistEl = root.querySelector('#tour-dist')!;
    this.tourTitleEl = root.querySelector('#tour-title')!;
    this.tourTextEl = root.querySelector('#tour-text')!;
    this.tourSpeakBtn = root.querySelector('#tour-speak-btn')!;

    this.promptEl = root.querySelector('#hud-prompt')!;
    this.promptTitleEl = root.querySelector('#hud-prompt-title')!;
    this.boundaryToastEl = root.querySelector('#hud-boundary-toast')!;
    this.discoveryToastEl = root.querySelector('#hud-discovery-toast')!;
    this.crosshairEl = root.querySelector('#hud-crosshair')!;

    this.guideDrawerEl = root.querySelector('#guide-drawer')!;
    this.storyModalEl = root.querySelector('#story-modal')!;
    this.storyPhotoWrapEl = root.querySelector('#story-photo-wrap')!;
    this.storyPhotoEl = root.querySelector('#story-photo')!;
    this.storyPhotoCaptionEl = root.querySelector('#story-photo-caption')!;
    this.storyEraEl = root.querySelector('#story-era')!;
    this.storyTitleEl = root.querySelector('#story-title')!;
    this.storyBodyEl = root.querySelector('#story-body')!;
    this.storyMetaEl = root.querySelector('#story-meta')!;

    this.inspectorCardEl = root.querySelector('#inspector-card')!;
    this.inspectorBadgeEl = root.querySelector('#inspector-badge')!;
    this.inspectorTitleEl = root.querySelector('#inspector-title')!;
    this.inspectorSubtitleEl = root.querySelector('#inspector-subtitle')!;
    this.inspectorHamletEl = root.querySelector('#inspector-hamlet')!;
    this.inspectorStatsEl = root.querySelector('#inspector-stats')!;
    this.inspectorDescEl = root.querySelector('#inspector-desc')!;
    this.inspectorGoBtn = root.querySelector('#inspector-go-btn')!;
    this.inspectorStoryBtn = root.querySelector('#inspector-story-btn')!;

    this.minimapWrapEl = root.querySelector('#minimap-wrap')!;
    this.minimapCanvas = root.querySelector('#minimap-canvas')!;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.minimapBgCanvas = document.createElement('canvas');
    this.minimapBgCanvas.width = this.minimapCanvas.width;
    this.minimapBgCanvas.height = this.minimapCanvas.height;
    this.minimapBgCtx = this.minimapBgCanvas.getContext('2d')!;
    this.minimapZoomLabelEl = root.querySelector('#minimap-zoom-label')!;
    this.minimapTooltipEl = root.querySelector('#minimap-tooltip')!;
    this.minimapExpandBtn = root.querySelector('#minimap-expand-btn')!;
    this.touchControlsEl = root.querySelector('#touch-controls')!;

    this.populateGuideList();
    this.populatePlacesList();
    this.populateToursList();
    this.populateTimeline();
    this.bindEvents(root);
  }

  public updateFps(fps: number): void {
    this.lastFps = Math.round(fps);
    this.refreshStatusPill();
  }

  public setActiveMode(mode: ViewMode): void {
    this.currentMode = mode;
    (Object.keys(this.modeBtns) as ViewMode[]).forEach((m) => {
      this.modeBtns[m].classList.toggle('active', m === mode);
    });
    const isOrbit = mode === 'orbit';
    this.cameraBtnEl.style.display = isOrbit ? 'none' : 'flex';
    this.touchControlsEl.classList.toggle('in-active-mode', !isOrbit);
    this.crosshairEl.classList.toggle('visible', !isOrbit && this.isFirstPerson);
    this.inspectorGoBtn.textContent = isOrbit ? 'Zbliż' : 'Podejdź tutaj';
    this.refreshStatusPill();
  }

  public showInspectedEntity(entity: InspectedEntity): void {
    this.inspectedEntity = entity;
    this.inspectorBadgeEl.textContent = entity.isLod2
      ? `${entity.categoryLabel} • LoD2 3D`
      : entity.categoryLabel;
    this.inspectorTitleEl.textContent = entity.title;
    this.inspectorSubtitleEl.textContent = entity.subtitle;
    this.inspectorHamletEl.textContent = `Część wsi: ${entity.hamlet}`;

    const stats: { label: string; value: string }[] = [];
    if (entity.heightMeters !== undefined) {
      stats.push({ label: 'Wysokość', value: `${entity.heightMeters.toFixed(1)} m` });
    }
    if (entity.areaM2 !== undefined) {
      stats.push({ label: 'Powierzchnia', value: `${Math.round(entity.areaM2)} m²` });
    }
    if (entity.roofLabel) {
      const roofVal = entity.isLod2 ? `${entity.roofLabel} (LoD2 3D)` : entity.roofLabel;
      stats.push({ label: 'Dach', value: roofVal });
    } else if (entity.levels !== undefined) {
      stats.push({ label: 'Kondygnacje', value: String(entity.levels) });
    }
    stats.push({ label: 'Teren', value: `${Math.round(entity.elevationMeters)} m n.p.m.` });

    this.inspectorStatsEl.innerHTML = stats
      .map(
        (s) =>
          `<div class="oc-insp-stat"><span>${s.label}</span><strong>${s.value}</strong></div>`
      )
      .join('');

    if (entity.description) {
      this.inspectorDescEl.textContent = entity.description;
      this.inspectorDescEl.style.display = 'block';
    } else {
      this.inspectorDescEl.style.display = 'none';
    }

    this.inspectorGoBtn.textContent = this.currentMode === 'orbit' ? 'Zbliż' : 'Podejdź tutaj';
    this.inspectorStoryBtn.style.display = entity.landmark ? 'inline-flex' : 'none';
    this.inspectorCardEl.style.display = 'block';
  }

  public hideInspectedEntity(): void {
    this.inspectedEntity = null;
    this.inspectorCardEl.style.display = 'none';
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

  public update(
    px: number,
    pz: number,
    yaw: number,
    altMeters: number,
    speedKmh: number,
    plaque: LocationPlaque,
    refreshText: boolean
  ): void {
    if (refreshText) {
      this.lastAlt = Math.round(altMeters);
      this.lastSpeed = Math.round(speedKmh);
      this.refreshStatusPill();

      this.plaqueHeaderEl.textContent = `MARKOWA • ${plaque.hamlet.toUpperCase()}`;
      this.plaqueRoadEl.textContent = plaque.roadTitle;
      this.plaqueDetailEl.textContent = plaque.detailLine;

      let nearest: LandmarkData | null = null;
      let nearestDist = Infinity;
      for (const lm of this.data.landmarks) {
        const sx = lm.x + lm.spawnOffset[0] * 0.55;
        const sz = lm.z + lm.spawnOffset[1] * 0.55;
        const d = Math.min(Math.hypot(px - lm.x, pz - lm.z), Math.hypot(px - sx, pz - sz));
        if (d < nearestDist) {
          nearestDist = d;
          nearest = lm;
        }
      }

      if (nearest && nearestDist <= 22) {
        this.markDiscovered(nearest);
        this.activeLandmark = nearest;
        this.promptTitleEl.textContent = `Poznaj historię: ${nearest.name}`;
        this.promptEl.style.display = 'inline-flex';
      } else {
        this.activeLandmark = null;
        this.promptEl.style.display = 'none';
      }

      if (
        this.waypointCoords &&
        Math.hypot(px - this.waypointCoords.x, pz - this.waypointCoords.z) <= 20
      ) {
        this.waypointCoords = null;
        this.callbacks.onSetWaypoint(null, null);
        this.populateGuideList();
        this.populatePlacesList();
      }

      if (this.activeTour) {
        const st = this.activeTour.stops[this.activeTourStopIdx];
        const dist = Math.hypot(px - st.x, pz - st.z);
        this.tourDistEl.textContent = `${Math.round(dist)} m`;
        if (dist <= 22 && !this.tourStopAnnounced) {
          this.tourStopAnnounced = true;
          this.showDiscoveryToast(`Przystanek ${this.activeTourStopIdx + 1}: ${st.title}`);
          if (this.tourNarratorOn) {
            speakPolish(`${st.title}. ${st.narration}`);
          }
        }
      }
    }

    if (this.isMinimapVisible) {
      this.drawMinimap(px, pz, yaw);
    }
  }

  private refreshStatusPill(): void {
    const speedPart =
      this.currentMode !== 'orbit' && this.lastSpeed > 0 ? ` • ${this.lastSpeed} km/h` : '';
    this.statusPillEl.textContent = `${this.lastAlt} m n.p.m.${speedPart} • ${this.lastFps} FPS • ${this.treeCountFormatted} drzew`;
  }

  private navigateTo(
    x: number,
    z: number,
    spawnOffset: [number, number],
    orbitDist = 72
  ): void {
    if (this.currentMode === 'orbit') {
      this.callbacks.onFlyTo(x, z, orbitDist);
    } else {
      this.callbacks.onWalkTo(x + spawnOffset[0], z + spawnOffset[1], x, z);
    }
  }

  private selectMode(mode: ViewMode): void {
    this.setActiveMode(mode);
    this.callbacks.onSelectMode(mode);
  }

  private saveDiscovered(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...this.discovered]));
    } catch {
      // ignore
    }
  }

  private showDiscoveryToast(message: string): void {
    this.discoveryToastEl.textContent = message;
    this.discoveryToastEl.classList.add('visible');
    if (this.discoveryToastTimer !== null) {
      window.clearTimeout(this.discoveryToastTimer);
    }
    this.discoveryToastTimer = window.setTimeout(() => {
      this.discoveryToastEl.classList.remove('visible');
    }, 3200);
  }

  private markDiscovered(lm: LandmarkData): void {
    if (this.discovered.has(lm.id)) return;
    this.discovered.add(lm.id);
    this.saveDiscovered();
    this.populateGuideList();
    this.showDiscoveryToast(
      `Odkryto: ${lm.name} (${this.discovered.size}/${this.data.landmarks.length})`
    );
  }

  private setMinimapVisible(visible: boolean): void {
    this.isMinimapVisible = visible;
    if (!visible && this.isMinimapExpanded) {
      this.isMinimapExpanded = false;
      this.minimapWrapEl.classList.remove('expanded');
      this.minimapExpandBtn.textContent = '⤢ Duża';
      this.minimapCanvas.width = 380;
      this.minimapCanvas.height = 380;
    }
    this.minimapWrapEl.classList.toggle('is-hidden', !visible);
    this.minimapToggleBtnEl.classList.toggle('is-on', visible);
    this.inspectorCardEl.classList.toggle('with-minimap', visible);
    this.callbacks.onModalStateChange(
      this.isGuideOpen || this.isStoryOpen || this.isMinimapExpanded
    );
  }

  private toggleMinimapExpanded(force?: boolean): void {
    if (!this.isMinimapVisible) this.setMinimapVisible(true);
    this.isMinimapExpanded = force !== undefined ? force : !this.isMinimapExpanded;
    this.minimapWrapEl.classList.toggle('expanded', this.isMinimapExpanded);
    this.minimapExpandBtn.textContent = this.isMinimapExpanded ? '⤡ Mała' : '⤢ Duża';
    const targetRes = this.isMinimapExpanded ? 1000 : 380;
    if (this.minimapCanvas.width !== targetRes) {
      this.minimapCanvas.width = targetRes;
      this.minimapCanvas.height = targetRes;
    }
    this.lastMinimapBgKey = '';
    this.callbacks.onModalStateChange(
      this.isGuideOpen || this.isStoryOpen || this.isMinimapExpanded
    );
  }

  private toggleGuide(force?: boolean): void {
    this.isGuideOpen = force !== undefined ? force : !this.isGuideOpen;
    if (this.isGuideOpen && this.isMinimapExpanded) {
      this.toggleMinimapExpanded(false);
    }
    this.guideDrawerEl.classList.toggle('open', this.isGuideOpen);
    this.guideBtnEl.classList.toggle('is-on', this.isGuideOpen);
    this.callbacks.onModalStateChange(
      this.isGuideOpen || this.isStoryOpen || this.isMinimapExpanded
    );
  }

  private openStory(lm: LandmarkData): void {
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
    this.storyMetaEl.textContent = `Markowa • ${lm.category}`;
    this.storyModalEl.classList.add('open');
    this.callbacks.onModalStateChange(true);
  }

  private closeStory(): void {
    this.isStoryOpen = false;
    this.storyModalEl.classList.remove('open');
    this.callbacks.onModalStateChange(this.isGuideOpen || this.isMinimapExpanded);
  }

  private startTour(tour: TourDefinition): void {
    this.activeTour = tour;
    this.activeTourStopIdx = 0;
    this.tourStopAnnounced = false;
    this.callbacks.onStartTour(tour.id);
    this.renderActiveTourStop();
    const s = tour.stops[0];
    this.navigateTo(s.x, s.z, s.spawnOffset, 88);
  }

  private renderActiveTourStop(): void {
    if (!this.activeTour) {
      this.tourCardEl.style.display = 'none';
      return;
    }
    const stop = this.activeTour.stops[this.activeTourStopIdx];
    this.tourCardEl.style.display = 'flex';
    this.tourStepEl.textContent = `${this.activeTourStopIdx + 1}/${this.activeTour.stops.length} • ${this.activeTour.name.split(' — ')[0]}`;
    this.tourTitleEl.textContent = stop.title;
    this.tourTextEl.textContent = stop.narration;
    if (stop.photo) {
      this.tourPhotoEl.src = stop.photo;
      this.tourPhotoEl.alt = stop.title;
      this.tourPhotoWrapEl.style.display = 'block';
    } else {
      this.tourPhotoWrapEl.style.display = 'none';
    }
    this.tourSpeakBtn.textContent = this.tourNarratorOn ? '⏹ Cisza' : '🔊 Lektor PL';
    if (this.tourNarratorOn) {
      speakPolish(`${stop.title}. ${stop.narration}`);
    }
  }

  private stopTour(): void {
    this.activeTour = null;
    this.activeTourStopIdx = 0;
    this.tourNarratorOn = false;
    stopPolishSpeech();
    this.tourCardEl.style.display = 'none';
    this.callbacks.onStopTour();
  }

  private populateGuideList(): void {
    const listEl = this.root.querySelector('#landmark-list');
    if (!listEl) return;
    listEl.innerHTML = '';
    for (const lm of this.data.landmarks) {
      const isFound = this.discovered.has(lm.id);
      const isTarget = this.waypointCoords?.id === lm.id;
      const card = document.createElement('div');
      card.className = `oc-list-card${isFound ? ' discovered' : ''}`;
      card.innerHTML = `
        <div class="oc-list-card-top">
          <h3>${isFound ? '✓ ' : ''}${lm.name}</h3>
          <span class="oc-badge">${lm.era}</span>
        </div>
        <p>${lm.shortDesc}</p>
        <div class="oc-list-actions">
          <button class="oc-mini-btn primary" data-go="${lm.id}">Zobacz</button>
          <button class="oc-mini-btn" data-target="${lm.id}">${isTarget ? 'Usuń cel' : 'Wyznacz cel'}</button>
          <button class="oc-mini-btn" data-read="${lm.id}">Historia</button>
        </div>
      `;
      card.querySelector(`[data-go="${lm.id}"]`)!.addEventListener('click', () => {
        this.navigateTo(lm.x, lm.z, lm.spawnOffset, 68);
        this.markDiscovered(lm);
        this.toggleGuide(false);
      });
      card.querySelector(`[data-target="${lm.id}"]`)!.addEventListener('click', () => {
        if (this.waypointCoords?.id === lm.id) {
          this.waypointCoords = null;
          this.callbacks.onSetWaypoint(null, null);
        } else {
          this.waypointCoords = { id: lm.id, x: lm.x, z: lm.z };
          this.callbacks.onSetWaypoint(lm.x, lm.z);
        }
        this.populateGuideList();
        this.populatePlacesList();
        this.lastMinimapBgKey = '';
      });
      card.querySelector(`[data-read="${lm.id}"]`)!.addEventListener('click', () => {
        this.openStory(lm);
      });
      listEl.appendChild(card);
    }
  }

  private populatePlacesList(): void {
    const listEl = this.root.querySelector('#places-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    const filtered = (this.data.places || []).filter(
      (p: PlaceData) => this.placeFilter === 'all' || p.category === this.placeFilter
    );

    for (const p of filtered) {
      const isTarget = this.waypointCoords?.id === p.id;
      const card = document.createElement('div');
      card.className = 'oc-list-card';
      card.innerHTML = `
        <div class="oc-list-card-top">
          <h3>${p.name}</h3>
          <span class="oc-badge">${CATEGORY_LABELS[p.category]}</span>
        </div>
        <p><strong>${p.address}</strong> • ${p.hamlet} — ${p.desc}</p>
        <div class="oc-list-actions">
          <button class="oc-mini-btn primary" data-pgo="${p.id}">Zobacz</button>
          <button class="oc-mini-btn" data-ptarget="${p.id}">${isTarget ? 'Usuń cel' : 'Wyznacz cel'}</button>
        </div>
      `;
      card.querySelector(`[data-pgo="${p.id}"]`)!.addEventListener('click', () => {
        this.navigateTo(p.x, p.z, p.spawnOffset, 60);
        this.toggleGuide(false);
      });
      card.querySelector(`[data-ptarget="${p.id}"]`)!.addEventListener('click', () => {
        if (this.waypointCoords?.id === p.id) {
          this.waypointCoords = null;
          this.callbacks.onSetWaypoint(null, null);
        } else {
          this.waypointCoords = { id: p.id, x: p.x, z: p.z };
          this.callbacks.onSetWaypoint(p.x, p.z);
        }
        this.populateGuideList();
        this.populatePlacesList();
        this.lastMinimapBgKey = '';
      });
      listEl.appendChild(card);
    }
  }

  private populateToursList(): void {
    const listEl = this.root.querySelector('#tours-list');
    if (!listEl) return;
    listEl.innerHTML = '';
    for (const tour of this.tours) {
      const card = document.createElement('div');
      card.className = 'oc-list-card';
      card.innerHTML = `
        <div class="oc-list-card-top">
          <h3>${tour.name}</h3>
          <span class="oc-badge">${tour.stops.length} pkt</span>
        </div>
        <p>${tour.subtitle}</p>
        <div class="oc-list-actions">
          <button class="oc-mini-btn primary" data-start-tour="${tour.id}">Rozpocznij spacer</button>
        </div>
      `;
      card.querySelector(`[data-start-tour="${tour.id}"]`)!.addEventListener('click', () => {
        this.startTour(tour);
        this.toggleGuide(false);
      });
      listEl.appendChild(card);
    }
  }

  private populateTimeline(): void {
    const tlEl = this.root.querySelector('#timeline-list');
    if (!tlEl) return;
    tlEl.innerHTML = '';
    for (const ev of TIMELINE_EVENTS) {
      const item = document.createElement('div');
      item.className = 'oc-timeline-item';
      item.innerHTML = `
        <div class="oc-timeline-year">${ev.year}</div>
        <div class="oc-timeline-content">
          <h4>${ev.title}</h4>
          <p>${ev.text}</p>
        </div>
      `;
      tlEl.appendChild(item);
    }
  }

  private bindSearchEvents(): void {
    interface SearchEntry {
      title: string;
      subtitle: string;
      badge: string;
      x: number;
      z: number;
      spawnOffset: [number, number];
      score: number;
      lm?: LandmarkData;
    }

    const renderSearch = (rawQuery: string) => {
      const q = rawQuery.trim().toLowerCase().replace(/^markowa\s+/i, '');
      if (!q) {
        this.searchResultsEl.style.display = 'none';
        this.searchResultsEl.innerHTML = '';
        return;
      }

      const hits: SearchEntry[] = [];
      for (const lm of this.data.landmarks) {
        const hay = `${lm.name} ${lm.shortDesc}`.toLowerCase();
        if (hay.includes(q)) {
          hits.push({
            title: lm.name,
            subtitle: lm.era,
            badge: 'Zabytek',
            x: lm.x,
            z: lm.z,
            spawnOffset: lm.spawnOffset,
            score: lm.name.toLowerCase().startsWith(q) ? 92 : 72,
            lm,
          });
        }
      }
      for (const p of this.data.places || []) {
        const hay = `${p.name} ${p.address} ${p.hamlet}`.toLowerCase();
        if (hay.includes(q)) {
          hits.push({
            title: p.name,
            subtitle: `${p.address} • ${p.hamlet}`,
            badge: CATEGORY_LABELS[p.category],
            x: p.x,
            z: p.z,
            spawnOffset: p.spawnOffset,
            score: p.address.toLowerCase().includes(q) ? 96 : 76,
          });
        }
      }
      for (const h of this.data.hamlets || []) {
        if (h.name.toLowerCase().includes(q)) {
          hits.push({
            title: h.name,
            subtitle: 'Część wsi / przysiółek',
            badge: 'Przysiółek',
            x: h.x,
            z: h.z,
            spawnOffset: [0, 22],
            score: 68,
          });
        }
      }
      for (const a of this.data.addresses || []) {
        const numLow = a.num.toLowerCase();
        const lblLow = (a.label || '').toLowerCase();
        let sc = 0;
        if (numLow === q) sc = 120;
        else if (numLow.startsWith(q)) sc = 100;
        else if (numLow.includes(q) || lblLow.includes(q)) sc = 60;
        if (sc > 0) {
          hits.push({
            title: `Markowa ${a.num}`,
            subtitle: a.label || 'Adres PRG • 37-120 Markowa',
            badge: 'Adres',
            x: a.x,
            z: a.z,
            spawnOffset: [0, 14],
            score: sc,
          });
        }
      }

      hits.sort((a, b) => b.score - a.score || a.title.length - b.title.length);
      const top = hits.slice(0, 8);
      if (top.length === 0) {
        this.searchResultsEl.innerHTML = `<div class="oc-search-empty">Brak wyników dla „${rawQuery}”</div>`;
        this.searchResultsEl.style.display = 'flex';
        return;
      }

      this.searchResultsEl.innerHTML = '';
      for (const entry of top) {
        const row = document.createElement('div');
        row.className = 'oc-search-item';
        row.innerHTML = `
          <div class="oc-search-main">
            <span class="oc-search-title">${entry.title}</span>
            <span class="oc-search-sub">${entry.subtitle}</span>
          </div>
          <span class="oc-badge">${entry.badge}</span>
          <button class="oc-pin-btn" title="Ustaw cel">🎯</button>
        `;
        row.querySelector('.oc-search-main')!.addEventListener('click', () => {
          this.navigateTo(entry.x, entry.z, entry.spawnOffset, 64);
          if (entry.lm) this.markDiscovered(entry.lm);
          this.searchResultsEl.style.display = 'none';
          this.searchInputEl.blur();
        });
        row.querySelector('.oc-pin-btn')!.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.waypointCoords = { id: `search-${entry.title}`, x: entry.x, z: entry.z };
          this.callbacks.onSetWaypoint(entry.x, entry.z);
          this.lastMinimapBgKey = '';
          this.searchResultsEl.style.display = 'none';
          this.searchInputEl.blur();
        });
        this.searchResultsEl.appendChild(row);
      }
      this.searchResultsEl.style.display = 'flex';
    };

    this.searchInputEl.addEventListener('input', () => renderSearch(this.searchInputEl.value));
    this.searchInputEl.addEventListener('focus', () => {
      if (this.searchInputEl.value.trim()) renderSearch(this.searchInputEl.value);
    });
    this.searchInputEl.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        this.searchInputEl.value = '';
        this.searchResultsEl.style.display = 'none';
        this.searchInputEl.blur();
      }
    });
    document.addEventListener('click', (e) => {
      if (
        !this.searchInputEl.contains(e.target as Node) &&
        !this.searchResultsEl.contains(e.target as Node)
      ) {
        this.searchResultsEl.style.display = 'none';
      }
    });
  }

  private bindEvents(root: HTMLElement): void {
    const welcomeEl = root.querySelector('#welcome-overlay') as HTMLElement;
    root.querySelector('#btn-enter-world')!.addEventListener('click', () => {
      welcomeEl.classList.add('is-leaving');
      window.setTimeout(() => {
        welcomeEl.style.display = 'none';
      }, 280);
      this.callbacks.onEnterWorld();
    });

    this.modeBtns.orbit.addEventListener('click', () => this.selectMode('orbit'));
    this.modeBtns.walk.addEventListener('click', () => this.selectMode('walk'));
    this.modeBtns.bike.addEventListener('click', () => this.selectMode('bike'));
    this.modeBtns.car.addEventListener('click', () => this.selectMode('car'));
    this.modeBtns.fly.addEventListener('click', () => this.selectMode('fly'));

    const cycleTimeAndSync = () => {
      const res = this.callbacks.onCycleTime();
      this.timeBtnEl.textContent = res.icon;
      this.timeBtnEl.setAttribute('data-tooltip', `${res.label} [T]`);
    };

    const cycleWeatherAndSync = () => {
      const res = this.callbacks.onCycleWeather();
      this.weatherBtnEl.textContent = res.icon;
      this.weatherBtnEl.setAttribute('data-tooltip', `${res.label} [G]`);
    };

    const toggleCameraAndSync = () => {
      if (this.currentMode === 'orbit') return;
      this.isFirstPerson = this.callbacks.onToggleCamera();
      this.cameraBtnEl.setAttribute(
        'data-tooltip',
        this.isFirstPerson ? 'Kamera 1. os. [V]' : 'Kamera 3. os. [V]'
      );
      this.crosshairEl.classList.toggle('visible', this.isFirstPerson);
    };

    const toggleMuteAndSync = () => {
      const muted = this.callbacks.onToggleMute();
      this.muteBtnEl.textContent = muted ? '🔇' : '🔊';
      this.muteBtnEl.setAttribute(
        'data-tooltip',
        muted ? 'Dźwięk wyciszony [N]' : 'Dźwięk włączony [N]'
      );
    };

    this.timeBtnEl.addEventListener('click', cycleTimeAndSync);
    this.weatherBtnEl.addEventListener('click', cycleWeatherAndSync);
    this.cameraBtnEl.addEventListener('click', toggleCameraAndSync);
    this.muteBtnEl.addEventListener('click', toggleMuteAndSync);
    this.guideBtnEl.addEventListener('click', () => this.toggleGuide());
    this.minimapToggleBtnEl.addEventListener('click', () => {
      this.setMinimapVisible(!this.isMinimapVisible);
    });

    root.querySelector('#btn-close-guide')!.addEventListener('click', () => this.toggleGuide(false));

    // Tour controls
    root.querySelector('#tour-speak-btn')!.addEventListener('click', () => {
      this.tourNarratorOn = !this.tourNarratorOn;
      if (!this.tourNarratorOn) {
        stopPolishSpeech();
        this.tourSpeakBtn.textContent = '🔊 Lektor PL';
      } else if (this.activeTour) {
        const st = this.activeTour.stops[this.activeTourStopIdx];
        this.tourSpeakBtn.textContent = '⏹ Cisza';
        speakPolish(`${st.title}. ${st.narration}`);
      }
    });
    root.querySelector('#tour-go-btn')!.addEventListener('click', () => {
      if (!this.activeTour) return;
      const st = this.activeTour.stops[this.activeTourStopIdx];
      this.navigateTo(st.x, st.z, st.spawnOffset, 82);
    });
    root.querySelector('#tour-prev-btn')!.addEventListener('click', () => {
      if (!this.activeTour) return;
      this.activeTourStopIdx = Math.max(0, this.activeTourStopIdx - 1);
      this.tourStopAnnounced = false;
      this.callbacks.onTourStopChange(this.activeTourStopIdx);
      this.renderActiveTourStop();
    });
    root.querySelector('#tour-next-btn')!.addEventListener('click', () => {
      if (!this.activeTour) return;
      if (this.activeTourStopIdx < this.activeTour.stops.length - 1) {
        this.activeTourStopIdx++;
        this.tourStopAnnounced = false;
        this.callbacks.onTourStopChange(this.activeTourStopIdx);
        this.renderActiveTourStop();
        const st = this.activeTour.stops[this.activeTourStopIdx];
        this.navigateTo(st.x, st.z, st.spawnOffset, 82);
      } else {
        this.stopTour();
      }
    });
    root.querySelector('#tour-close-btn')!.addEventListener('click', () => this.stopTour());

    this.bindSearchEvents();

    // Guide tabs
    const tabs = [
      { id: 'landmarks', btn: root.querySelector('#tab-landmarks')!, panel: root.querySelector('#panel-landmarks')! },
      { id: 'places', btn: root.querySelector('#tab-places')!, panel: root.querySelector('#panel-places')! },
      { id: 'tours', btn: root.querySelector('#tab-tours')!, panel: root.querySelector('#panel-tours')! },
      { id: 'timeline', btn: root.querySelector('#tab-timeline')!, panel: root.querySelector('#panel-timeline')! },
    ];
    this.tabSwitchers = tabs.map((t) => {
      const select = () => {
        tabs.forEach((other) => {
          other.btn.classList.toggle('active', other === t);
          other.panel.classList.toggle('active', other === t);
        });
      };
      t.btn.addEventListener('click', select);
      return { id: t.id, select };
    });

    // Category filter chips
    root.querySelectorAll('#place-filter-chips .oc-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        root.querySelectorAll('#place-filter-chips .oc-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        this.placeFilter = (chip.getAttribute('data-cat') as PlaceCategory | 'all') || 'all';
        this.populatePlacesList();
      });
    });

    // Landmark proximity prompt & story modal
    this.promptEl.addEventListener('click', () => {
      if (this.activeLandmark) this.openStory(this.activeLandmark);
    });
    root.querySelector('#btn-close-story')!.addEventListener('click', () => this.closeStory());
    this.storyModalEl.addEventListener('click', (e) => {
      if (e.target === this.storyModalEl) this.closeStory();
    });

    // Building inspector card
    root.querySelector('#inspector-close')!.addEventListener('click', () => {
      this.hideInspectedEntity();
      this.callbacks.onClearSelection();
    });
    this.inspectorGoBtn.addEventListener('click', () => {
      if (!this.inspectedEntity) return;
      const e = this.inspectedEntity;
      if (this.currentMode === 'orbit') {
        this.callbacks.onFlyTo(e.worldX, e.worldZ, Math.max(36, e.viewDist));
      } else {
        this.callbacks.onWalkTo(e.spawnX, e.spawnZ, e.worldX, e.worldZ);
      }
      if (e.landmark) this.markDiscovered(e.landmark);
    });
    this.inspectorStoryBtn.addEventListener('click', () => {
      if (this.inspectedEntity?.landmark) {
        this.openStory(this.inspectedEntity.landmark);
      }
    });

    // Touch D-pad
    const activeTouchKeys = new Set<string>();
    const emitVirtual = () => {
      const fwd = (activeTouchKeys.has('fwd') ? 1 : 0) - (activeTouchKeys.has('back') ? 1 : 0);
      const right = (activeTouchKeys.has('right') ? 1 : 0) - (activeTouchKeys.has('left') ? 1 : 0);
      const asc = (activeTouchKeys.has('up') ? 1 : 0) - (activeTouchKeys.has('down') ? 1 : 0);
      this.callbacks.onVirtualInput(fwd, right, asc);
    };
    root.querySelectorAll('#touch-controls .oc-touch-btn').forEach((btn) => {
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
        root
          .querySelectorAll('#touch-controls .oc-touch-btn.pressed')
          .forEach((b) => b.classList.remove('pressed'));
        emitVirtual();
      }
    });

    // Minimap controls
    const setZoomIndex = (next: number): void => {
      this.zoomIndex = Math.max(0, Math.min(ZOOM_LEVELS.length - 1, next));
      this.minimapZoomLabelEl.textContent = ZOOM_LEVELS[this.zoomIndex].label;
      this.lastMinimapBgKey = '';
    };
    root.querySelector('#minimap-zoom-out')!.addEventListener('click', () => setZoomIndex(this.zoomIndex - 1));
    root.querySelector('#minimap-zoom-in')!.addEventListener('click', () => setZoomIndex(this.zoomIndex + 1));
    this.minimapZoomLabelEl.addEventListener('click', () =>
      setZoomIndex((this.zoomIndex + 1) % ZOOM_LEVELS.length)
    );
    this.minimapExpandBtn.addEventListener('click', () => this.toggleMinimapExpanded());

    this.minimapCanvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        setZoomIndex(this.zoomIndex + (e.deltaY < 0 ? 1 : -1));
      },
      { passive: false }
    );

    const canvasToWorld = (e: MouseEvent) => {
      const rect = this.minimapCanvas.getBoundingClientRect();
      const cssX = e.clientX - rect.left;
      const cssY = e.clientY - rect.top;
      const wx = this.lastMapCenterX + (cssX / rect.width - 0.5) * this.lastMapSpan;
      const wz = this.lastMapCenterZ + (cssY / rect.height - 0.5) * this.lastMapSpan;
      return { wx, wz, cssX, cssY, rect };
    };

    const findHoveredTarget = (cssX: number, cssY: number, rect: DOMRect) => {
      const worldPerPx = this.lastMapSpan / rect.width;
      const hitWorldR = 12 * worldPerPx;
      const clickWX = this.lastMapCenterX + (cssX / rect.width - 0.5) * this.lastMapSpan;
      const clickWZ = this.lastMapCenterZ + (cssY / rect.height - 0.5) * this.lastMapSpan;

      let best: {
        kind: 'landmark' | 'place';
        id: string;
        name: string;
        x: number;
        z: number;
        spawnOffset: [number, number];
        lm?: LandmarkData;
      } | null = null;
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
        this.minimapTooltipEl.textContent = hit.name;
        return;
      }
      if (!pointInPolygon(wx, wz, this.data.boundary)) {
        this.minimapTooltipEl.textContent = 'Poza granicą Markowej';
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
      this.minimapTooltipEl.textContent = `${hamlet} • PPM: cel`;
    });

    this.minimapCanvas.addEventListener('mouseleave', () => {
      this.minimapTooltipEl.textContent = 'Kliknij, aby się przenieść';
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
        this.callbacks.onSetWaypoint(tx, tz);
        this.populateGuideList();
        this.populatePlacesList();
        this.lastMinimapBgKey = '';
        return;
      }

      if (hit) {
        this.navigateTo(hit.x, hit.z, hit.spawnOffset, 86);
        if (hit.lm) this.markDiscovered(hit.lm);
        if (this.isMinimapExpanded) this.toggleMinimapExpanded(false);
        return;
      }

      if (!pointInPolygon(wx, wz, this.data.boundary)) {
        this.showBoundaryWarning();
        return;
      }
      if (this.currentMode === 'orbit') {
        this.callbacks.onFlyTo(wx, wz, 140);
      } else {
        this.callbacks.onWalkTo(wx, wz, wx, wz);
      }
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
      this.callbacks.onSetWaypoint(tx, tz);
      this.populateGuideList();
      this.populatePlacesList();
      this.lastMinimapBgKey = '';
      this.minimapTooltipEl.textContent = `Cel: ${hit ? hit.name : 'punkt na mapie'}`;
    });

    // Global keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (welcomeEl.style.display !== 'none') return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        this.searchInputEl.focus();
        return;
      }
      if (e.code === 'Digit1') this.selectMode('orbit');
      else if (e.code === 'Digit2') this.selectMode('walk');
      else if (e.code === 'Digit3') this.selectMode('bike');
      else if (e.code === 'Digit4') this.selectMode('car');
      else if (e.code === 'Digit5') this.selectMode('fly');
      else if (e.code === 'KeyT') cycleTimeAndSync();
      else if (e.code === 'KeyG') cycleWeatherAndSync();
      else if (e.code === 'KeyV') toggleCameraAndSync();
      else if (e.code === 'KeyN') toggleMuteAndSync();
      else if (e.code === 'KeyM') {
        if (this.isStoryOpen) this.closeStory();
        this.toggleGuide();
      } else if (e.code === 'KeyE') {
        if (this.isStoryOpen) this.closeStory();
        else if (this.activeLandmark) this.openStory(this.activeLandmark);
      } else if (e.code === 'Tab') {
        e.preventDefault();
        if (!this.isMinimapVisible) this.setMinimapVisible(true);
        else this.toggleMinimapExpanded();
      } else if (e.code === 'Escape') {
        if (this.isStoryOpen) this.closeStory();
        else if (this.searchResultsEl.style.display !== 'none') {
          this.searchResultsEl.style.display = 'none';
        } else if (this.inspectedEntity) {
          this.hideInspectedEntity();
          this.callbacks.onClearSelection();
        } else if (this.isMinimapExpanded) this.toggleMinimapExpanded(false);
        else if (this.isGuideOpen) this.toggleGuide(false);
      }
    });

    // Keep unused reference lint-happy (used for opening tours tab from keyboard/external if needed)
    void this.tabSwitchers;
  }

  private drawMinimap(px: number, pz: number, yaw: number): void {
    const outCtx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;

    const { minX, maxX, minZ, maxZ } = this.data.meta;
    const level = ZOOM_LEVELS[this.zoomIndex];
    const fullSpan = Math.max(maxX - minX, maxZ - minZ) * 1.08;
    const span = level.span === 0 ? fullSpan : level.span;
    const cxWorld = level.span === 0 ? (minX + maxX) * 0.5 : px;
    const czWorld = level.span === 0 ? (minZ + maxZ) * 0.5 : pz;

    this.lastMapCenterX = cxWorld;
    this.lastMapCenterZ = czWorld;
    this.lastMapSpan = span;

    const step = Math.max(10, span / 60);
    const qcx = level.span === 0 ? 0 : Math.round(cxWorld / step);
    const qcz = level.span === 0 ? 0 : Math.round(czWorld / step);
    const bgKey = `${w}:${this.zoomIndex}:${this.isMinimapExpanded ? 1 : 0}:${qcx}:${qcz}:${this.discovered.size}:${this.waypointCoords?.id ?? ''}`;

    const toMapX = (wx: number) => w * 0.5 + ((wx - cxWorld) / span) * w;
    const toMapY = (wz: number) => h * 0.5 + ((wz - czWorld) / span) * h;
    const pinScale = this.isMinimapExpanded ? 1.55 : 1.0;

    if (bgKey !== this.lastMinimapBgKey) {
      this.lastMinimapBgKey = bgKey;
      if (this.minimapBgCanvas.width !== w || this.minimapBgCanvas.height !== h) {
        this.minimapBgCanvas.width = w;
        this.minimapBgCanvas.height = h;
      }
      const ctx = this.minimapBgCtx;
      ctx.fillStyle = '#0b1116';
      ctx.fillRect(0, 0, w, h);

      // Village boundary polygon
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

      // Waterways
      ctx.strokeStyle = 'rgba(74, 155, 204, 0.62)';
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

      // Buildings when zoomed in or expanded
      if (span <= 1400 || this.isMinimapExpanded) {
        const halfVis = span * 0.55;
        ctx.fillStyle = 'rgba(214, 198, 172, 0.5)';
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

      // Roads
      for (const r of this.data.roads) {
        if (r.p.length < 2) continue;
        if (r.k === 'path' && span > 1300) continue;
        ctx.strokeStyle =
          r.k === 'main'
            ? 'rgba(241, 245, 249, 0.85)'
            : r.k === 'local'
            ? 'rgba(148, 163, 184, 0.46)'
            : 'rgba(148, 163, 184, 0.24)';
        ctx.lineWidth = r.k === 'main' ? (span <= 600 ? 4.5 : 2.4) : span <= 600 ? 2.2 : 1.0;
        ctx.beginPath();
        r.p.forEach(([x, z], i) => {
          if (i === 0) ctx.moveTo(toMapX(x), toMapY(z));
          else ctx.lineTo(toMapX(x), toMapY(z));
        });
        ctx.stroke();
      }

      // Hamlet labels
      if (this.isMinimapExpanded || (span >= 1200 && span <= 3000)) {
        ctx.font = this.isMinimapExpanded ? '600 20px sans-serif' : '600 15px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
        for (const hm of this.data.hamlets || []) {
          const hx = toMapX(hm.x);
          const hy = toMapY(hm.z);
          if (hx < 20 || hx > w - 20 || hy < 20 || hy > h - 20) continue;
          ctx.fillText(hm.name.replace(' (Centrum)', ''), hx, hy - 8);
        }
      }

      // Places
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

      // Landmarks
      for (const lm of this.data.landmarks) {
        const lx = toMapX(lm.x);
        const ly = toMapY(lm.z);
        const isTarget = this.waypointCoords?.id === lm.id;
        ctx.fillStyle = isTarget ? '#38bdf8' : this.discovered.has(lm.id) ? '#4ade80' : '#eab308';
        ctx.beginPath();
        ctx.arc(lx, ly, (isTarget ? 6.8 : 4.6) * pinScale, 0, Math.PI * 2);
        ctx.fill();
      }

      // Free map waypoint
      if (this.waypointCoords && this.waypointCoords.id === 'map-pin') {
        const wx = toMapX(this.waypointCoords.x);
        const wy = toMapY(this.waypointCoords.z);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(wx, wy, 8 * pinScale, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Fast cached blit + live directional arrow
    outCtx.drawImage(this.minimapBgCanvas, 0, 0);
    const mx = toMapX(px);
    const my = toMapY(pz);
    outCtx.save();
    outCtx.translate(mx, my);
    outCtx.rotate(-yaw);
    outCtx.scale(pinScale, pinScale);
    outCtx.fillStyle = '#eab308';
    outCtx.strokeStyle = '#0b1116';
    outCtx.lineWidth = 2;
    outCtx.beginPath();
    outCtx.moveTo(0, -10);
    outCtx.lineTo(7, 8);
    outCtx.lineTo(0, 4);
    outCtx.lineTo(-7, 8);
    outCtx.closePath();
    outCtx.fill();
    outCtx.stroke();
    outCtx.restore();
  }
}
