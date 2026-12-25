# Markowa 3D — Wnioski i Dokumentacja Techniczna Projektu

> Szczegółowy zapis architektury, źródeł danych przestrzennych, rozwiązań problemów oraz dalszej roadmapy rozwoju interaktywnego świata 3D wsi **Markowa** (powiat łańcucki, województwo podkarpackie).

---

## 1. Wizja i ograniczenia projektowe

- **Zakres terytorialny (ścisła granica wsi):** Cały świat 3D, generowana zieleń, drogi, chodniki, znaki drogowe oraz ruch postaci są ściśle zamknięte wewnątrz **585-punktowego wielokąta granicy administracyjnej wsi Markowa** (relacja OpenStreetMap `5473237`, TERYT powiat `1810`, gmina `1810052`). Sąsiednie miejscowości (np. Husów, Tarnawka, Gać) nie są budowane poza obrysem wsi, a kontroler postaci (`clampToMarkowa`) zatrzymuje gracza na złotej linii granicznej.
- **Technologia:** WebGL / Three.js + TypeScript + Vite (`three ^0.174.0`, `typescript ^5.8.2`, `vite ^6.2.0`), zapewniające błyskawiczne uruchamianie bezpośrednio w przeglądarce bez konieczności instalacji silnika gry.
- **Język i osadzenie lokalne:** Cały interfejs, nazewnictwo historycznych przysiółków, punkty adresowe, opisy zabytków, szkół, sklepów oraz polskie znaki drogowe są przygotowane w języku polskim dla mieszkańców Markowej i odwiedzających.

---

## 2. Zintegrowane źródła danych i statystyki (`public/data/markowa.json`)

| Źródło danych | Zakres i format | Wyniki / Statystyki w Markowej |
|---|---|---|
| **OpenStreetMap (Overpass API)** | Obrysy budynków, sieć dróg, cieki wodne, użytkowanie terenu, punkty POI | **3248** budynków, **1410** odcinków dróg, **278** odcinków cieków (Markówka), **69** obszarów landuse, **11** przysiółków, **9600** drzew |
| **GUGiK NMT 1 m LiDAR (`WCS DigitalTerrainModelFormatTIFF`)** | Wysokorozdzielcza siatka `400×400` zakodowana jako `uint16` (`public/data/dem_markowa.bin`, **313 KB**, dokładność `1 cm`) | Zakres **206,0–348,6 m n.p.m.** (`0` fallbacków), Kościół św. Doroty: `228,66 m n.p.m.` |
| **GUGiK PRG (`PRG_PunktyAdresowe_1810`)** | Oficjalna baza punktów adresowych powiatu łańcuckiego przefiltrowana do Markowej | **1494** oficjalne numery domów w Markowej (indeksowane siatką przestrzenną `120 m`) |
| **GUGiK Geoportal Ortofotomapa WMS** | 4 kafelki HighResolution `2048×2048` (`public/data/ortho_*.webp`) | Złożone w teksturę **4096×4096** zamaskowaną do granicy Markowej |
| **GUGiK Modele 3D Budynków LoD2 (CityGML `1810_gml.zip`, CC BY 4.0)** | Triangulowane 1:1 połacie `RoofSurface` + `WallSurface` (`public/data/lod2_mesh.bin`, **3,57 MB**) | **2221** budynków 3D (`40 062` trójkątów ścian + `22 251` trójkątów dachów) |
| **GUGiK BDOT10k (`1810_SHP.zip`, CC BY 4.0)** | Warstwy `OT_SKRP_L` (ciągi piesze) i `OT_BUBD_A` (kondygnacje) | **65** oficjalnych ciągów pieszych + **470** uzupełnień kondygnacji z puli **3046** budynków BDOT10k |
| **OSM Details (`scripts/enrich-markowa-details.mjs`)** | Rzeczywiste przejścia, mury/żywopłoty i chodniki z Overpass | **29** przejść `highway=crossing`, **8** murów/żywopłotów (usunięto ciężkie grafitowe płotki — Opcja B), **82** ciągi piesze |
| **Poly Haven (CC0) + Wikimedia Commons** | 27 tekstur 1K PBR (WebP) w `public/textures/` + 3 zdjęcia zabytków w `public/images/` | **4,3 MB** (kompresja z ~18 MB JPG) + **272 KB** zdjęć do modali (`muzeum.webp`, `kosciol.webp`, `skansen.webp`) |

### Historyczne przysiółki Markowej zaimplementowane w świecie
`Folwarczne (Centrum)`, `Cierpisz`, `Górna Karczma`, `Średnia Karczma`, `Kazimierz`, `Krzyżówka`, `Nizina`, `Zagumnie`, `Fleszarówka`, `Górki`, `Przemyśl`.

### Dedykowane modele zabytków, szkół i usług
- **Zabytki i historia:** Kościół pw. św. Doroty, Muzeum Rodziny Ulmów (z Sadem Pamięci, Ścianą Pamięci, basenem refleksyjnym i Pomnikiem 2004 z 9 urnami), Skansen Zagroda-Muzeum (chałupa kmieca z przysłupami, wiatrak koźlak, kuźnia z kowadłem, sołek, stodoła, studnia z żurawiem, wóz drabiniasty, ul kłodowy, bocianie gniazdo), Cmentarz Parafialny, 6 przydrożnych kapliczek.
- **3 szkoły:** Szkoła Podstawowa im. Bł. Rodziny Ulmów nr 1351 (z boiskiem **Orlik**, bramkami, masztami oświetleniowymi, boiskiem tartanowym i pawilonem szatniowym) oraz Filie nr 1 (`1685`) i nr 2 (`1127`) z boiskami i placami zabaw.
- **Piekarnie, handel i usługi (20 punktów):** 2 piekarnie (*W Starym Młynie* `1041`, *Jaworzanka* `382`), Biedronka (`164A`), Delikatesy Centrum (`165`), pasaż Rossmann/Pepco/Aljan (`1583A`), GS Markowa (`1246`), Poczta Polska (`1399`), Apteka/Ośrodek Zdrowia (`1362`), Przychodnia Krzyżówka (`1679`), Bank Spółdzielczy, Stacja Paliw Ewa, OSP Markowa 1 i 2 oraz 5 wiat przystankowych `PRZYSTANEK Markowa`.

---

## 3. Architektura aplikacji (`src/` i `scripts/`)

### Pipeline danych (`scripts/`)
- `scripts/fetch-markowa-data.mjs` (`npm run fetch-data`): pobiera granicę wsi (`R5473237`), geometrię OSM (Overpass) oraz siatkę wysokości EU-DEM 25m i generuje bazowy zbiór drzew.
- `scripts/fetch-orthophoto.mjs` (`npm run fetch-ortho`): pobiera 4 kafelki ortofotomapy z Geoportalu (`ortho_0_0.jpg` .. `ortho_1_1.jpg`).
- `scripts/enrich-markowa-places.mjs` (`npm run enrich-places`): dodaje przysiółki, 20 punktów usługowo-szkolnych, 100 kotwic adresowych i usuwa nakładające się generyczne bryły OSM (`suppressZones`).
- `scripts/fetch-pbr-textures.mjs` (`npm run fetch-pbr`): pobiera 27 tekstur 1K PBR z API Poly Haven do `public/textures/`.
- `scripts/enrich-gugik-data.py` (`npm run enrich-gugik`): parsuje archiwa GUGiK LoD2 (`1810_gml.zip`) oraz BDOT10k (`1810_SHP.zip`), przelicza `EPSG:2180 -> WGS84 -> [x, z]` i zapisuje realne parametry dachów, pięter oraz chodników do `public/data/markowa.json`.
- `scripts/enrich-gugik-pro.py`: pobiera oficjalny rejestr adresów GUGiK PRG (`1494` numery w Markowej), siatkę LiDAR NMT 1 m z WCS (`dem_markowa.bin`, `400×400`) oraz trianguluje prawdziwe wielokąty `RoofSurface` + `WallSurface` z CityGML LoD2 (`lod2_mesh.bin`, `2221` budynków, round-trip `EPSG:2180` błąd `0,00081 m`).

### Moduły aplikacji (`src/`)
- `src/types.ts`: typy TypeScript dla danych Markowej (`MarkowaData`, `BuildingData` z `rh/rf/lv`, `PlaceData`, `HamletData`, `AddressAnchor`, `sidewalks`).
- `src/main.ts`: inicjalizacja sceny Three.js, postprocessingu (`EffectComposer`, `GTAOPass`, `UnrealBloomPass`, `OutputPass`), główna pętla animacji i spięcie wszystkich systemów.
- `src/world/terrain.ts`: siatka terenu EU-DEM 25m z ortofotomapą 4K WebP, korytem potoku Markówka, egzekwowaniem granicy wsi, złotą wstęgą graniczną oraz dwuskalowym shaderem detalu trawy (`onBeforeCompile`).
- `src/world/textures.ts`: hybrydowy silnik tekstur PBR (WebP) łączący prawdziwe mapy `Diffuse/Normal/Roughness` z Poly Haven z rysowanymi na canvasie 512×512 oknami (1–3 piętra) i mapą emisyjną do nocnego podświetlenia.
- `src/world/buildings.ts`: generacja połączonej geometrii ~3250 budynków (5 typów dachów, gąsiory kalenicowe, kominy z cegły, okna zależne od kondygnacji, brak okien mieszkalnych w budynkach gospodarczych) oraz `CollisionGrid`.
- `src/world/roadsAndWater.ts`: drogi asfaltowe PBR (`P-7b`, `P-1a`), podniesione chodniki z kostki brukowej i betonowe krawężniki z wycięciami na skrzyżowaniach/zjazdach (`6,2 m`), pasy `P-10` wyłącznie w realnych przejściach OSM, słupy energetyczne z przewodami wzdłuż DW 881, animowany potok Markówka, mostki i latarnie uliczne.
- `src/world/fences.ts`: Opcja B — wyłącznie rzeczywiste mury (`wall`) i żywopłoty (`hedge`) z OSM (bez sztucznych ogrodzeń przydrożnych i grafitowych płyt).
- `src/world/crops.ts`: do ~16 000 falujących na wietrze kęp zbóż (pszenica, kukurydza, rzepak) na prawdziwych polach `farmland` z OSM, z podziałem na pasy i GPU wygaszaniem dystansowym (`95–145 m`).
- `src/world/tourSystem.ts`: 3 szlaki „Spacer z Przewodnikiem” (*Szlak Rodziny Ulmów*, *Śladami Dawnej Wsi*, *Markowa Dziś*), złota wstęga trasy na terenie, pulsujący punkt przystanku i polski lektor Web Speech API (`pl-PL`).
- `src/world/roadSigns.ts`: polskie znaki drogowe na ocynkowanych słupkach (`D-42`, `D-43`, `B-33 50/40`, `D-1`, `A-7`, `D-6` wyłącznie na realnych przejściach OSM, `A-17`, zielone tablice `E-1/E-2`, brązowe znaki turystyczne `E-22b`, słupki prowadzące `U-1a`).
- `src/world/landmarks.ts`, `src/world/places.ts`: wierne fotograficznie modele zabytków (Muzeum Rodziny Ulmów z kortenu z bramą i Ścianą Pamięci, Kościół św. Doroty, Skansen), 3 szkół, piekarni, sklepów, usług oraz promień celu nawigacyjnego.
- `src/world/trees.ts`: 9600 instancjonowanych drzew i 2200 krzewów zbudowanych z kart liści/igliwia (`alphaTest: 0.42`, falowanie na wietrze, tryb jesienny) oraz ~16 200 kęp trawy i kwiatów z wygaszaniem dystansowym w shaderze GPU (`70–105 m`).
- `src/world/livingWorld.ts`, `src/world/skyAndLighting.ts`: spacerujący mieszkańcy, samochody zwalniające przed przejściami dla pieszych (światła stopu + pochylenie na górkach), 8 rowerzystów, krążące ptaki, proceduralne niebo z chmurami i gwiazdami, 3-kaskadowe cienie **`CSM`** (`maxFar: 300`, bezpieczne łańcuchowanie `onBeforeCompile` + `customProgramCacheKey`), 4 pory dnia, 4 stany pogody (w tym deszcz 3D) oraz środowisko odbić PMREM.
- `src/world/locationResolver.ts`: rozpoznawanie aktualnego przysiółka, drogi i numeru pobliskiego domu (siatka przestrzenna `120 m` dla 1494 adresów PRG) dla niebieskiej tabliczki lokalizacyjnej.
- `src/player/playerModels.ts`, `src/player/humanController.ts`: szczegółowe modele i fizyka dla 4 trybów — pieszy (`1`), rower (`2`), statek UFO z zielonym pilotem (`3`), samochód (`4`, `RLA 48M2`, światła stop/cofania/reflektory) + sterowanie dotykowe (mobile).
- `src/audio/soundscape.ts`: przestrzenna synteza Web Audio (wiatr, szum Markówki, deszcz, ptaki/świerszcze, dzwon kościelny, kroki, rower, UFO, silnik auta).
- `src/ui/hud.ts`, `src/style.css`: HUD z kompasem, tabliczką ulicy, wyszukiwarką `Znajdź dom/miejsce [/]` (1494 adresy PRG), kartą aktywnego spaceru `🎧 Spacer`, licznikiem odkrytych zabytków `0/9`, 4-zakładkowym Przewodnikiem, realnymi zdjęciami Wikimedia Commons w modalu historii (`#story-modal`), kontrolkami dotykowymi oraz interaktywną minimapą.

---

## 4. Wnioski techniczne i rozwiązane wyzwania (Lessons Learned)

1. **Stabilność pobierania z Overpass API i Open-Meteo:**
   - Zapytania `area(3605473237)` powodowały częste błędy 502/504; rozwiązanie stanowiło przejście na zapytania `bbox` z lokalnym przycięciem `pointInPolygon` oraz rotacją luster (`overpass-api.de`, `maps.mail.ru`, `lz4.overpass-api.de`).
   - Open-Meteo Elevation zwracało HTTP 429 przy większych siatkach; niezawodnie zadziałało OpenTopoData EU-DEM 25m z odstępem zapytań 1080 ms.
2. **Integracja polskich danych GUGiK (`EPSG:2180` PUWG 1992):**
   - Katalog `/InneDane/Budynki3D/LOD2/` nie udostępnia listowania plików, ale dokładne adresy ZIP powiatów (np. `1810_gml.zip`) zwraca usługa WMS `ModeleBudynkow3D` przez `GetFeatureInfo`.
   - Pliki CityGML LoD2 z powiatu łańcuckiego przechowują współrzędne w tagach `<gml:pos srsDimension="3">` (zamiast `<gml:posList>`) oraz używają polskich kodów dachów (m.in. `1130` obok `1030/1040/1010/1000`).
   - W plikach `.dbf` z BDOT10k nazwy kolumn są obcinane do 10 znaków, więc zamiast sztywnego dopasowania nazwy lepiej wyszukiwać kolumnę zawierającą frazę `KOND`.
   - Automatyczna normalizacja kolejności osi `(Easting ~737000, Northing ~244800)` w połączeniu z testem kontrolnym przed przetwarzaniem wyeliminowała ryzyko odwrócenia osi `X/Y`.
3. **Realizm materiałów i unikanie artefaktów:**
   - Łączenie tekstur Poly Haven (`Diffuse`, `Normal`, `Roughness`) z dynamicznie rysowanymi oknami i drzwiami na canvasie `512×512` pozwala zachować niską liczbę wywołań rysowania (*draw calls*) przy jednoczesnym realizmie tynku, drewna i cegły.
   - Zastosowanie `withWindows = false` dla budynków gospodarczych i wybranych obiektów skansenu (wiatrak, studnia, stodoła) wyeliminowało efekt "mieszkalnych okien na stodole".
   - Dla dedykowanych obiektów (Kościół, Muzeum Ulmów, Skansen, Biedronka) mechanizm `suppressZones` sprawdza zarówno centroidy, jak i wierzchołki wielokątów OSM, usuwając nachodzące na siebie generyczne bryły.
   - Zbliżeniowy shader detalu gruntu (`onBeforeCompile` z wygaszaniem zależnym od odległości od `cameraPosition`) rozwiązuje problem rozmytych pikseli ortofotomapy widocznych z poziomu człowieka.
4. **Nawigacja i użyteczność (UX):**
   - W trybie Drona/UFO bezpośredni skok dokładnie nad koordynaty punktu powodował patrzenie pionowo na dach; odsunięcie kamery o ok. 58 m i ustawienie jej pod kątem 3/4 na cel sprawia, że wybrany zabytek lub szkoła lądują na środku ekranu.

---

## 5. Dalsza roadmapa i przyszłe źródła danych

1. **GUGiK NMT 1 m LiDAR (`WCS DigitalTerrainModelFormatTIFF`) — ZREALIZOWANO:** Siatka `400×400` (`dem_markowa.bin`, `313 KB`, `0` fallbacków) z dokładnością 1 cm i siatką terenu `300×300`.
2. **Pełna geometria połaci dachowych LoD2 (`RoofSurface` + `WallSurface`) — ZREALIZOWANO:** Bezpośrednio triangulowane 2221 budynków CityGML (`lod2_mesh.bin`, `3,57 MB`, `62 313` trójkątów).
3. **Pełny rejestr adresów GUGiK PRG + wyszukiwarka — ZREALIZOWANO:** 1494 oficjalne adresy Markowej + wyszukiwarka `/` w HUD.
4. **Uprawy rolne, ruch drogowy i „Spacer z Przewodnikiem” — ZREALIZOWANO:** Łany zbóż/kukurydzy/rzepaku, auta zwalniające na przejściach + rowerzyści, 3 trasy z polskim lektorem Web Speech API.
5. **Optymalizacja wydajności Desktop 60–120 FPS & Mobile (`src/config/quality.ts`) — ZREALIZOWANO:**
   - Wykryto i usunięto wąskie gardło: `~6,78 mln` trójkątów liści/igliwia z `alphaTest` rysowanych aż 5× na klatkę (`3×2048` CSM + pełny przebieg `GTAOPass` + główny render) oraz `EffectComposer` z `HalfFloat` MSAA.
   - Zredukowano karty liści do płaskich `PlaneGeometry(1,1)` (`2` trójkąty zamiast `8`), wyłączono rzucanie cieni przez korony/krzewy i usunięto `GTAOPass` — spadek obciążenia roślinnością **41,2×** (`164 500` trójkątów w trybie `Średnia`).
   - Dodano 3 profile jakości (`Niska (Tel.)`, `Średnia`, `Wysoka`) z auto-wykrywaniem telefonów, bezpośrednim renderem bez `EffectComposer` na `Niska/Średnia`, cache minimapy na offscreen canvas, throttlingiem kompasu/HUD, licznikiem FPS i responsywnym układem mobilnym (`390×844`).
6. **Dopasowanie wyróżnionych budowli do rzeźby terenu NMT (`src/world/terrainFit.ts`, `terrain.ts`, `landmarks.ts`, `places.ts`) — ZREALIZOWANO:**
   - Usunięto surowe, prostokątne szare bloki fundamentowe (`Box3`) spod wszystkich zabytków i miejsc użyteczności publicznej.
   - Dodano moduł `src/world/terrainFit.ts`: próbkowanie obróconej siatki `3×3` (`sampleFootprint`), dopasowane architektoniczne cokoły/mury oporowe (`createPlinthMesh`), dynamiczne schody z ukośnymi policzkami (`buildEntranceSteps`), alejki i murki płynące po stoku (`buildTerrainConformingPath`, `buildTerrainConformingWall`, `buildTerrainConformingRailFence`).
   - Rozszerzono `TerrainSystem` o `WalkablePad` i liniowe rampy schodowe `WalkableRamp`, dzięki czemu postać wchodzi płynnie po stopniach na tarasy (Plac Pamięci Muzeum Ulmów, Kościół św. Doroty, szkoły, parkingi) bez zapadania się w geometrię.
   - Wszystkie 5 głównych zabytków (Kościół + niezależna Plebania + murek przykościelny z bramą, Muzeum Ulmów z pełnym placem `44×34 m`, czystą skarpą i krótkimi schodami na wyrównanym tarasie, Sad Pamięci z płaskimi alejkami żwirowymi, Skansen ze słupami ganku pod strzechą i płotem po zboczu, Cmentarz Parafialny z 4 murami i 2 bramami) oraz 20 punktów i 5 przystanków osadzono naturalnie na NMT 1 m.
   - Dodano bezpieczne łagodne wyrównania terenu (`gradingPads` w `terrain.ts` z promieniem `outerR` mniejszym niż odległość do LoD2 i DW 881) pod 10 odizolowanymi kompleksami, rozdzielono kolizję `agro-mix` i `osp-markowa-2`, odsunięto maszt Orlika od dachu szatni oraz dodano dwuspadowy dach, okna i drzwi do `Banku Spółdzielczego`.
7. **Dopasowanie dróg, chodników, ścieżek, przejść i mostków do terenu NMT (`src/world/roadsAndWater.ts`, `src/world/places.ts`) — ZREALIZOWANO:**
   - Przebudowano `buildRibbonGeometry`: niezależne próbkowanie wysokości `hL` / `hC` / `hR` co `4–5 m` z uśrednianiem wektorów stycznych (`computeMiterNormal`), 5-wierzchołkowy przekrój dla `main` i `local` z bocznymi skarpami oraz przycinanie ścieżek (`clipPolylineOutsideBoxes`) poza tarasami Muzeum Ulmów i Kościoła.
   - Ścieżki parkowe (`data.sidewalks`) zamieniono z wysokich na `29 cm` ścianek na płaskie wstęgi (`+7 cm`) płynące po zboczu; chodniki DW 881 mają krawężniki zagłębione `-0,35 m` w grunt (`+5–7 cm` ponad asfalt) i zamknięte końcówki przy zjazdach.
   - Przejścia dla pieszych (DW 881 + szkolne) dopasowano siatką wierzchołków do spadku jezdni, mostki nad Markówką pochylono zgodnie z profilem drogi i głęboko zakotwiono przyczółki, a latarnie i słupy energetyczne wydłużono o `0,45–0,5 m` poniżej terenu.
8. **Nowe letnie zdjęcia lotnicze/satelitarne GUGiK HD (`0,375 m/px`) i realne kolory dachów (`scripts/fetch-satellite-hd.py`, `terrain.ts`, `buildings.ts`, `enrich-gugik-pro.py`) — ZREALIZOWANO:**
   - Audyt wykazał, że warstwa GUGiK `StandardResolution` WMS jest nowszym, jasnym letnim nalotem z pełnym Sadem Pamięci (w przeciwieństwie do ciemniejszego jesiennego `HighResolution`).
   - Odświeżono 4 bazowe kafelki `ortho_{0,1}_{0,1}.webp` (`2048×2048`) oraz pobrano siatkę `12×3` (**36** kafelków HD `1024×1024`, `0,375 m/px`, `6,40 MB` w `public/data/ortho_hd/`), strumieniowaną dynamicznie jako blok `2×2` (`768×768 m`) wokół gracza w shaderze terenu (`uHdOrtho` z gładkim przenikaniem `8%` na krawędziach i wyciszeniem sztucznej zieleni).
   - Spróbkowano medianowe nasłonecznione kolory dachów ze zdjęć dla wszystkich `3 248` budynków (7 palet: terakota `458`, antracyt `1 197`, srebrnoszara blacha `1 207`, zieleń `146`, bordo `129`, brąz `106`, strzecha `5`) oraz naprawiono rozciąganie szczytów domów parterowych w LoD2 (`gml_base_z + 0.9` zamiast `+ 2.8`).
9. **Kolejne pomysły na przyszłość:** Zdjęcia street-level (Mapillary), tryb VR/WebXR oraz jeszcze dokładniejsze modele wnętrz głównych zabytków.
