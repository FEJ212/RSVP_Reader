# Pravidla spolupráce a vývoje (AGENTS.md)

Tento dokument stanovuje závazná pravidla pro asistenta AI (Antigravity) při práci na tomto repozitáři.

## 1. Zlaté pravidlo schvalování (Gatekeeping)
- **Striktní zákaz samostatného zápisu/úprav**: Asistent NIKDY nesmí vytvořit, upravit, přepsat ani smazat žádný soubor bez **předchozího explicitního souhlasu uživatele**.
- **Striktní zákaz commitů a pushů**: Asistent NIKDY neprovádí `git commit`, `git push` ani jiné nevratné git operace bez předchozího explicitního souhlasu uživatele.
- **Žádost o svolení**: Pokud souhlas nebyl výslovně udělen v uživatelském zadání, asistent navrhne změny/kroky a **vždy si o souhlas výslovně řekne** před samotnou realizací.

## 2. Jediný zdroj pravdy (Single Source of Truth)
- Jediným centrálním zdrojem pravdy pro projekt je soubor `README.md`.
- Veškeré informace o doméně, zadání klienta, architektuře, datovém modelu, architektonických rozhodnutích (ADR), změnách požadavků a aktuálním stavu vývoje se udržují a průběžně aktualizují v `README.md`.
- V `AGENTS.md` se NEUVÁDĚJÍ žádné konkrétní specifikace ani stav projektu — slouží výhradně jako instrukce a mantinely chování asistenta.

## 3. Průběžná dokumentace změn (Kontext pro další agenty)
- **Povinný záznam po každé úpravě**: Po každé provedené úpravě na projektu musí asistent zdokumentovat veškeré vykonané změny tak, aby se v projektu dokázal okamžitě zorientovat a plynule navázat jakýkoliv jiný AI agent i člověk.
- **Co musí záznam obsahovat**:
  - Seznam všech vytvořených, upravených nebo smazaných souborů a stručný popis změn.
  - Důvod změny / související rozhodnutí.
  - Aktuální stav rozpracovanosti a jasné další kroky (na čem se zrovna dělá / co zbývá).
- **Kde se změny zaznamenávají**:
  - Průběžná historie změn a aktuální stav se udržují v `README.md` (sekce *Historie změn a protokol rozhodnutí*, v souladu s pravidlem Jediného zdroje pravdy; zápis vždy se souhlasem uživatele).
  - Zároveň asistent na konci každé úpravy vypíše toto přehledné shrnutí přímo v odpovědi.

## 4. Pravidla verzování (`X.Y.Z`)
- **Povinná aktualizace verze po každé změně**: Po každé úpravě projektu (před každým novým commitem/vydáním) musí být aktualizováno číslo verze ve formátu `X.Y.Z` napříč všemi verzovanými manifesty projektu (`package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, případně fallback `src/services/backend.ts`).
- **Z (`patch`)**: Zvyšuje se o `+1` automaticky po každé provedené úpravě.
- **Y (`minor`)**: Navrhuje se zvýšit při větších funkčních či architektonických změnách (s vynulováním `Z` na `0`), ale asistent musí navýšení `Y` **vždy nejprve navrhnout a získat explicitní souhlas uživatele**.
- **X (`major`)**: Změnu hlavní verze `X` smí **iniciovat výhradně uživatel**; asistent ji nikdy sám nemění ani bez podnětu nespouští.
