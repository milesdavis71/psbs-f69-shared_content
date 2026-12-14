# Better Todo Tree – PSBS / Foundation 6.9

## Használat

Nyisd meg a teljes `psbs-f69-shared_content` mappát a VS Code-ban, majd a Better Todo Tree nézetet. Szükség esetén: Ctrl+Shift+P → Developer: Reload Window.

Két kategória van: TODO és FONTOS. Az egyszerű Markdown-jelölőnégyzetek is a TODO csoportba kerülnek. Más szöveges címkét (például FIXME vagy BUG) nem keresünk.

A gyökérben lévő FELADATOK.md fájlba írj:

```markdown
- [ ] Hír szövegének ellenőrzése
    Érintett hír: a hír címe.
    Teendő: a dátum és a képaláírás javítása.
FONTOS [ ]: Hibás hivatkozás javítása
- [x] Elkészült feladat
```

A `[ ]` nyitott, a `[x]` kész állapot. Az állapotot a fájlban írd át, majd ments Ctrl+S-sel. A kész feladatok láthatók maradnak. Az oldalsávban a feladatra kattintva a forrássorhoz jutsz; az állapotjelölés ott nem kattintható jelölőnégyzet. A behúzott részletek a fájlban olvashatók, a fában az első sor jelenik meg.

## Foundation 6.9 és Markdown

A projekt telepített Foundation-verziója 6.9.0. A `src/helpers/mdFile.js` a Markdown-tartalmat Handlebars, majd marked segítségével dolgozza fel. A Better Todo Tree közvetlenül a forrásfájlokat keresi, ezért az MD-fájlokban is használható.

A weboldal tartalmába kerülő `src/content/*.md` fájlokban HTML-kommentet használj, hogy a feladat ne legyen látható szöveg az oldalon:

```markdown
<!-- TODO [ ]: A hír dátumának ellenőrzése. -->
<!-- FONTOS [ ]: A hiányzó kép pótlása. -->
<!-- FONTOS [x]: A hibás link javítva. -->
```

A HTML-komment a generált HTML forrásában megmaradhat. Belső jegyzetekhez használd a gyökérben lévő FELADATOK.md-t. Ne tedd a jelölést a YAML frontmatter mezői közé.

## Keresés és frissítés

A keresés a `src/`, `scripts/`, `tests/` fájljaira, a Markdown-fájlokra, valamint a gulpfile.babel.js és config.yml fájlokra terjed ki. A generált `dist/`, függőségek, gyorsítótárak, mentések és ez az útmutató kimaradnak. A meglévő szerkesztő- és Front Matter-beállítások megmaradtak.

A lista mentés után frissül, és percenként újraolvasódik. Azonnali újrakereséshez nyomd meg a Better Todo Tree környíl gombját.

Kommenten belül a `ptodo` és `pfontos` sablon használható. Ctrl+Space, vagy Ctrl+Shift+P → Snippets: Insert Snippet → Projekt TODO / Projekt FONTOS. A kommentjeleket neked kell köré írnod.