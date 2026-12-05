<img src="assets/icon.svg" width="64" height="64" alt="RSVPreader icon">

# RSVPreader

Offline-first multiplatformní čtečka `.epub` knih postavená na **Tauri v2 (Rust + React + Vite + TypeScript)** s integrovaným režimem rychlého čtení **RSVP (Rapid Serial Visual Presentation)** a přesnou synchronizací pozice čtení na úroveň jednotlivého slova.

---

## 1. Cíl projektu a vize

Cílem projektu **RSVPreader** je vytvořit moderní, rychlou, bezpečnou a čistě offline aplikaci pro čtení libovolných `.epub` knih, která přirozeně propojuje klasické čtení textu s metodou **RSVP**.

Uživatel má veškeré své knihy z připojeného adresáře přehledně v jedné knihovně, může mezi nimi libovolně přepínat bez ztráty rozčtené pozice a kdykoliv plynule přejít z normálního textu do RSVP (od vybraného slova) a zase zpět do normálního textu přesně tam, kde v RSVP skončil. Díky ukládání stavu do připojeného adresáře a identifikaci knih podle obsahového hashe je knihovna přenositelná a snadno synchronizovatelná napříč Windows, Linuxem a Androidem bez nutnosti vlastního cloudu.

---

## 2. Funkční požadavky

### 2.1 Knihovna a správa EPUB souborů
- **Načítání z připojeného adresáře**: Aplikace čte `.epub` soubory z uživatelem zvolené složky (na desktopu přímý přístup k souborovému systému, na Androidu přes Storage Access Framework – SAF) a umožňuje i jednorázově přidat/otevřít jednotlivý `.epub` soubor.
- **Stabilní identifikace knih**: Každá kniha je identifikována obsahovým hashem (**SHA-256**), takže přejmenování nebo přesun `.epub` souboru v adresáři nezpůsobí ztrátu progressu ani upravených metadat.
- **Více rozčtených knih současně**: Uživatel může kdykoliv přepínat mezi libovolným počtem knih; každá kniha má nezávisle uložený vlastní postup čtení.
- **Metadata knih a jejich editace**:
  - Automatické načtení názvu, autora a obálky z EPUB.
  - **Uživatelská editace metadat**: Možnost upravit název, autora a **přidat nebo vyměnit obrázek přebalu (cover)** (např. pokud jej EPUB neobsahuje).
  - Úpravy jsou **neinvazivní** – původní `.epub` soubor zůstává nedotčený (zachovává se jeho SHA-256 hash), uživatelské přepisy a vlastní obálky se ukládají jako override do složky stavu knihovny (`.rsvpreader/`).
- **Stavy knihy v knihovně**:
  1. **Nový (`new`)** – kniha nebyla dosud otevřena / rozčtena (0 %).
  2. **Rozečtený (`reading`)** – kniha je rozčtená, v knihovně se zobrazuje **progress bar** a procento dočtení.
  3. **Dokončený (`completed`)** – kniha byla dočtena až na konec (automatické označení při dosažení konce, s možností ručně resetovat nebo znovu číst).

### 2.2 Standardní čtečka EPUB
- Plnohodnotné zobrazení obsahu libovolného standardního `.epub` souboru (EPUB 2 / EPUB 3 – kapitoly, formátování, obrázky, obsah/TOC).
- **Dva režimy zobrazení** (přepínatelné v nastavení už od 1. verze):
  - **Plynulé scrollování (Continuous Scroll)** po kapitolách.
  - **Stránkování (Paginated)** s otáčením stránek.
- Automatické ukládání aktuální pozice čtení a návrat přesně na místo, kde uživatel skončil.
- **Spuštění RSVP od zvoleného slova**: Uživatel při přechodu do RSVP režimu vybere (kliknutím/klepnutím) konkrétní slovo v textu, od kterého má RSVP začít.
- **Návrat z RSVP do čtečky**: Po ukončení RSVP režimu se standardní čtečka automaticky přesune přesně na místo, kde RSVP skončil (na správnou pozici ve scrollu i na správnou stránku ve stránkovaném režimu), a **vizuálně zvýrazní poslední zobrazené/označené slovo**.

### 2.3 RSVP režim (v souladu s RSVP standardy)
- **ORP (Optimal Recognition Point)**: Zvýraznění optimálního fixačního písmene (tzv. pivot) akcentovou barvou a jeho přesné optické zarovnání na pevnou svislou osu (fixační vodítka / reticle), aby oko nemuselo provádět sakadické pohyby.
- **Adaptivní časování slov**:
  - Základní tempo dané nastavenou rychlostí (WPM – words per minute).
  - Přirozené prodloužení zobrazení (mikropauzy) u dlouhých slov, čísel, čárek, konců vět (`. ! ?`), odstavců, uvozovek a nadpisů.
  - Jemný náběh rychlosti (ramp-up) na prvních několika slovech po spuštění/odpauzování (volitelně v nastavení).
- **Čitelnost a typografie**:
  - Čisté, nerušivé zobrazení bez vizuálního šumu.
  - Optimalizovaná velikost písma, kontrast a vysoce čitelný font vhodný pro rychlé čtení.
  - Přehledná indikace průběhu (aktuální WPM, pozice v kapitole/knize).
- **Ovládání přehrávání**:
  - Play / Pause (mezerník / klepnutí), krok zpět/vpřed (slovo, věta, odstavec), plynulá změna rychlosti za běhu, rychlé ukončení a návrat do čtečky.

### 2.4 Nastavení aplikace
- **Rychlost RSVP čtení** (WPM – např. 100 až 1000+ WPM).
- **Vzhled / téma**: Světlý a tmavý režim (**výchozí je světlý režim**).
- **Jazyk aplikace (i18n)**: Výchozí **angličtina (`en`)**, přepínatelná na **češtinu (`cs`)** (architektura připravena na snadné přidání dalších jazyků).
- **Režim čtečky**: Přepínání mezi **plynulým scrollováním** a **stránkováním**.
- **Chování při spuštění**: Volba mezi otevřením domovské obrazovky (Knihovna) nebo okamžitým pokračováním v poslední otevřené knize na místě, kde uživatel skončil.
- **Další užitečná nastavení**:
  - Výběr a správa připojeného adresáře s EPUB knihami.
  - Velikost písma a volba fontu (zvlášť pro čtečku a RSVP).
  - Barva zvýraznění ORP písmene a zapnutí/vypnutí vodících linek.
  - Citlivost/násobky pauz u interpunkce a dlouhých slov.
  - Automatické pozastavení RSVP při ztrátě fokusu okna / přepnutí aplikace.

---

## 3. Nefunkční požadavky, UX a bezpečnost

### 3.1 Offline-first & Soukromí
- Aplikace nevyžaduje připojení k internetu, neodesílá žádnou telemetrii a nevyužívá vzdálené servery.
- Veškerá data (knihy, progress, uživatelská metadata, obálky, nastavení) zůstávají výhradně lokálně u uživatele.

### 3.2 Bezpečnost při práci s nedůvěryhodnými `.epub` soubory a obrázky
Soubor `.epub` je ve skutečnosti ZIP archiv obsahující HTML/XHTML, CSS, SVG a potenciálně i skripty či odkazy. I v čistě offline aplikaci je nutné dodržet přísné bezpečnostní standardy:
- **Ochrana proti Zip Slip**: Validace všech cest uvnitř ZIP archivu v Rust backendu (zákaz `../` a absolutních cest mimo sandbox).
- **Ochrana proti Zip Bomb**: Kontrola kompresního poměru a maximální dekomprimované velikosti jednotlivých položek i celého archivu.
- **Sanitizace HTML/XHTML a CSS**: Odstranění `<script>`, inline event handlerů (`onclick`, `onerror`…), `javascript:` URI, `<iframe>`, `<object>`, `<embed>` a nebezpečných CSS konstrukcí (např. `ammonia` / vlastní strict sanitizer v Rustu).
- **Validace uživatelských obrázků přebalů**: Kontrola magic bytes (JPEG/PNG/WebP), limit rozlišení/velikosti, rekomprese/normalizace do bezpečného formátu (WebP/JPEG) bez aktivního obsahu (zákaz surového SVG se skripty).
- **Zákaz externích požadavků (Strict CSP)**: Blokování načítání vzdálených obrázků, fontů a stylů (`default-src 'self'`), povoleny pouze lokální bezpečné zdroje z Tauri custom protokolu, aby kniha nemohla „zavolat domů“ (tracking pixely) ani spustit cizí kód.

### 3.3 UX a programovací standardy
- Responzivní rozhraní přizpůsobené desktopu (myš + klávesové zkratky) i mobilnímu telefonu (dotyková gesta, ovládání jednou rukou).
- Deterministické a stabilní časování RSVP smyčky bez driftu (využití vysoce přesného časovače `performance.now()` s kompenzací prodlevy snímku).
- Atomický zápis stavového souboru (zápis do dočasného souboru + bezpečné nahrazení), aby nedošlo k poškození dat při pádu aplikace nebo při externí synchronizaci složky.
- Čistá modulární architektura s oddělením doménové logiky od UI, striktní TypeScript + Rust typová bezpečnost, automatizované testy pro klíčovou logiku (EPUB parser, sanitizace, ORP výpočet, časování RSVP, synchronizace pozice).

---

## 4. Cílové platformy

- **Windows** (desktop – Tauri v2 / WebView2)
- **Linux** (desktop – Tauri v2 / WebKitGTK)
- **Android** (mobilní telefon – Tauri v2 Android / Android WebView + SAF bridge)

---

## 5. Architektonický návrh

### 5.1 Logické vrstvy aplikace (Tauri v2)

```
+------------------------------------------------------------------------+
|                 Frontend (React + Vite + TypeScript)                     |
|   [ Knihovna & Editace metadat ]  [ EPUB Čtečka (Scroll / Paginated) ] |
|   [ RSVP Přehrávač (ORP) ]        [ Nastavení & i18n (EN / CS) ]       |
+------------------------------------------------------------------------+
                          |  Tauri IPC (Commands & Custom Protocol)
+------------------------------------------------------------------------+
|                    Backend (Rust / Tauri v2 Core)                      |
|  - LibraryService (skenování složky, SHA-256 hash, stavy knih)         |
|  - SafeEpubParser (ZIP validace, OPF/NCX/NAV, HTML/CSS sanitizace)     |
|  - CoverService (extrakce přebalů z EPUB + normalizace vlastních)      |
|  - StateStore (atomické čtení/zápis .rsvpreader/state.json + lokální   |
|                nastavení aplikace)                                     |
|  - PlatformFsAdapter (Desktop FS / Android SAF plugin)                 |
+------------------------------------------------------------------------+
```

### 5.2 Struktura úložiště v připojeném adresáři (ADR-002)
Pro přenositelnost a bezproblémovou synchronizaci progressu i vlastních obálek mezi zařízeními se data knihovny ukládají do jedné skryté podsložky v připojeném adresáři:

```
<Připojený_adresář_knih>/
├── kniha-1.epub                     # Původní soubory (NIKDY se nemodifikují)
├── podslozka/kniha-2.epub
└── .rsvpreader/
    ├── state.json                   # Progress, stavy a metadata overrides dle SHA-256
    └── covers/
        └── <sha256>.webp            # Uživatelem nahrané vlastní přebaly knih
```

Lokální nastavení specifická pro konkrétní zařízení (např. cesta/URI k připojenému adresáři na daném OS, naposledy otevřené okno) se ukládají v nativním konfiguračním adresáři aplikace (`app_config_dir`), zatímco uživatelská čtecí nastavení a stav knih jsou uložené ve `state.json`.

### 5.3 Klíčový mechanismus: Synchronizace Čtečka <-> RSVP
Aby přechod ze zvoleného slova do RSVP a návrat zpět se zvýrazněním posledního slova fungoval naprosto spolehlivě (v obou režimech čtečky – scroll i stránkování):
1. Každá kapitola (spine item v EPUB) se po sanitizaci deterministicky tokenizuje na uspořádanou sekvenci slovních tokenů (`spineIndex`, `wordIndex`, `text`, `punctuationFlags`, `paragraphBreakAfter`).
2. V DOMu čtečky je každé slovo jednoznačně adresovatelné pomocí kotvy `WordAnchor` (`{ spineIndex, wordIndex, textOffset }`).
3. Při spuštění RSVP uživatel vybere slovo -> `RsvpEngine` obdrží přesný `WordAnchor` a začne přehrávat tokeny od daného indexu.
4. Během RSVP se průběžně ukládá aktuální `WordAnchor` a globální procento postupu (s debounce pro šetrný zápis na disk).
5. Při ukončení RSVP se čtečka naviguje na uložený `spineIndex`, vyhledá DOM element odpovídající `wordIndex`:
   - V režimu **Scroll** na něj plynule odscrolluje.
   - V režimu **Paginated** vypočítá a zobrazí přesnou stránku obsahující tento element.
   - Následně aplikuje jasné vizuální zvýraznění na poslední označené slovo.

### 5.4 Konceptuální datový model
- **BookRecord** (v `.rsvpreader/state.json`, klíčovaný podle `sha256`):
  - `sha256`, `lastKnownRelativePath`, `status` (`new` | `reading` | `completed`), `totalWords`, `chapterWordCounts[]`, `lastOpenedAt`, `updatedAt`
  - `progress`: `{ spineIndex, wordIndex, charOffset, percentage }`
  - `metadataOverride`: `{ title?, author?, customCoverFile? }` (volitelné uživatelské přepisy)
- **AppSettings**:
  - `theme`: `'light' | 'dark'` (výchozí `'light'`)
  - `language`: `'en' | 'cs'` (výchozí `'en'`)
  - `readerViewMode`: `'scroll' | 'paginated'`
  - `startupBehavior`: `'home' | 'resume'`
  - `rsvp`: `{ wpm, fontSize, orpColor, showReticle, punctuationPauseFactor, longWordPauseFactor, rampUpEnabled, autoPauseOnBlur }`
  - `reader`: `{ fontSize, fontFamily, lineHeight, margins }`

---

## 6. Architektonická rozhodnutí (ADR)

| ID | Téma | Stav | Rozhodnutí |
|---|---|---|---|
| **ADR-001** | Cílová platforma a technologický stack | **Schváleno** | **Tauri v2** (Rust backend + **React + Vite + TypeScript** frontend) pro Windows, Linux a Android. |
| **ADR-002** | Ukládání progressu a metadat | **Schváleno** | Ukládání do skryté složky `.rsvpreader/` přímo v připojeném adresáři knih (`state.json` + `covers/`), aby byla možná automatická synchronizace mezi zařízeními a původní `.epub` soubory zůstaly nezměněné. |
| **ADR-003** | Práce se soubory na Androidu | **Schváleno** | Připojení adresáře přes **Android SAF (Storage Access Framework)** + možnost jednorázově přidat/otevřít jednotlivý `.epub` soubor. |
| **ADR-004** | Režim zobrazení standardní čtečky | **Schváleno** | Podpora obou režimů – **plynulé scrollování** i **stránkování (paginated)** – přepínatelné v nastavení už od první verze. |
| **ADR-005** | Jazyk uživatelského rozhraní (i18n) | **Schváleno** | Plná i18n architektura připravená na více jazyků. Výchozí jazyk **angličtina (`en`)**, s možností přepnout na **češtinu (`cs`)** v nastavení. |
| **ADR-006** | Identifikace knih | **Schváleno** | Identifikace knih podle obsahového hashe **SHA-256** (odolnost proti přejmenování a přesunu souboru). |
| **ADR-007** | Uživatelská editace metadat a obálek | **Schváleno** | Neinvazivní override metadat (název, autor) a vlastního obrázku přebalu uložený v `.rsvpreader/` bez modifikace zdrojového `.epub`. |
| **ADR-008** | Vývojové a buildovací prostředí | **Schváleno** | Vývoj (React/Vite + Rust testy/checky) i lokální sestavování nativních balíčků pro **Linux** (`.AppImage`, `.rpm`, binárka) a **Android** (`.apk` podepsané stálým lokálním keystorem mimo Git v `~/.config/rsvpreader-signing/`) běží izolovaně přes **Docker Compose** (bez instalace Node/Rust/Android SDK na host PC). Multiplatformní produkční sestavení pro **Windows** (`.exe` NSIS + `.msi`), Linux a Android i publikace do **GitHub Releases** zajišťuje **GitHub Actions** (`.github/workflows/release.yml`, spouštěné tagem `v*` nebo ručně). Google Play Store pro Android je plánován do budoucna po delším testování. |

---

## 7. Vývojové prostředí (Docker Compose)

Veškerý vývoj a testování běží v kontejnerech bez nutnosti instalovat Node.js nebo Rust na hostitelský systém:

```bash
# Spuštění frontend dev serveru (React + Vite na http://localhost:5173)
docker compose up frontend

# Kontrola typů, unit testy a produkční build frontendu
docker compose run --rm frontend npm run typecheck
docker compose run --rm frontend npm test
docker compose run --rm frontend npm run build

# Rust testy a linter (Tauri v2 backend)
docker compose --profile tools run --rm tauri cargo test
docker compose --profile tools run --rm tauri cargo clippy --all-targets

# Nativní Linux binárka + .AppImage + .rpm (výstup v releases/linux/)
docker compose --profile tools run --rm tauri bash -c "cd /app && APPIMAGE_EXTRACT_AND_RUN=1 npx tauri build --bundles appimage,rpm"

# Instalace Linux ikony a .desktop souboru do ~/.local/share (KDE/GNOME Wayland taskbar ikona)
./scripts/install-linux-desktop-entry.sh

# Android instalovatelné .apk (výstup v releases/android/, podepisováno lokálním keystorem ~/.config/rsvpreader-signing/)
docker compose --profile android run --rm android bash -c "cd /app && npx tauri android build --apk --target aarch64"
```

---

## 8. Plán vývoje (Milníky)

1. **Fáze 0 – Specifikace a inicializace repozitáře**: Založení Git repozitáře, Docker Compose prostředí (React + Vite + TypeScript + Rust/Tauri v2), základní struktura Tauri v2 projektu (desktop + Android target), testovací setup a i18n kostra (`en` default, `cs`).
2. **Fáze 1 – Bezpečné EPUB jádro, knihovna a perzistence**: Rust `SafeEpubParser` (ZIP ochrana + sanitizace HTML/CSS), SHA-256 indexace adresáře, atomický `.rsvpreader/state.json`, stavy knih (`Nový` / `Rozečtený` / `Dokončený`), editace metadat a nahrávání vlastních přebalů.
3. **Fáze 2 – Standardní EPUB čtečka**: Zobrazení EPUB s přepínáním **Scroll / Paginated**, TOC navigace, ukládání pozice, deterministická tokenizace slov a mechanismus výběru i zvýraznění konkrétního slova.
4. **Fáze 3 – RSVP režim a obousměrná synchronizace**: RSVP engine (ORP zarovnání, adaptivní pauzy, ramp-up, přesný časovač), ovládání, start z vybraného slova a návrat do čtečky se zvýrazněním posledního slova.
5. **Fáze 4 – Nastavení, UX a témata**: Světlý (default) / tmavý režim, nastavení startu, WPM, typografie, i18n přepínač (`en`/`cs`), klávesové zkratky a mobilní dotyková gesta.
6. **Fáze 5 – Android SAF integrace, testování a build**: Integrace Android SAF + otevření jednotlivého EPUB, end-to-end testy, buildy pro Windows, Linux a Android.

---

## 9. Aktuální stav vývoje a další kroky

- **Stav**: **Fáze 5 kompletní (Linux + Android + Windows CI/CD)** — sestaveny nativní Linux balíčky (`.AppImage`, `.rpm`, binárka v `releases/linux/`) vč. pomocného skriptu pro Wayland/KDE taskbar ikonu (`scripts/install-linux-desktop-entry.sh`), Android `.apk` podepsané stálým lokálním keystorem (`~/.config/rsvpreader-signing/release.keystore`), a připraven GitHub Actions workflow (`.github/workflows/release.yml`) pro automatické Windows (`.exe` NSIS + `.msi`), Linux a Android buildy a publikaci do **GitHub Releases**.
- **Další kroky**:
  1. Po schválení commitnout a pushnout změny (vč. `.github/workflows/release.yml`, `scripts/install-linux-desktop-entry.sh` a `src-tauri/icons/icon.ico`).
  2. (Volitelně) Vytvořit a pushnout první release tag `v0.1.0` pro automatický Windows + Linux + Android build na GitHub Releases (a případně vložit Android keystore do GitHub Secrets).
  3. Po delším reálném testování zvážit publikaci Android verze na Google Play Store (pro odstranění úvodní Play Protect obrazovky).

---

## 10. Historie změn a protokol rozhodnutí

| Datum | Popis změny | Upravené soubory | Důvod / ADR |
|---|---|---|---|
| 2026-12-04 | Zapsána kompletní specifikace projektu, bezpečnostní standardy, architektura pro Tauri v2, podpora editace metadat/přebalů a schválená rozhodnutí ADR-001 až ADR-007. | `README.md` | Inicializace jediného zdroje pravdy dle `AGENTS.md` a zapracování schválených rozhodnutí uživatele. |
| 2026-12-04 | Doplněn frontend stack (React + Vite + TypeScript) do ADR-001, přidáno ADR-008 (Docker Compose pro vývoj a buildy), vytvořen `.gitignore`, napojen GitHub remote `FEJ212/RSVP_Reader` a proveden initial commit + push. | `README.md`, `.gitignore` | Schválení stacku, Docker strategie a inicializace Git repozitáře (ADR-001, ADR-008). |
| 2026-12-04 | Dokončena Fáze 0: Docker Compose prostředí (`frontend` + `tauri`), kostra React + Vite + TypeScript (témata, i18n EN/CZ, doménové typy, Vitest) a Tauri v2 Rust backend (offline CSP, mobile+desktop entry point, `health_check`, `cargo test`), generování ikon aplikace z `assets/icon.svg`. | `compose.yaml`, `docker/Dockerfile.frontend`, `docker/Dockerfile.tauri`, `package.json`, `tsconfig.json`, `tsconfig.node.json`, `vite.config.ts`, `index.html`, `src/*`, `src-tauri/*`, `README.md` | Realizace schválené Fáze 0 (ADR-001, ADR-005, ADR-008). |
| 2026-12-04 | Dokončena Fáze 1: Rust `SafeEpubParser` (Zip Slip/Zip Bomb obrana, OPF metadata, `ammonia` HTML sanitizace, WebP normalizace přebalů), `StateStore` (atomický `.rsvpreader/state.json` a `covers/`), `LibraryService` (SHA-256 indexace odolná proti přejmenování), Tauri dialog plugin & IPC příkazy, a React UI Knihovny se 3 stavy, filtry, vyhledáváním a editorem metadat/přebalů (vč. browser preview režimu). | `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/capabilities/default.json`, `src-tauri/src/{error,epub,state,library,lib}.rs`, `package.json`, `src/domain/{types,libraryFilters,libraryFilters.test}.ts`, `src/i18n/{en,cs}.ts`, `src/services/backend.ts`, `src/components/{LibraryView,MetadataModal}.tsx`, `src/App.tsx`, `src/styles/theme.css`, `README.md` | Realizace schválené Fáze 1 (ADR-002, ADR-003, ADR-006, ADR-007). |
| 2026-12-04 | Dokončena Fáze 2: Rust načítání sanitizovaných kapitol s bezpečným inlinováním obrázků z EPUB, TOC parser (EPUB 3 NAV + EPUB 2 NCX), ukládání progressu a auto-dokončení knihy; frontend deterministický word tokenizer (`chapterTokenizer.ts`), komponenta `ReaderView` s přepínáním Scroll / Paginated, TOC panelem, změnou velikosti písma, výběrem a zvýrazněním slova pro RSVP a funkční volbou `resume` při startu. | `src-tauri/src/{epub,library,lib}.rs`, `src/domain/{types,chapterTokenizer,chapterTokenizer.test}.ts`, `src/components/ReaderView.tsx`, `src/services/backend.ts`, `src/i18n/{en,cs}.ts`, `src/App.tsx`, `src/styles/theme.css`, `README.md` | Realizace schválené Fáze 2 (ADR-004, ADR-005). |
| 2026-12-04 | Dokončena Fáze 3 (a rozšířené RSVP nastavení Fáze 4): implementován `rsvpEngine.ts` (ORP, adaptivní pauzy, ramp-up, navigace po větách a odstavcích + unit testy), `RsvpView.tsx` (opticky centrovaný ORP stage s reticle, bezdriftové přehrávání přes kapitoly, auto-dokončení, auto-pause při ztrátě fokusu, klávesové zkratky, obousměrná synchronizace posledního slova zpět do čtečky) a rozšířené nastavení RSVP v EN/CZ. | `src/domain/{rsvpEngine,rsvpEngine.test}.ts`, `src/components/{RsvpView,ReaderView}.tsx`, `src/i18n/{en,cs}.ts`, `src/App.tsx`, `src/styles/theme.css`, `README.md` | Realizace schválené Fáze 3 (RSVP standardy a synchronizace pozice). |
| 2026-12-04 | Oprava resetu pozice při průběžném ukládání progressu v `RsvpView` i `ReaderView` (stabilní závislost na `bookSha` místo objektu `book`, přesná šířka sloupců ve stránkovaném režimu) + přidána delší testovací demo kniha (~1 500+ slov) pro testování stránkování a delšího RSVP. | `src/components/{RsvpView,ReaderView}.tsx`, `src/services/backend.ts`, `README.md` | Bugfix nahlášený při uživatelském testování v prohlížeči. |
| 2026-12-04 | UX vylepšení a opravy po uživatelském testu: dělení pomlčkových slov (`slovo1-slovo2`, `—`) + ochrana a adaptivní škálování velmi dlouhých slov v RSVP; TOC jako překryvný panel bez rozbíjení stránkování; vizuální odezva tlačítka `Rescan`; opraven konec knihy (`Finish book` -> uložení `Completed` a návrat do knihovny); `Read again` okamžitě přepíná na `Reading`; podpora obrázků v RSVP (automatická pauza + zobrazení obrázku v boxu + návrat do zapauzovaného RSVP) s ukázkovým diagramem v demo knize. | `src-tauri/src/library.rs`, `src/domain/{chapterTokenizer,chapterTokenizer.test,rsvpEngine,rsvpEngine.test}.ts`, `src/components/{ReaderView,RsvpView,LibraryView}.tsx`, `src/services/backend.ts`, `src/i18n/{en,cs}.ts`, `src/App.tsx`, `src/styles/theme.css`, `src/assets/orp-diagram.png`, `README.md` | Zapracování zpětné vazby z uživatelského testování před Fází 4/5. |
| 2026-12-04 | Oprava přechodů mezi kapitolami ve čtečce (`Next/Prev chapter` i výběr kapitoly v `Content / TOC`): odstraněna závislost `spineIndex` z efektu pro externí `highlightedAnchor`, která přepisovala ruční změnu kapitoly zpět. | `src/components/ReaderView.tsx`, `README.md` | Bugfix přepínání kapitol v `ReaderView`. |
| 2026-12-04 | Dokončena Fáze 4: redakční/knižní vizuální redesign (teplý papírový světlý default + tmavý režim, nenápadné tečkové stavy, mobilní spodní lišta pro Android), zakázán pasivní výběr slov při běžném čtení (slova lze vybrat až po stisku RSVP v navigaci/liště), dotyková swipe gesta ve stránkovaném režimu a rozšířená nastavení typografie čtečky (font Sans/Serif/Mono, velikost, řádkování). | `src/styles/theme.css`, `src/components/ReaderView.tsx`, `src/App.tsx`, `src/domain/types.ts`, `src/i18n/{en,cs}.ts`, `README.md` | Realizace schválené Fáze 4 a zapracování požadavků na mobilní UX a design. |
| 2026-12-04 | Doladění Fáze 4 dle zpětné vazby: přechod ze sépie na čistou bílou/neutrální paletu s ostrými hranami (`2px`), symetrické centrování RSVP Play tlačítka (vč. mobilu) a dvoukrokové potvrzení vybraného startovního slova pro RSVP proti překliknutí. | `src/styles/theme.css`, `src/components/{RsvpView,ReaderView}.tsx`, `src/i18n/{en,cs}.ts`, `README.md` | Úprava vzhledu a mobilní ergonomie dle požadavků uživatele. |
| 2026-12-04 | Oddělené chování pro desktop vs. mobil ve čtečce: na desktopu lze kliknout přímo na slovo pro okamžitý start RSVP + scrollování šipkami `↑`/`↓` (`PageUp`/`PageDown`); na mobilu/dotyku zůstává zamčený výběr slov s dvoukrokovým potvrzením po stisku RSVP. | `src/components/ReaderView.tsx`, `src/styles/theme.css`, `src/i18n/{en,cs}.ts`, `README.md` | Doladění desktop a mobilní ergonomie v rámci Fáze 4. |
| 2026-12-04 | Dokončena Fáze 5 (Linux + Android): přidán úvodní dialog výběru výchozí EPUB složky (`FolderSetupModal.tsx`), sestavena nativní Linux binárka a `.AppImage`, přidána plná podpora Android SAF (`tauri-plugin-android-fs`, `android_library.rs`), vytvořen `docker/Dockerfile.android` a sestaveno instalovatelné Android `.apk`. | `src/components/FolderSetupModal.tsx`, `src/App.tsx`, `src/services/backend.ts`, `src/i18n/{en,cs}.ts`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/src/{epub,lib,android_library}.rs`, `src-tauri/gen/android/*`, `docker/{Dockerfile.tauri,Dockerfile.android}`, `compose.yaml`, `package.json`, `.gitignore`, `README.md` | Realizace schválené Fáze 5 (ADR-003, ADR-008). |
| 2026-12-04 | Opravy a vylepšení po reálném testování Linux binárky a Android APK: interní EPUB hyperlinky (`data-epub-spine`/`data-epub-hash`) bez reloadu do knihovny; bezpečné smazání knihy s potvrzením v `MetadataModal` (Linux + Android SAF); oprava dvojitého kliku / přeskočení slova po zavření obrázku v RSVP; Android system-bar safe-area insets v `MainActivity.kt` (hlavička se nepřekrývá s hodinami); horizontální swipe mezi kapitolami ve Scroll módu; čistá mobilní spodní lišta čtečky bez desktop nápovědy; vycentrování přebalů v poměru 2:3 (`object-fit: contain`); odstranění zaseklého modrého focus rámečku nad modalem; nová aplikace ikona „R s červenou tečkou“ pro Linux i Android adaptive launcher. | `assets/icon.svg`, `src-tauri/icons/*`, `src-tauri/src/{epub,state,library,android_library,lib}.rs`, `src-tauri/gen/android/app/src/main/{java/com/fej212/rsvpreader/MainActivity.kt,res/**}`, `src/components/{ReaderView,RsvpView,MetadataModal,LibraryView}.tsx`, `src/services/backend.ts`, `src/i18n/{en,cs}.ts`, `src/App.tsx`, `src/styles/theme.css`, `README.md` | Zapracování všech 10 bodů zpětné vazby z testování na Linuxu a Androidu. |
| 2026-12-05 | Poslední UX doladění a příprava Windows/GitHub Releases: návrat na předchozí kapitolu v Paginated režimu skočí na její **poslední** stránku; horizontální swipe ve Scroll režimu přepíná kapitolu pouze na začátku/konci kapitoly (tolerance `64px`); přidán skript `scripts/install-linux-desktop-entry.sh` a RPM build (`docker/Dockerfile.tauri`) pro opravu ikony na KDE/Wayland liště; vygenerována Windows ikona `src-tauri/icons/icon.ico`; založen stálý lokální Android keystore mimo Git (`~/.config/rsvpreader-signing/release.keystore`); přidán GitHub Actions workflow `.github/workflows/release.yml` pro Windows (NSIS `.exe` + `.msi`), Linux (`.AppImage`, `.deb`, `.rpm`) a Android (`.apk`) s publikací do GitHub Releases. | `src/components/ReaderView.tsx`, `scripts/install-linux-desktop-entry.sh`, `docker/Dockerfile.tauri`, `src-tauri/icons/icon.ico`, `src-tauri/tauri.conf.json`, `.github/workflows/release.yml`, `README.md` | Zapracování finální zpětné vazby, stálé podepisování APK a schválení Windows CI/CD přes GitHub Actions (ADR-008). |
| 2026-12-05 | Oprava navigace hypertextových odkazů a `Contents` (TOC): `pendingHashTargetRef` svázán s cílovým `spineIndex` a vždy mazán v `goToChapter()` spolu s `pendingScrollTargetRef`; doplněna ochrana `!loading && chapter.spineIndex === spineIndex` proti předčasnému skoku; podpora `#hash` kotev i v panelu `Contents` a EPUB 2 `<a name="...">` kotev v sanitizéru `ammonia`. Doplněna podpora Linux Wayland/KDE ikony pro titulek okna (vlevo nahoře), Alt+Tab i taskbar (`window.set_icon` v `lib.rs`, 3 `.desktop` aliasy + `kbuildsycoca6` v `install-linux-desktop-entry.sh`). | `src/components/ReaderView.tsx`, `src-tauri/src/{epub,lib}.rs`, `src-tauri/tauri.conf.json`, `scripts/install-linux-desktop-entry.sh`, `README.md` | Oprava prosakování předchozího hypertextového cíle a sjednocení Wayland/KDE ikony napříč celým desktopem. |
| 2026-12-05 | Oprava GitHub Actions checkoutu pro SHA-256 repozitář: nahrazen `actions/checkout@v4` (který nepodporuje 64znakové SHA-256 commity) nativním `git init --object-format=sha256` + `git fetch origin "+${GITHUB_REF}"` a `GIT_DEFAULT_HASH: sha256`. | `.github/workflows/release.yml`, `README.md` | Oprava chyby `couldn't find remote ref` při prvním běhu release tagu `v0.1.0` na SHA-256 GitHub repozitáři. |
| 2026-12-05 | Oprava Windows a Android CI jobů v GitHub Actions: na Windows nahrazen `npm ci` (linuxový `package-lock.json` bez Windows nativních modulů) čistým `npm install`; na Androidu odstraněn `android-actions/setup-android@v3` a použit předinstalovaný `sdkmanager` z runneru `ubuntu-latest`; povýšeno `setup-node@v5` a `setup-java@v5`. | `.github/workflows/release.yml`, `README.md` | Oprava pádu Windows (`vitest`/Rollup optional deps) a Android (`setup-android@v3`) jobu v běhu `v0.1.0`. |
