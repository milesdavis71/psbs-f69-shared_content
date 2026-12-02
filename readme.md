# ZURB Template

## Petőfi versenyjelentkezések

A Petőfi főoldalán (`src/pages/ps/index.html`) a `versenyfelhivas: true`
frontmatter-kapcsoló a normál hírlista elé helyezi a
`jarasi_versenykiiras_hirfolyamba` partialt. Új hírek nem tolják lejjebb.
Lezáráskor állítsd `false` értékre. Ez csak a felhívás megjelenítését szabályozza,
nem tiltja le az űrlapokat és nem változtat a helyi tesztkapcsolókon.
Az éles oldalon új build feltöltése után jelenik meg a változás.

A két verseny közös tanéve, időpontja, nevezési határideje, helyszíne és
elérhetőségei a `src/data/ps/jarasi_versenyek.yml` fájlban szerkeszthetők.
Ezt használják a regisztrációs oldalak, a nyilatkozatos oldalak és a
`jarasi_versenykiiras_hirfolyamba` partial. Az oldalspecifikus címek és linkek
a HTML-oldalak frontmatterében maradnak. Tanévváltáskor a PDF-ek fájlneveit
és hivatkozásait is külön frissíteni kell.

A `src/pages/ps/versenyek` oldalai és a `src/assets/php` feldolgozói csak a
Petőfi buildbe kerülnek. Parancsok: `npx gulp build:ps`, `npx gulp build:bs`.
Mindkettő ugyanazt a `dist` mappát építi újra. Az alap `npm run build` is
iskolánként épít (alapértelmezés: Petőfi; Bálint: `npm run build -- --school bs`).

Helyi teszt: a két regisztrációs és a két nyilatkozatfeltöltő oldal frontmatterében
a `helyi_urlapteszt: false` kapcsoló alapból kikapcsolja a beküldést.
Az oldal és a PDF-ek ettől még megnyithatók. A kívánt oldalon állítsd
`helyi_urlapteszt: true` értékre, majd indítsd újra az `npm run ps` parancsot.
A kapcsolók változásához újraindítás szükséges. PHP csak akkor indul, ha
legalább egy oldal tesztelése engedélyezett; a többi oldal helyi beküldése
továbbra is tiltott (403). A feltöltő oldalak `teszt_urlap` azonosítóját ne módosítsd.
Ezek a kapcsolók csak a helyi fejlesztői kiszolgálóra hatnak, az éles PHP-ra nem.
A BrowserSync a háttérben indított PHP-nak továbbítja az engedélyezett beküldést.
PHP szükséges a PATH-on; egyedi elérési út PowerShellben:
`$env:PHP_BINARY = 'C:\php\php.exe'`. A tesztadatok helye
`.cache/registration-dev`, az e-mail-küldés ilyenkor ki van kapcsolva.
Bekapcsolt tesztelésnél, PHP nélkül a beküldés 503 hibát ad.
Tesztoldalak: `/versenyek/hetedhet_orszagon_tul_regisztracio` és
`/versenyek/szep_beszed_regisztracio`.

Éles környezetben továbbra is PHP és működő `mail()` szolgáltatás szükséges.
A CSV-k és feltöltések alapértelmezésben a `www/assets/php/private` mappába
kerülnek, amelyhez a PHP-folyamatnak írási jog kell. A mappa `.htaccess`
fájlja Apache 2.4 alatt minden webes hozzáférést tilt, az almappákra is.

Első éles beállítás:
1. Töltsd fel a PHP-fájlokat és a `private` mappát a rejtett `.htaccess` fájllal együtt.
2. Nyisd meg az éles `/assets/php/private/access-check.txt` címet. **HTTP 403**
   választ kell kapni; a tesztszöveg nem jelenhet meg. A 404 vagy 500 önmagában
   nem igazolja a megfelelő védelmet. Ha nincs 403, a szolgáltatóval kell
   beállíttatni a teljes könyvtár webes tiltását. A helyi PHP-kiszolgálóval
   ez az Apache-védelem nem tesztelhető.
3. Csak sikeres ellenőrzés után másold a szerveren a `storage-config.example.php`
   fájlt `storage-config.local.php` névre (az `assets/php` mappán belül), és
   állítsd benne a `web_storage_verified` értékét `true`-ra.
   Enélkül a program nem ment az új helyre.
4. Küldj be egy próbaregisztrációt, majd FTP-n ellenőrizd a CSV-t.

A helyi konfiguráció és a mentett adatok nem részei a buildnek. Telepítéskor
**ne töröld** a szerveren a `private` mappát vagy a `storage-config.local.php`
fájlt; a tükröző feltöltés törlési szabályaiból is zárd ki őket.
A `src/assets/php/storage-config.local.php` a helyi fejlesztői kiszolgáló
konfigurációja: a `dist`-be szándékosan nem kerül, hogy titok ne jusson a
tárhelyre. A fejlesztői PHP a `REGISTRATION_CONFIG_FILE` környezeti változóval
olvas be helyette, ezért a `src` lévő példány a helyi tesztben is érvényesül.
A `REGISTRATION_DATA_DIR` környezeti változó továbbra is használható külön,
nyilvánosan nem elérhető könyvtárhoz; ez felülírja az alapértelmezést.
A helyi tesztelés változatlanul a `.cache/registration-dev` mappát használja.
A korábbi CSV-ket szükség esetén kézzel kell áthelyezni; a build nem migrál éles adatot. A `REGISTRATION_DEV`
változót éles környezetben ne állítsd `1` értékre. A forrásbeli CSV-k és
feltöltések nem kerülnek a distbe, így nem írják felül a jelentkezéseket.
Feltöltéshez a PHP `fileinfo` kiterjesztése szükséges; a PHP
`upload_max_filesize` és `post_max_size` korlátját is a kívánt mérethez kell igazítani
(az alkalmazás legfeljebb 10 MB méretű PDF/JPG/PNG fájlt fogad).

Ellenőrzés: `node --test tests/registration.test.cjs` (telepített PHP-val).
A teszt ideiglenes könyvtárban dolgozik, e-mailt nem küld.

### Feltöltés és levelek: üzemeltetés

A feltöltő az `upload.php` végponttól lekéri a tényleges PHP-méretkorlátot.
Több kijelölt fájlt egymás után küld, fájlonkénti eredménnyel és folyamatjelzővel.
A korlát a 10 MB, az `upload_max_filesize` és a multipart fejlécnek helyet hagyó
`post_max_size` közül a legkisebb. A PHP-n kívüli proxy/tárhely korlátja ennél
szigorúbb lehet. A tárhely alapbeállítása gyakran kisebb a program 10 MB-os plafonjánál.
10 MB-os fájlokhoz a szolgáltatónál például `upload_max_filesize=10M`,
`post_max_size=12M`, bekapcsolt `file_uploads` és `fileinfo`, írható ideiglenes
könyvtár és írható `private/uploads` szükséges. A program nem írja át a php.ini-t.

Hibakódok: `POST_LIMIT` / `PHP_FILE_LIMIT` = méretkorlát;
`TEMP_DIRECTORY` / `TEMP_WRITE` = tárhely ideiglenes könyvtára;
`FILEINFO_MISSING` = hiányzó PHP-kiegészítő;
`UPLOAD_DIRECTORY` = nem írható végleges könyvtár;
`FILE_TYPE` = eltérő vagy tiltott fájltípus;
`MOVE_FAILED` / `METADATA_WRITE` = végleges mentési hiba.
A hibakódot lehet továbbítani az üzemeltetőnek, személyes adat nélkül.

A fájlok véletlen azonosítós néven maradnak a `private/uploads` alatt.
Mellettük az azonos nevű `.json` őrzi az eredeti fájlnevet, versenyt, méretet,
fájltípust és UTC időpontot. A kitöltő a fájlnévben adja meg a versenyző nevét.
A JSON is személyes adatot tartalmazhat: a nyilatkozattal együtt kezelendő és törlendő.
A feltöltés nem kerül naplózásra: a mentett fájl és a mellette lévő `.json`
a feltöltés egyetlen nyilvántartása. A levélküldési események továbbra is a
védett `private/operations.jsonl` naplóba kerülnek; a napló nem tartalmaz
levéltörzset, címzettlistát vagy jelszót.

A `storage-config.local.php` nem része a buildnek, ezért a `dist/assets/php`
mappába nem kerül. Az éles példányt a szerveren kell létrehozni a
`storage-config.example.php` alapján; a `src` lévő példány csak a helyi
fejlesztői kiszolgálóhoz tartozik.

A PHPMailer 7.3.0 a `src/assets/php/vendor/phpmailer` alatt található,
hivatalos forrás: https://github.com/PHPMailer/PHPMailer/releases/tag/v7.3.0
A licenc a könyvtárban van. Alapból a már működő tárhelyi `mail()`-t használja.
SMTP-re a **szerveren lévő** `storage-config.local.php` `mail` beállításaival
lehet váltani; teljes minta a `storage-config.example.php` fájlban található.
Használd a szolgáltató által engedélyezett feladót. SMTP-jelszó ne kerüljön Gitbe.
A régi, csak `web_storage_verified` kulcsot tartalmazó konfiguráció is működik.
A szervezők külön-külön kapnak levelet; a jelentkező címe Reply-To-ként szerepel.
A felelősök e-mail-címei a `mese.php` és a `proza.php` fájl tetején lévő
`ig`, `ighely`, `alsos_felelos` és `felsos_felelos` konstansokban vannak.
Az üresen hagyott konstans kimarad a címzettlistából, így a még kitöltendő
`alsos_felelos` nem küld levélnek hibás címre.
A `mail_accepted` naplóbejegyzés a továbbítás átvételét jelenti, nem a kézbesítést.
Küldési hibánál `mail_failed` kerül a naplóba, és a sikeroldal figyelmeztet:
a jelentkezés elmentve, újraregisztrálás nem szükséges. Automatikus újraküldés nincs.
Helyi tesztben a `.cache/registration-dev/mail-preview/*.eml` fájlokat
levelezőprogrammal meg lehet nyitni, hálózati küldés nincs.

Frissítéskor az egész `dist/assets/php` könyvtárat (a `vendor` almappával)
és az új `dist/versenyek` oldalakat töltsd fel. **A távoli `private` tartalmát
és `storage-config.local.php` fájlt ne töröld vagy írd felül.**
Ezután próbaként tölts fel egy kis PDF-et, és ellenőrizd a hozzá tartozó JSON-t.
A tárhelyre nincs automatizált telepítés vagy távoli jogosultságellenőrzés.

Teljes célzott ellenőrzés:
`node --test tests/registration.test.cjs tests/registration-storage.test.cjs tests/upload-ui.test.cjs`.

A CSV megmaradt; adatbázisra átállás nem történt. Lehetséges következő lépés
a nyilvános webgyökéren kívüli SQLite-adatbázis, CSV-exporttal és belépéshez
kötött adminfelülettel. Ehhez külön döntés és megvalósítás szükséges.

**Please open all issues with this template on the main [Foundation for Sites](https://github.com/foundation/foundation-sites/issues) repo.**

This is the official ZURB Template for use with [Foundation for Sites](https://get.foundation/sites/docs/). We use this template at ZURB to deliver static code to our clients. It has a Gulp-powered build system with these features:

- Handlebars HTML templates with Panini
- Sass compilation and prefixing
- JavaScript module bundling with webpack
- Built-in BrowserSync server
- For production builds:
  - CSS compression
  - JavaScript module bundling with webpack
  - Image compression

## Installation

To use this template, your computer needs:

- [NodeJS](https://nodejs.org/en/) (Version 12 or greater recommended)
- [Git](https://git-scm.com/)

This template can be installed with the Foundation CLI, or downloaded and set up manually.

### Using the CLI

Install the Foundation CLI with this command:

```bash
npm install foundation-cli --global
```

Use this command to set up a blank Foundation for Sites project with this template:

```bash
foundation new --framework sites --template zurb
```

The CLI will prompt you to give your project a name. The template will be downloaded into a folder with this name.

Now `cd` to your project name and to start your project run

```bash
foundation watch
```

### Manual Setup

To manually set up the template, first download it with Git:

```bash
git clone https://github.com/foundation/foundation-zurb-template projectname
```

Then open the folder in your command line, and install the needed dependencies:

```bash
cd projectname
yarn
```

Finally, run `yarn start` to run Gulp. Your finished site will be created in a folder called `dist`, viewable at this URL:

```
http://localhost:8000
```

To create compressed, production-ready assets, run `yarn run build`.

## Böngészőadatbázis frissítése

```bash
npm run browserslist:update
```

PowerShellben, ha az `npm.ps1` futtatását tiltja a rendszer, használd az
`npm.cmd run browserslist:update` parancsot.

A parancs célzottan frissíti a `caniuse-lite` és (ha a függőségi fában szerepel)
a `baseline-browser-mapping` csomagot, valamint a `package-lock.json` fájlt.
Megkerüli az npm `EALLOWSCRIPTS` hibáját: eltávolítja a gyermekfolyamatnak
átadott `npm_config_allow_scripts` változót, így az npm az eredeti
`.npmrc`/`package.json` beállításokat olvassa. A frissítés telepítési szkripteket
nem futtat, a felhasználói npm-beállításokat nem módosítja.

## Galéria karbantartás

```bash
npm run gallery:sync           # a hiányzó galériaoldalak és registrybejegyzések létrehozása
npm run gallery:fix-registry   # a registry rendrakása (üres/duplikált bejegyzések, címek)
```

Az `npm run gallery:sync` a feldolgozott képmappákból (`src/assets/img/{ps,bs}/galeriak/…`)
létrehozza a hiányzó eseményoldalakat és a `src/data/gallery_events.yml` bejegyzéseit.
Ez a Front Matter Data fül **„Képlista frissítése”** gombjának parancssori változata.

## Projekt-specifikus dokumentáció

- Hírkezelés: `FRONTMATTER_HIR_MUNKAFOLYAMAT.md`
- Galéria események kezelése: `FRONTMATTER_GALERIA_MUNKAFOLYAMAT.md`

