<p align="center">
  <img src="assets/icon.svg" width="72" height="72" alt="RSVPreader icon">
</p>

<h1 align="center">RSVPreader</h1>

<p align="center">
  <strong>Offline čtečka e-knih a dokumentů s integrovaným režimem rychločtení (RSVP)</strong><br>
  EPUB · FB2 · Markdown · TXT · DOCX · ODT · HTML · Windows, Linux a Android · 100 % offline · GNU GPLv3
</p>

<p align="center">
  <a href="https://fej212.github.io/RSVP_Reader/">
    <img src="https://img.shields.io/badge/St%C3%A1hnout%20RSVPreader-Windows%20%C2%B7%20Linux%20%C2%B7%20Android-c83e2b?style=for-the-badge" alt="Stáhnout RSVPreader">
  </a>
  <a href="https://github.com/FEJ212/RSVP_Reader/releases/latest">
    <img src="https://img.shields.io/badge/GitHub%20Releases-v0.3.0-444444?style=for-the-badge" alt="GitHub Releases">
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/Licence-GPLv3-2b6cb0?style=for-the-badge" alt="Licence GNU GPLv3">
  </a>
</p>

---

## Stáhnout a nainstalovat

> **Interaktivní stránka ke stažení (přepínač Windows / Linux / Android):** ➡️ **[fej212.github.io/RSVP_Reader](https://fej212.github.io/RSVP_Reader/)** · nebo přímo **[GitHub Releases](https://github.com/FEJ212/RSVP_Reader/releases/latest)**

### Linux přes terminál (s automatickými aktualizacemi)

Stačí jednou přidat repozitář a nainstalovat — další verze se pak aktualizují automaticky běžným systémovým updatem (`dnf upgrade`, `apt upgrade`, `pacman -Syu`, `zypper up`):

#### Fedora / RHEL / Rocky / Alma / Nobara (`dnf`)
```bash
sudo curl -fsSL https://fej212.github.io/RSVP_Reader/rpm/rsvpreader.repo -o /etc/yum.repos.d/rsvpreader.repo
sudo dnf install -y rsvpreader
```

#### Ubuntu / Debian / Linux Mint / Pop!_OS (`apt`)
```bash
(KEY=$(curl -fsSL https://fej212.github.io/RSVP_Reader/gpg.key 2>/dev/null) && printf '%s\n' "$KEY" | sudo gpg --yes --dearmor -o /usr/share/keyrings/rsvpreader.gpg || true) && sudo curl -fsSL https://fej212.github.io/RSVP_Reader/apt/rsvpreader.list -o /etc/apt/sources.list.d/rsvpreader.list
sudo apt update && sudo apt install -y rsvpreader
```

#### Arch Linux / Manjaro / EndeavourOS / CachyOS (`pacman`)
```bash
printf '\n[rsvpreader]\nSigLevel = Optional TrustAll\nServer = https://fej212.github.io/RSVP_Reader/arch/$arch\n' | sudo tee -a /etc/pacman.conf >/dev/null
sudo pacman -Sy rsvpreader
```

#### openSUSE (`zypper`)
```bash
sudo zypper ar -f https://fej212.github.io/RSVP_Reader/rpm rsvpreader
sudo zypper in -y rsvpreader
```

### Přímé instalátory (Windows, Android, univerzální Linux)

| Platforma | Soubor v Releases | Jak nainstalovat / spustit |
|---|---|---|
| **Windows** | `RSVPreader_*_x64_en-US.msi` *(doporučeno)* nebo `*_x64-setup.exe` | Stáhni `.msi` instalátor a spusť ho. *(Pokud Windows SmartScreen zobrazí varování u nové nepodepsané aplikace, klikni na **Další informace → Přesto spustit**.)* |
| **Linux (univerzální)** | `rsvpreader_*_amd64.AppImage` | Povol spuštění (`chmod +x rsvpreader_*.AppImage`) a spusť dvojklikem. |
| **Linux (ruční `.rpm` / `.deb`)** | `rsvpreader-*.x86_64.rpm` / `rsvpreader_*_amd64.deb` | `sudo dnf install ./rsvpreader-*.x86_64.rpm` nebo `sudo apt install ./rsvpreader_*.deb` |
| **Android** | `RSVPreader_*_arm64.apk` | Stáhni `.apk` do telefonu a otevři ho pro instalaci. *(Při první instalaci mimo Google Play povol instalaci z neznámých zdrojů / potvrď kontrolu Play Protect.)* |

*Tip pro Linux `.AppImage` na KDE/GNOME Wayland:* pokud chceš mít ikonu aplikace i v menu, na liště a v Alt+Tab bez instalace `.rpm`/`.deb`, můžeš z repozitáře spustit `./scripts/install-linux-desktop-entry.sh`.

---

## Co RSVPreader umí

- **Široká podpora formátů na jednom místě** – čte **`.epub`**, **`.fb2` / `.fb2.zip`** (FictionBook 2 vč. přebalů a ilustrací), **`.md`** (Markdown), **`.txt`** (vč. českých kódování), **`.docx`** (Word), **`.odt`** (LibreOffice) i **`.html` / `.htm`** (bezpečně sanitizované offline). Stačí vybrat složku s knihami nebo přidat jednotlivý soubor.
- **Klasická čtečka i rychločtení RSVP v jedné aplikaci**:
  - Čti klasicky v režimu **plynulého scrollování** nebo **stránkování (Paginated)**.
  - Kdykoliv skoč od konkrétního slova do **RSVP režimu** (slova se zobrazují na jednom pevném místě se zvýrazněným fixačním písmenem – ORP, takže oči nemusí skákat po řádku).
  - Po návratu z RSVP tě čtečka vrátí **přesně na poslední přečtené slovo** a zvýrazní ho.
- **Přirozené tempo čtení** – nastavitelná rychlost (WPM), jemný rozjezd po spuštění (ramp-up), delší pauzy u čárek, konců vět, odstavců a dlouhých slov, i automatická pauza při obrázku v textu.
- **Přehledná knihovna podle stavu čtení** – knihy jsou automaticky rozděleny do vizuálně oddělených sekcí *Rozečtené* (s ukazatelem procent), *Nové* a *Dokončené*. Knihu otevřeš rovnou kliknutím na její přebal; název, autora i vlastní obálku lze upravit bez zásahu do původního souboru.
- **Snadná synchronizace bez cloudu** – postup čtení a vlastní obálky se ukládají do skryté podsložky `.rsvpreader/` přímo vedle knih. Stačí synchronizovat složku s knihami (např. přes Syncthing, Nextcloud, Google Drive nebo OneDrive) a plynule navážeš na jiném zařízení.
- **Čistý vzhled, soukromí a připravenost na světové jazyky** – automatický světlý/tmavý režim podle operačního systému (s možností ručního přepnutí), nastavení písma a řádkování, angličtina i čeština (s architekturou připravenou pro všechny latinkové jazyky, korejštinu i další RSVP-friendly písma) a 100 % offline provoz bez reklam a sledování.

---

## Rychlé ovládání

### Na počítači (Windows / Linux)
| Akce | Ovládání |
|---|---|
| Spustit RSVP od konkrétního slova | Klikni přímo na slovo v textu čtečky |
| Posun v režimu Scroll | Kolečko myši nebo šipky `↑` / `↓` (`PageUp` / `PageDown`) |
| Otáčení stránek v režimu Paginated | Šipky `←` / `→` (`PageUp` / `PageDown`) |
| Spustit / pozastavit RSVP | `Mezerník` |
| Zpět / vpřed v RSVP | `←` / `→` (slovo nebo věta), `↑` / `↓` (rychlost WPM) |
| Návrat z RSVP zpět na přesné slovo ve čtečce | `Esc` nebo tlačítko návratu |

### Na mobilu (Android)
- **Čtení bez nechtěných překliků**: výběr slova pro RSVP se zapíná až po stisku tlačítka **RSVP** (dvoukrokové potvrzení).
- **Gesta**: v režimu *Paginated* přejížděj prstem doleva/doprava pro otáčení stránek; v režimu *Scroll* přejížděj doleva/doprava na začátku nebo konci kapitoly pro přechod na sousední kapitolu.

---

## Pro vývojáře a technická dokumentace

> Níže je uchována kompletní technická specifikace, bezpečnostní standardy, architektonická rozhodnutí (ADR), návod pro lokální build přes Docker Compose a historie změn (jediný zdroj pravdy dle `AGENTS.md`).

<details>
<summary><strong>1. Funkční a bezpečnostní specifikace projektu</strong></summary>

### Cíl projektu a vize
Cílem projektu **RSVPreader** je moderní, rychlá, bezpečná a čistě offline multiplatformní čtečka `.epub` knih postavená na **Tauri v2 (Rust + React + Vite + TypeScript)**, která přirozeně propojuje klasické čtení textu s metodou **RSVP (Rapid Serial Visual Presentation)** a přesnou synchronizací na úroveň jednotlivého slova.

### Knihovna a správa EPUB souborů
- **Načítání z připojeného adresáře**: přímý přístup k FS na desktopu, Storage Access Framework (SAF) na Androidu + možnost přidat jednotlivý `.epub`.
- **Stabilní identifikace knih (SHA-256)**: přejmenování nebo přesun `.epub` v adresáři nezpůsobí ztrátu progressu ani upravených metadat.
- **Neinvazivní editace metadat a obálek**: přepisy názvu, autora a vlastní obálky se ukládají do `.rsvpreader/` bez modifikace zdrojového `.epub`.
- **Stavy knihy**: `new` (0 %), `reading` (progress bar + procenta), `completed` (100 % s možností znovu číst).

### Standardní čtečka a RSVP režim
- Podpora EPUB 2 / EPUB 3 (kapitoly, obrázky, obsah/TOC, interní hypertextové odkazy vč. `#hash` a `<a name="...">`).
- Dva režimy zobrazení: **Continuous Scroll** a **Paginated**.
- **ORP (Optimal Recognition Point)** s optickým zarovnáním na pevnou osu, adaptivním časováním (interpunkce, dlouhá slova, odstavce, ramp-up), podporou obrázků v RSVP (pauza + náhled) a bezdriftovým časovačem (`performance.now()` / `requestAnimationFrame`).
- Obousměrná synchronizace `WordAnchor` mezi čtečkou a RSVP.

### Bezpečnost a soukromí (Offline-first)
- **Ochrana proti Zip Slip**: validace všech cest uvnitř ZIP archivu v Rust backendu (zákaz `../` a absolutních cest).
- **Ochrana proti Zip Bomb**: kontrola kompresního poměru a maximální dekomprimované velikosti položek i celého archivu.
- **Sanitizace HTML/XHTML (`ammonia`)**: odstranění `<script>`, inline event handlerů, `javascript:` URI, `<iframe>`, `<object>`, `<embed>` a externích schémat.
- **Validace obrázků přebalů**: kontrola magic bytes, limit rozlišení a normalizace do bezpečného WebP bez aktivního obsahu (zákaz surového SVG).
- **Strict CSP**: `default-src 'self'`, žádné externí síťové požadavky ani telemetrie.
- **Atomický zápis stavu**: zápis do dočasného souboru + bezpečná náhrada `.rsvpreader/state.json`.

</details>

<details>
<summary><strong>2. Architektura, datový model a struktura úložiště</strong></summary>

### Logické vrstvy aplikace (Tauri v2)

```text
+------------------------------------------------------------------------+
|                 Frontend (React + Vite + TypeScript)                   |
|   [ Knihovna & Editace metadat ]  [ EPUB Čtečka (Scroll / Paginated) ] |
|   [ RSVP Přehrávač (ORP) ]        [ Nastavení & i18n (EN / CS) ]       |
+------------------------------------------------------------------------+
                          |  Tauri IPC (Commands & Custom Protocol)
+------------------------------------------------------------------------+
|                    Backend (Rust / Tauri v2 Core)                      |
|  - LibraryService (skenování složky, SHA-256 hash, stavy knih)         |
|  - SafeEpubParser (ZIP validace, OPF/NCX/NAV, HTML/CSS sanitizace)     |
|  - CoverService (extrakce přebalů z EPUB + normalizace vlastních)      |
|  - StateStore (atomické čtení/zápis .rsvpreader/state.json + config)   |
|  - PlatformFsAdapter (Desktop FS / Android SAF plugin)                 |
+------------------------------------------------------------------------+
```

### Struktura úložiště v připojeném adresáři (ADR-002)

```text
<Připojený_adresář_knih>/
├── kniha-1.epub                     # Původní soubory (NIKDY se nemodifikují)
├── podslozka/kniha-2.epub
└── .rsvpreader/
    ├── state.json                   # Progress, stavy a metadata overrides dle SHA-256
    └── covers/
        └── <sha256>.webp            # Uživatelem nahrané vlastní přebaly knih
```

Lokální nastavení specifická pro zařízení (cesta/URI k připojenému adresáři) se ukládají v nativním `app_config_dir`.

### Konceptuální datový model
- **BookRecord** (`.rsvpreader/state.json`, klíč `sha256`):
  - `sha256`, `lastKnownRelativePath`, `status` (`new` | `reading` | `completed`), `totalWords`, `chapterWordCounts[]`, `lastOpenedAt`, `updatedAt`
  - `progress`: `{ spineIndex, wordIndex, charOffset, percentage }`
  - `metadataOverride`: `{ title?, author?, customCoverFile? }`
- **AppSettings**:
  - `theme`: `'system' | 'light' | 'dark'` (výchozí `'system'` — sleduje OS `prefers-color-scheme`)
  - `language`: `'en' | 'cs'` (výchozí `'en'`)
  - `readerViewMode`: `'scroll' | 'paginated'`
  - `startupBehavior`: `'home' | 'resume'`
  - `rsvp`: `{ wpm, fontSize, orpColor, showReticle, punctuationPauseFactor, longWordPauseFactor, rampUpEnabled, autoPauseOnBlur }`
  - `reader`: `{ fontSize, fontFamily, lineHeight, margins }`

</details>

<details>
<summary><strong>3. Architektonická rozhodnutí (ADR-001 až ADR-012)</strong></summary>

| ID | Téma | Stav | Rozhodnutí |
|---|---|---|---|
| **ADR-001** | Cílová platforma a technologický stack | **Schváleno** | **Tauri v2** (Rust backend + **React + Vite + TypeScript** frontend) pro Windows, Linux a Android. |
| **ADR-002** | Ukládání progressu a metadat | **Schváleno** | Ukládání do skryté složky `.rsvpreader/` přímo v připojeném adresáři knih (`state.json` + `covers/`), aby byla možná automatická synchronizace mezi zařízeními a původní `.epub` soubory zůstaly nezměněné. |
| **ADR-003** | Práce se soubory na Androidu | **Schváleno** | Připojení adresáře přes **Android SAF (Storage Access Framework)** (`tauri-plugin-android-fs`) + možnost jednorázově přidat/otevřít jednotlivý `.epub` soubor. |
| **ADR-004** | Režim zobrazení standardní čtečky | **Schváleno** | Podpora obou režimů – **plynulé scrollování** i **stránkování (paginated)** – přepínatelné v nastavení už od první verze. |
| **ADR-005** | Jazyk uživatelského rozhraní (i18n) | **Schváleno** | Plná i18n architektura připravená na více jazyků. Výchozí jazyk **angličtina (`en`)**, s možností přepnout na **češtinu (`cs`)** v nastavení. |
| **ADR-006** | Identifikace knih | **Schváleno** | Identifikace knih podle obsahového hashe **SHA-256** (odolnost proti přejmenování a přesunu souboru). |
| **ADR-007** | Uživatelská editace metadat a obálek | **Schváleno** | Neinvazivní override metadat (název, autor) a vlastního obrázku přebalu uložený v `.rsvpreader/` bez modifikace zdrojového `.epub`. |
| **ADR-008** | Vývojové a buildovací prostředí | **Schváleno** | Vývoj (React/Vite + Rust testy/checky) i lokální sestavování nativních balíčků pro **Linux** (`.AppImage`, `.rpm`, binárka) a **Android** (`.apk` podepsané stálým lokálním keystorem mimo Git v `~/.config/rsvpreader-signing/`) běží izolovaně přes **Docker Compose** (bez instalace Node/Rust/Android SDK na host PC). Multiplatformní produkční sestavení pro **Windows** (`.exe` NSIS + `.msi`), Linux a Android i publikace do **GitHub Releases** zajišťuje **GitHub Actions** (`.github/workflows/release.yml`, spouštěné tagem `v*` nebo ručně). |
| **ADR-009** | Licence a verzování projektu | **Schváleno** | Projekt je licencován pod **GNU GPLv3 (`GPL-3.0-only`)** (`LICENSE`). Verzování se řídí formátem `X.Y.Z` (`Z` +1 po každé úpravě, `Y` návrh + schválení uživatele, `X` pouze z iniciativy uživatele). |
| **ADR-010** | Distribuce Linux repozitářů a Android Play Store standard | **Schváleno** | **Linux**: vlastní balíčkovací repozitáře pro **DNF (Fedora/RHEL)**, **APT (Ubuntu/Debian/Mint)**, **Pacman (Arch/Manjaro)** a **Zypper (openSUSE)** publikované automaticky z CI na **GitHub Pages** (`https://fej212.github.io/RSVP_Reader/`) s volitelným GPG podpisem (`LINUX_REPO_GPG_PRIVATE_KEY`) a čistým názvem balíčku `rsvpreader` (`src-tauri/tauri.linux.conf.json`). **Android**: industry-standard **Upload Keystore** (uložený bezpečně lokálně + v GitHub Secrets) pro podepisování `.apk` (GitHub Releases) i **`.aab` (Android App Bundle)** pro budoucí **Google Play App Signing** na Google Play Store. |
| **ADR-011** | Podpora dalších read-only formátů dokumentů (`0.2.0`) | **Schváleno** | Rozšíření backendu o jednotný modul `src-tauri/src/documents.rs` podporující **`.txt`, `.md`, `.fb2`, `.fb2.zip`, `.docx`, `.odt`, `.html`, `.htm`** vedle `.epub` (přidány čistě Rust knihovny `pulldown-cmark` a `encoding_rs`). Všechny formáty jsou převáděny na sanitizované HTML kapitoly (`LoadedChapter`) se stejnými bezpečnostními limity (Zip Slip / Zip Bomb, `ammonia`, WebP normalizace obrázků) a sdílejí beze zbytku čtečku, TOC, RSVP, SHA-256 knihovnu i Android SAF. |
| **ADR-012** | QoL `0.3.0`: OS motiv, oddíly knihovny, download hub a vícejazyčný RSVP základ | **Schváleno** | Výchozí motiv přepnut na `'system'` (živá detekce OS `prefers-color-scheme` + ruční přepínač *Systém / Světlý / Tmavý*); knihovna rozdělena do vizuálně oddělených sekcí *Rozečtené → Nové → Dokončené* s otevíráním knihy kliknutím na přebal; GitHub Pages přestavěna na interaktivní download hub s překlikávačem **Windows / Linux / Android**; i18n vrstva převedena na centrální registr `src/i18n/locales.ts` s deep fallbackem na EN a `<select>` výběrem v nastavení + RSVP engine povýšen na Unicode grapheme clustery (`Intl.Segmenter`) a podporu korejštiny (Hangul) a mezinárodní interpunkce. |

</details>

<details>
<summary><strong>4. Vývojové prostředí a lokální build (Docker Compose)</strong></summary>

Veškerý vývoj a testování běží v kontejnerech bez nutnosti instalovat Node.js, Rust nebo Android SDK na hostitelský systém:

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

# Instalace Linux ikony a .desktop souborů do ~/.local/share (KDE/GNOME Wayland)
./scripts/install-linux-desktop-entry.sh

# Android instalovatelné .apk (výstup v releases/android/, podepisováno lokálním keystorem)
docker compose --profile android run --rm android bash -c "cd /app && npx tauri android build --apk --target aarch64"
```

### Plán vývoje (Milníky – dokončeno)
1. **Fáze 0** – Specifikace a inicializace repozitáře (Docker Compose, Tauri v2 + React/Vite/TS, i18n, Vitest + Cargo test).
2. **Fáze 1** – Bezpečné EPUB jádro (`SafeEpubParser`), SHA-256 knihovna, atomický `.rsvpreader/state.json`, editor metadat a obálek.
3. **Fáze 2** – Standardní EPUB čtečka (Scroll + Paginated, TOC, interní odkazy, deterministická tokenizace slov).
4. **Fáze 3** – RSVP režim (ORP, adaptivní pauzy, ramp-up, obrázky v RSVP) a obousměrná synchronizace pozice.
5. **Fáze 4** – Nastavení, UX, témata, desktop zkratky a mobilní gesta.
6. **Fáze 5** – Android SAF integrace, lokální buildy (Linux `.AppImage`/`.rpm`, Android `.apk`) a GitHub Actions CI/CD pro Windows, Linux a Android Releases.

### Aktuální stav a další kroky
- **Aktuální verze**: **`0.3.0`** (licence **GNU GPLv3**).
- **Stav**: Vydán QoL update `0.3.0` — klikací přebaly knih, vizuálně oddělené sekce knihovny (*Rozečtené → Nové → Dokončené*), automatický světlý/tmavý motiv podle OS (`system`), interaktivní download hub s překlikávačem Windows/Linux/Android na GitHub Pages a škálovatelná příprava i18n + RSVP enginu pro všechny latinkové jazyky, korejštinu (Hangul), cyrilici a řečtinu.
- **Jak přidat nový jazyk rozhraní**:
  1. Vytvoř `src/i18n/<code>.ts` s překladem (`TranslationDictionary` nebo `PartialTranslationDictionary` — chybějící klíče bezpečně spadnou na angličtinu).
  2. Zaregistruj slovník v `dictionaries` v `src/i18n/index.tsx` a přepni `status: "active"` v `src/i18n/locales.ts`.
  3. Ověř paritu klíčů pomocí `npm test` (`src/i18n/i18n.test.ts`).
- **Další kroky**:
  1. Postupně přidávat překlady plánovaných jazyků (SK, DE, PL, ES, FR, KO…) do `src/i18n/`.
  2. Do budoucna nahrát podepsané `.aab` na Google Play Console (Play App Signing).

</details>

<details>
<summary><strong>5. Historie změn a protokol rozhodnutí</strong></summary>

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
| 2026-12-05 | Přepsána horní část `README.md` do přehledné uživatelské podoby s výrazným rychlým odkazem na GitHub Releases (`releases/latest`), tabulkou instalátorů pro Windows/Linux/Android, přehledem funkcí a ovládáním; kompletní technická dokumentace, ADR a historie změn zůstaly zachovány ve sbalitelných vývojářských sekcích. | `README.md` | Zpřehlednění úvodní stránky repozitáře pro běžné uživatele při zachování Jediného zdroje pravdy (`AGENTS.md`). |
| 2026-12-05 | Verze **`0.1.1`**: přidáno pravidlo verzování `X.Y.Z` do `AGENTS.md`, projekt definován pod licencí **GNU GPLv3 (`GPL-3.0-only`)** (`LICENSE` + manifesty), opraven název Linux balíčku z `rsv-preader` na čisté `rsvpreader` (`tauri.linux.conf.json` + vlastní `.desktop.hbs` šablona s plynulou migrací přes `obsoletes`/`replaces`), přidán skript `scripts/build-linux-repos.sh` a CI job `publish-linux-repos` publikující vlastní **DNF, APT, Pacman a Zypper** repozitáře na GitHub Pages, rozšířen Android CI build o podepsaný **`.aab` (Android App Bundle)** pro budoucí Google Play Store a doplněny kopírovatelné instalační příkazy do `README.md` i GitHub Release poznámek. | `AGENTS.md`, `LICENSE`, `package.json`, `package-lock.json`, `src/services/backend.ts`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/src/lib.rs`, `src-tauri/tauri.conf.json`, `src-tauri/tauri.linux.conf.json`, `src-tauri/linux/rsvpreader.desktop.hbs`, `scripts/build-linux-repos.sh`, `.github/workflows/release.yml`, `README.md` | Zavedení verzování, GPLv3 licence, vlastních Linux repozitářů a přípravy na Google Play Store (ADR-009, ADR-010). |
| 2026-12-05 | Hotfix `rpmsign` makra `%__gpg_sign_cmd` v `scripts/build-linux-repos.sh`: odstraněno zdvojené `gpg` za `%{__gpg}` a srovnáno pořadí GPG přepínačů (ponecháno u verze `0.1.1` dle pokynu uživatele). | `scripts/build-linux-repos.sh`, `README.md` | Oprava pádu podepisování `.rpm` v jobu `publish-linux-repos`. |
| 2026-12-05 | Verze **`0.2.0`**: přidána podpora 8 nových read-only formátů (**`.txt`, `.md`, `.fb2`, `.fb2.zip`, `.docx`, `.odt`, `.html`, `.htm`**) v novém modulu `src-tauri/src/documents.rs` (přidány `pulldown-cmark` a `encoding_rs`), napojeno na Desktop FS (`library.rs`) i Android SAF (`android_library.rs`), doplněn formátový štítek na kartách knihovny (`LibraryView.tsx`, `theme.css`), rozšířeny file pickery, EN/CZ překlady i Linux `.desktop` MIME typy a přidány unit testy pro každý formát vč. XSS a Zip Slip ochrany. | `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, `src-tauri/linux/rsvpreader.desktop.hbs`, `src-tauri/src/{documents,epub,lib,library,android_library}.rs`, `src/services/backend.ts`, `src/components/LibraryView.tsx`, `src/styles/theme.css`, `src/i18n/{en,cs}.ts`, `scripts/install-linux-desktop-entry.sh`, `README.md` | Schválená funkční expanze na více dokumentových formátů a povýšení minor verze na `0.2.0` (ADR-011). |
| 2026-12-05 | Verze **`0.2.1`**: oprava GPG podepisování `.rpm` balíčků v `scripts/build-linux-repos.sh` použitím oficiálních RPM 4.18+ maker `%__gpg /usr/bin/gpg`, `%_gpg_digest_algo sha256` a `%_gpg_sign_cmd_extra_args` namísto přepisování `%__gpg_sign_cmd` (ověřeno v kontejneru `ubuntu:24.04`). | `scripts/build-linux-repos.sh`, `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, `src/services/backend.ts`, `README.md` | Oprava pádu `rpmsign` na `ubuntu-latest` (RPM 4.18) a vydání `v0.2.1`. |
| 2026-12-05 | Verze **`0.2.2`**: přepnutí heredocu pro generování GitHub Pages `index.html` v `scripts/build-linux-repos.sh` na `<<'EOF'` + `sed` náhradu proměnných proti nechtěné bash expanzi `$(curl ...)` a `"$KEY"`. | `scripts/build-linux-repos.sh`, `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, `src/services/backend.ts`, `README.md` | Oprava generování `index.html` po úspěšném GPG podpisu DNF/APT/Pacman repozitářů a vydání `v0.2.2`. |
| 2026-12-07 | Verze **`0.3.0`** (QoL update): kliknutí na přebal knihy ji rovnou otevře (`LibraryView.tsx`, `theme.css`); knihovna rozdělena do vizuálně oddělených sekcí *Rozečtené → Nové → Dokončené* s vodorovnou čarou (`libraryFilters.ts`, `LibraryView.tsx`); výchozí vzhled změněn na `'system'` se živou detekcí OS motivu `prefers-color-scheme` (`types.ts`, `state.rs`, `App.tsx`); GitHub Pages `index.html` přestavěna na interaktivní download hub s překlikávačem **Windows / Linux / Android** + sbalitelné platformy v GitHub Release poznámkách (`build-linux-repos.sh`, `release.yml`); připravena škálovatelná i18n architektura (`src/i18n/locales.ts`, `<select>` výběr jazyka, deep fallback na EN) a RSVP engine povýšen na Unicode grapheme clustery (`Intl.Segmenter`), korejštinu (Hangul) a mezinárodní interpunkci (`rsvpEngine.ts`). | `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, `src-tauri/src/state.rs`, `src/services/backend.ts`, `src/domain/{types,types.test,libraryFilters,libraryFilters.test,rsvpEngine,rsvpEngine.test}.ts`, `src/i18n/{locales,index,en,cs,i18n.test}.ts(x)`, `src/components/LibraryView.tsx`, `src/App.tsx`, `src/styles/theme.css`, `scripts/build-linux-repos.sh`, `.github/workflows/release.yml`, `README.md` | QoL vylepšení UX knihovny, motivu podle OS, download rozcestníku a přípravy vícejazyčnosti (ADR-012). |

</details>

---

## Licence

Tento projekt je šířen pod licencí **GNU General Public License v3.0 (`GPL-3.0-only`)** — podrobnosti viz soubor [LICENSE](LICENSE).
