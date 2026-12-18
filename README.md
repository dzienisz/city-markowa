# Markowa 3D — Wirtualny Spacer po Wsi na Podkarpaciu

Interaktywny świat 3D odwzorowujący wyłącznie obszar wsi **Markowa** (powiat łańcucki, województwo podkarpackie) — z rzeczywistą rzeźbą terenu, ortofotomapą lotniczą, tysiącami budynków wzbogaconych o modele **GUGiK LoD2 / BDOT10k**, fotorealistycznymi materiałami PBR z **Poly Haven**, chodnikami, polskimi znakami drogowymi oraz bogatą warstwą historyczną i lokalnymi punktami usługowymi.

Więcej szczegółów technicznych, statystyk i wniosków z budowy projektu znajdziesz w pliku [PROJECT_NOTES.md](./PROJECT_NOTES.md).

---

## Główne funkcje

- **Ścisłe granice Markowej:** Świat ograniczony do dokładnego 585-punktowego poligonu granicy wsi z OpenStreetMap (`R5473237`) ze złotą linią graniczną i słupkami.
- **Zabytki i historia Markowej:**
  - Kościół pw. św. Doroty,
  - Muzeum Polaków Ratujących Żydów im. Rodziny Ulmów wraz z Sadem Pamięci, Ścianą Pamięci i Pomnikiem z 2004 r.,
  - Skansen Zagroda-Muzeum Wsi Markowa (chałupa kmieca, wiatrak koźlak, kuźnia, sołek, stodoła, studnia z żurawiem),
  - Cmentarz Parafialny i przydrożne kapliczki.
- **3 szkoły, piekarnie i punkty usługowe:** Szkoła Główna (1351) z boiskiem **Orlik**, Filie nr 1 (1685) i nr 2 (1127), dwie lokalne piekarnie, Biedronka, Delikatesy Centrum, poczta, apteka/ośrodek zdrowia, OSP, GS, bank oraz 5 przystanków `PRZYSTANEK Markowa`.
- **Realistyczne budynki, drogi i znaki:** Dachy i piętra dopasowane z GUGiK LoD2 & BDOT10k, mapy normalnych i chropowatości PBR, chodniki z kostki brukowej z krawężnikami, pasy `P-10` i polskie znaki drogowe (`D-42/D-43`, `B-33`, `D-1`, `A-7`, `D-6`, `A-17`, tablice kierunkowe `E-1/E-2`, `E-22b`, słupki `U-1a`).
- **Interaktywna minimapa i HUD:** Bieżąca niebieska tabliczka z przysiółkiem, ulicą i numerem domu, kompas, 5 poziomów przybliżenia minimapy, kliknięcie LPM do teleportacji, PPM do ustawienia znacznika celu, duży podgląd mapy (`⤢ Duża`) oraz 3-zakładkowy Przewodnik (`Zabytki`, `Szkoły i Usługi`, `Oś czasu`).
- **Żyjąca wieś, pogoda i dźwięk:** Pory dnia (`Rano`, `Popołudnie`, `Zachód`, `Noc`), pogoda (`Pogodnie`, `Mgła`, `Deszcz`, `Jesień`) oraz przestrzenny dźwięk Web Audio.

---

## Sterowanie

- `W A S D` / Strzałki — poruszanie się (z `Shift` bieg)
- Mysz / Przeciąganie — obrót kamery
- `1` / `2` / `3` — tryby poruszania: **Pieszy**, **Rower**, **Dron / UFO**
- `Spacja` / `C` — skok (lub lot w górę / w dół w trybie Drona)
- `V` — zmiana widoku kamery (1. / 3. osoba)
- `M` — otwórz / zamknij Przewodnik po Markowej
- `T` — zmiana pory dnia
- `G` — zmiana pogody / pory roku
- `N` — wycisz / włącz dźwięk
- **Minimapa:** kliknięcie LPM przenosi w wybrane miejsce, PPM stawia znacznik celu na mapie i w świecie

---

## Uruchomienie lokalne

Wymagany Node.js (np. v20+) oraz npm.

```bash
npm install
npm run dev
```

Aplikacja uruchomi się pod adresem `http://localhost:5173/`.

### Budowanie wersji produkcyjnej

```bash
npm run build
npm run preview
```

### Opcjonalne skrypty odświeżania danych przestrzennych i tekstur

Dane są już wygenerowane w `public/data/` oraz `public/textures/`. W razie potrzeby ponownego pobrania lub aktualizacji:

```bash
npm run fetch-data      # OSM (Overpass) + siatka wysokości EU-DEM 25m
npm run fetch-ortho     # Ortofotomapa z Geoportalu (GUGiK WMS)
npm run enrich-places   # Przysiółki, szkoły, usługi, adresy
npm run fetch-pbr       # Tekstury PBR 1K z Poly Haven (wymaga sieci)
npm run enrich-gugik    # Python 3: dopasowanie GUGiK LoD2 i BDOT10k
```

---

## Źródła danych i licencje

- **OpenStreetMap** — obrysy budynków, dróg, cieków i adresów (© współtwórcy OpenStreetMap, ODbL).
- **GUGiK / Geoportal.gov.pl** — Ortofotomapa lotnicza, Modele 3D Budynków LoD2 (CityGML) oraz BDOT10k dla powiatu łańcuckiego (CC BY 4.0).
- **EU-DEM / OpenTopoData** — numeryczny model wysokościowy.
- **Poly Haven** — tekstury PBR materiałów (CC0).
