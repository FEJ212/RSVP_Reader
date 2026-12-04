import type { TranslationDictionary } from "./en";

export const cs: TranslationDictionary = {
  appName: "RSVPreader",
  tagline: "Offline čtečka EPUB knih s přesným RSVP režimem",
  nav: {
    library: "Knihovna",
    reader: "Čtečka",
    rsvp: "RSVP",
    settings: "Nastavení",
  },
  library: {
    title: "Knihovna",
    emptyTitle: "Zatím není připojen žádný adresář knihovny",
    emptyDescription:
      "Ve Fázi 1 zde připojíte složku se soubory .epub, uvidíte stav a postup čtení knih a budete moci upravovat metadata i přebaly.",
    statusNew: "Nový",
    statusReading: "Rozečtený",
    statusCompleted: "Dokončený",
  },
  reader: {
    title: "EPUB čtečka",
    placeholder:
      "Standardní EPUB čtečka (plynulé scrollování i stránkování) s výběrem slova pro RSVP bude implementována ve Fázi 2.",
  },
  rsvp: {
    title: "RSVP režim",
    placeholder:
      "RSVP přehrávání s ORP zarovnáním, adaptivními pauzami a synchronizací pozice do čtečky bude implementováno ve Fázi 3.",
  },
  settings: {
    title: "Nastavení",
    themeLabel: "Vzhled",
    themeLight: "Světlý",
    themeDark: "Tmavý",
    languageLabel: "Jazyk",
    readerModeLabel: "Režim čtečky",
    readerModeScroll: "Plynulé scrollování",
    readerModePaginated: "Stránkování",
    startupLabel: "Po spuštění",
    startupHome: "Otevřít knihovnu",
    startupResume: "Pokračovat v poslední knize",
    rsvpWpmLabel: "Rychlost RSVP (slov/min)",
  },
  runtime: {
    tauriConnected: "Tauri Rust backend připojen",
    browserPreview: "Vývojový náhled v prohlížeči (mock backend)",
  },
};
