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
A CSV-k és feltöltések alapértelmezésben a webgyökér **melletti**
`petofi-registration-data` mappába kerülnek, amelyhez a PHP-folyamatnak írási
jog kell. A `REGISTRATION_DATA_DIR` szerveroldali környezeti változóval más,
nyilvánosan nem elérhető könyvtár adható meg. A korábbi CSV-ket szükség esetén
ide kell áthelyezni; a build nem migrál éles adatot. A `REGISTRATION_DEV`
változót éles környezetben ne állítsd `1` értékre. A forrásbeli CSV-k és
feltöltések nem kerülnek a distbe, így nem írják felül a jelentkezéseket.
Feltöltéshez a PHP `fileinfo` kiterjesztése szükséges; a PHP
`upload_max_filesize` és `post_max_size` korlátját is a kívánt mérethez kell igazítani
(az alkalmazás legfeljebb 10 MB méretű PDF/JPG/PNG fájlt fogad).

Ellenőrzés: `node --test tests/registration.test.cjs` (telepített PHP-val).
A teszt ideiglenes könyvtárban dolgozik, e-mailt nem küld.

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

