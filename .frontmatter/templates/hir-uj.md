---
title: Új hír sablon
draft: true
---

# Új hír létrehozása (munkafolyamat)

Ez a sablon emlékeztető. **A fájl NEM kerül buildbe** — a lépéseket a valódi fájlokban kell elvégezni.

## Aktuális tanév

- Új hírt **csak az aktuális tanévben** hozunk létre – most: **2026-27**. Visszafele, előző tanévbe soha nem hozunk létre hírt!
- A Front Matter Dashboard **Data fülén csak az aktuális tanév látszik** (pl. `Hírek 2026/2027`), mert a `frontmatter.json` `frontMatter.data.files` listájában csak ez van. A régi évek YAML-jei archív állapotban vannak, külön linkről nyithatók meg, azokat soha nem szerkesztjük.
- Tanévváltást a pluginban nem kell csinálni – ha jön az új tanév, a tanévet **manuálisan** cseréled, lásd: `FRONTMATTER_HIR_MUNKAFOLYAMAT.md` → „Tanévváltás – manuális ellenőrzőlista”.

## 1. Kép feltöltése
- Fájl: `src/assets/img/hirfolyam/<nev>.jpg`
- A **Windows Fájlkezelőből húzd a képet a Media fül képeket mutató területére, húzás közben nyomva tartott Shifttel**. Várd meg a feltöltési jelzést, majd előbb az egérgombot engedd fel, és csak utána a Shiftet. Az alapértelmezett médiamappa a hirfolyam.
- Ha a kép új szerkesztőlapon nyílik meg, a VS Code fájlmegnyitója kapta meg: ismételd meg a húzást Shifttel. A sima pluszjel még nem feltöltési jelzés.
- Feltöltés után: `Ctrl+Shift+P` → **Front Matter: Refresh Front Matter Settings**. Ezt az adatűrlap kitöltése előtt végezd el.
- A képet csak egyszer töltöd fel; a Data űrlapon már a listából választod ki.

## 2. YAML bejegyzés → `src/data/news-2026-27.yml`
- **Data → Hírek 2026/2027**: töltsd ki az új bejegyzés űrlapját, majd **Add**.
- A **Hírkép** listából válaszd ki a feltöltött képet (kép nélkül: `nincs`).
- A `site` mező választja ki az iskolát: `ps` = Petőfi, `bs` = Bálint, `common` = mindkettő.
- A `site`, `align`, `imgclass` és `contentclass` legördülőket nem kell átálltogatni: ha érintetlenül hagyod őket, a mentés a séma alapértelmezését írja ki (ps, center, medium-3, medium-9). A `Hírkép` üresen hagyva a `nincs` értéket kapja.
- A `content` mező **üresen hagyva automatikus**, új hírnél kézzel is megadhatsz szabad `newsNN` azonosítót (pl. `news42`). Az Add ellenőrzi, hogy az azonosító nem foglalt-e a hírlistában vagy a szövegfájlban, és elkészíti a szövegblokkot is. Várd meg a „Mentve: newsNN” visszajelzést.
- Az új hír a Data listában és a honlapon is **legfelül jelenik meg**; nem kell áthúzni.
- A Data listában húzással beállított sorrend a honlap hírfolyamában is érvényesül. A következő új hír eléjük kerül, a korábbi hírek egymás közötti sorrendje megmarad.
- Meglévő hírnél a `content` mező is szerkeszthető. Az **Update** a szövegblokk azonosítóját is átírja, miközben a hír szövege és listabeli helye megmarad. Az új azonosító nem lehet üres vagy foglalt. Ha közben másik ablakban módosították a hírt, nyisd meg újra az adatforrást.
- Hibás tartalomhivatkozás javításakor: ha a régi azonosítóhoz nincs szövegblokk, megadhatod egy már meglévő, más hír által nem használt blokk azonosítóját. Az Update ilyenkor ehhez kapcsolja a hírt, a szövegfájlt nem módosítja.
- Az automatikus kiosztás első betöltéséhez: **Developer: Reload Window**, majd nyisd meg újra a dashboardot.
- Kézi alternatíva: a YAML fájl legelején (`Ctrl+Home`) használd a `HIR - YAML bejegyzés (news-*.yml)` snippetet. Ennél te adod meg a YAML-ben és a szövegfájlban található legnagyobb sorszám + 1 azonosítót, és külön hozod létre a szövegblokkot.

## 3. Tartalom blokk → `src/content/common-news-content-2026-27.md`
- A mentési visszajelzésben kattints a **Hír szövegének megnyitása** linkre.
- Az automatikusan elkészült blokkban az `<!-- Ide írd a hír szövegét. -->` megjegyzést cseréld a hír szövegére, majd mentsd a fájlt.
- A blokk nyitó/záró sorát hagyd meg; az azonosítót nem kell újra beírni.
- Csak kézi YAML-bejegyzésnél használd a `HIR - Tartalom blokk (common-news-content-*.md)` snippetet, pontosan a YAML-ben megadott `newsNN` értékkel.

## 4. Ellenőrzés
- `npm run ps` (Petőfi) és/vagy `npm run bs` (Bálint) → böngészőben ellenőrzés.

## Hír áthelyezése a régebbi hírek közé

A **Data → Hírek 2026/2027** listában válaszd ki a hírt, majd a **Hír helye** lenyílóban válaszd a **Régebbi hírek** értéket, és kattints az **Update** gombra. Új hírnél az **Add** is menti ezt a választást. Az alapérték **Hírfolyam**; a mező nélküli meglévő hírek is ott maradnak.

A régebbi hírek az adott iskola főoldalának alján, alapból csukott, teljes szélességű harmonikában jelennek meg. Üres harmonika nem jelenik meg. A `common` hír mindkét iskolán átkerül. A YAML-listában elfoglalt hely, a kép, a szöveg és az azonosító megmarad. A **Hírfolyam** választással és **Update** mentéssel visszaállíthatod a hírt. Mindkét csoport a Data-lista sorrendjét követi.

A változás az előnézet újragenerálásakor, az éles honlapon a következő build és feltöltés után látszik. Az új mező betöltéséhez futtasd a **Front Matter: Refresh Front Matter Settings** parancsot, majd a Data nézet felső adatforrás-választójában válaszd ki újra a **Hírek 2026/2027** adatforrást. A Front Matter 10.14 a megnyitott adatűrlap sémáját külön tárolja, ezért a beállításfrissítés önmagában nem frissíti a már megnyitott űrlapot. Előtte mentsd az esetleges űrlapmódosításokat. Szükség esetén: **Developer: Reload Window**, majd nyisd meg újra a **Data → Hírek** nézetet.

Ez az aktuális tanév híreinek csoportosítása, nem tanévváltás: a hír a saját tanévi fájljaiban marad. A `news-older-ps` és `news-older-bs` partial az oldal `year` mezőjéből választja a szövegfájlt. Teljes tanévi archív oldal készítésekor a hírfolyam mellett a régebbi hírek harmonikáját is vedd át, a megfelelő `newsData` paraméterrel.
