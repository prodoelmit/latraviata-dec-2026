# La Traviata — chorus preparation site: design

A static, mobile-first site for preparing a chorus: Italian libretto (Piave) with
switchable English / Greek translation, staging comments and per-moment links into
YouTube productions. Hosted on GitHub Pages.

## 1. Stack

- Content: plain UTF-8 `.txt` files in `content/`, edited by hand.
- Build: one **Node ≥ 20** script, **no npm dependencies**, no `package.json` needed.
- Output: static HTML + one CSS file + one small vanilla JS file in `dist/` (not committed).
- Deploy: GitHub Actions builds `dist/` and publishes it to Pages.
- Editing helper: a local-only Node server (section 6). Never deployed.

## 2. Directory layout

```
DESIGN.md                    this file
README.md                    how to edit / build / publish, for a non-programmer
.gitignore                   dist/  .claude/  .DS_Store
content/
  site.txt                   site title, subtitle
  cast.txt                   singers and chorus groups
  numbers/                   ONE file per number, shown in filename order
    a1-10-<slug>.txt
    a1-20-<slug>.txt
  pieces.txt                 the choir's pieces: which files / lines make up each page
  productions/               ONE file per YouTube production (timecodes live here)
    <name>.txt
tools/
  build.mjs                  content/ -> dist/   (--check, --strict)
  edit.mjs                   local preview + timecode stamping
  lib/parse.mjs              the only parser; used by build and edit
  lib/render.mjs             HTML generation
  test/parse.test.mjs        node --test
assets/
  style.css
  app.js
.github/workflows/pages.yml
dist/                        generated
```

**Number file names:** `a<act>-<order>-<slug>.txt`, regex `^a[1-3]-\d{2}-[a-z0-9-]+$`.
Order goes 10, 20, 30… within an act so a number can be inserted later.
The name without `.txt` is the **number key** (used by timecodes and in URLs).

## 3. Common syntax rules

- One item per line. Long lines are fine (turn on soft wrap); never hard-wrap.
- A line whose first non-space character is `%` is a private remark, ignored by the build.
- Blank lines are ignored, except that the first one ends a file's header.
- Header = `key: value` lines at the top of a file.
- Leading indentation matters only in that translation lines must be indented.
- Anything unrecognised is a build error reported as `file:line: message`.
  Nothing is silently dropped.

## 4. Number files

Format example (the wording and ids only illustrate the syntax):

```
title: Libiamo ne' lieti calici
title.en: Let us drink from the joyful cups
title.el: …
scene: Atto primo, scena 2
scene.en: Act One, Scene 2
scene.el: …
act: 1
chorus: onstage
source: <where the Italian text was taken from>

@before party The chorus starts to make merry.
  el: …

[ALFREDO]
1| Libiamo, libiamo ne' lieti calici
   en: Let us drink, let us drink from the joyful cups
   el: …
2| che la bellezza infiora,
   en: …
   el: …

~ (Violetta si alza)
   en: (Violetta rises)
   el: …

@note toast Everyone raises a glass.

@span sway 3..4 The chorus sways while the soloist sings.

[CORO]
3| …
4| …

@chorus women=onstage men=waiting

@after exit Guests move to the next room.
```

### Header keys

| key | required | meaning |
|---|---|---|
| `title` | yes | Italian title / incipit |
| `title.en`, `title.el` | yes (strict) | translated titles |
| `act` | yes | 1–3, must match the file name |
| `scene` | no | scene heading, free text |
| `scene.en`, `scene.el` | with `scene` (strict) | translated headings |
| `chorus` | yes | chorus state at the start of the number (see below) |
| `source` | no | provenance of the Italian text |
| `summary.en`, `summary.el` | no | "what is happening", shown under the title |

### Sung lines and line ids

`<id>| <Italian text>`, followed by indented `en:` and `el:` lines.

- id = digits with an optional letter: `1`, `2`, `12a`. Unique within the file.
- New files are numbered 1, 2, 3… in order. To insert later use `12a`.
  **Never renumber**: comments and timecodes point at these ids.
- Display order is file order, not id order.
- One verse per line. A verse shared between singers becomes one line per singer.
- Write the libretto text, not every musical repetition.
- A missing or empty `en:` / `el:` is a warning; with `--strict` it is an error.

### Who sings

`[KEY]` on its own line applies to all following sung lines until the next tag.
Simultaneous identical text: `[VIOLETTA + ALFREDO]`. Every sung line needs a tag
above it, and every KEY must exist in `cast.txt`.

Different texts sung at the same time are written one block after another, with a
`@span` saying they overlap.

### Libretto stage directions

`~ <Italian>` followed by indented `en:` / `el:`. These are Piave's own directions.
They have no id. They render where they are written: directly below a `[KEY]` for that
singer's own direction (addressee, manner, own action), above it for scene directions
and other people's actions.

### Chorus state (on stage / waiting)

`chorus:` in the header, then `@chorus <state>` wherever it changes (it applies to
what follows). Parsed and validated, but **not shown** anywhere on the site, the
stamping page or the extension: badges confused singers.

| state | meaning |
|---|---|
| `onstage` | on stage |
| `waiting` | offstage, waiting to enter: follow the action |
| `offstage` | singing from offstage |
| `absent` | not involved in this passage |

Either one state for everybody, or both groups: `women=onstage men=waiting`.

### Comments (staging notes)

All have an **id**: starts with a letter, `[a-z][a-z0-9-]*`, unique within the file.

| syntax | kind | position |
|---|---|---|
| `@note <id> <text>` | point | where it is written, between lines |
| `@span <id> <from>..<to> <text>` | range of line ids, both inclusive | rendered at line `<from>`; write it just above that line |
| `@before <id> <text>` | transition into this number | above this number |
| `@after <id> <text>` | transition out of this number | below this number |

- The main text may be in any language. Optional indented `en:` / `el:` lines under a
  comment replace it when that language is selected; otherwise the main text shows.
  They are never required, even with `--strict`.
- Spans may overlap or nest. `<from>` must not come after `<to>`. A span cannot cross
  files; use one in each.
- `@before` / `@after` may appear anywhere in the file; convention is top / bottom.
  A transition shows only where it is written, never on a neighbouring number or
  page; where both sides need it, write it in both files.
  They also carry "what happened in the scenes we left out".

### cast.txt

`KEY | Display name | solo` or `KEY | Display name | chorus | women|men|all`

```
VIOLETTA    | Violetta | solo
CORO        | Coro     | chorus | all
CORO-DONNE  | Donne    | chorus | women
CORO-UOMINI | Uomini   | chorus | men
```

Optional indented `en:` / `el:` lines under an entry translate the display name.

KEY = capital letters, digits, hyphens. Add one entry per distinct chorus group the
libretto names. A tag that includes soloists and chorus (e.g. `TUTTI`) is `chorus`.

### site.txt

Header keys only: `title`, `subtitle`, each with optional `.en` / `.el` versions.

### pieces.txt

Pages, contents and navigation go by the choir's pieces; number files stay the unit
of line ids, comment ids and timecodes.

```
== 12 Zingarelle
a2-10-avrem-lieta   lead-in
a2-20-zingarelle
== 14 Alfredo! Voi!
a2-70-finale        ..8a
== 15 Di sprezzo degno
a2-70-finale        9..
```

- `== <n> <title>` opens a piece, shown as `No.<n> <title>`; numbers ascend.
- Entry: `<number key> [<from>..<to>] [lead-in]`; either end of the range may be
  omitted. The speaker tag, directions and spans leading into line `<from>` go with it.
- Every number must be covered exactly once, in file order (build error otherwise).
  A span cannot cross a piece boundary.
- A split number's `@before` shows with its first part, `@after` with its last.

## 5. Productions and timecodes

`content/productions/<key>.txt` — one file per production, so one viewing session
edits one file.

```
label: Teatro …, 2010
youtube: TODO
note: free text: house, year, director, cast
order: 10

== a1-10-example
start    12:34
1        12:50
toast 13:02   optional short label

== a2-10-example
youtube: <another video id, if this part is a separate upload>
start    0:00
```

- `label` and `youtube` are required. `youtube` is the 11-character video id;
  a full YouTube URL is also accepted. `TODO` = placeholder: listed, marked as such,
  no player and no links.
- `embed: no` (default `yes`) marks a video that YouTube will not play on other sites:
  no player and no ▶ for that production, only links to YouTube.
- `label.en`, `label.el`, `note.en`, `note.el` are optional translations.
- `== <number key>` opens a section. A `youtube:` line directly below it overrides
  the video for that section.
- Entry: `<ref> <time> [label]`. `ref` is `start`, a line id, or a comment id of that
  number.
- Time: `m:ss`, `h:mm:ss`, plain seconds, or a pasted "copy video URL at current
  time" link (`https://youtu.be/ID?t=754`; its ID must match the section's video).
- Unknown number key, unknown ref, duplicate ref or bad time = build error.
- A production with no section or entry for a moment simply shows nothing there.
- Productions are sorted by `order`, then file name.

## 6. Build and tools

```
node tools/build.mjs            # content/ -> dist/ (wipes dist/ first)
node tools/build.mjs --check    # validate only, write nothing
node tools/build.mjs --strict   # also fail on missing translations
node --test tools/test/
node tools/edit.mjs             # http://127.0.0.1:8137
```

`--strict` combines with `--check`. Exit code is non-zero on any error; all errors
are listed, not just the first.

### Output

```
dist/index.html              acts -> pieces
dist/n/no-<n>.html           one page per piece, one section per number file part
dist/style.css  dist/app.js  dist/.nojekyll
```

All URLs are relative (Pages serves a project under `/<repo>/`). All content is in
the HTML; JS only adds toggles and the player. All content text is HTML-escaped.

### Page behaviour (mobile first, designed at ~375 px)

- Sticky top bar: back to index, piece label, switch **Off / 🇬🇧 / 🇬🇷** (named "English" / "Ελληνικά"), theme menu
  (the index has the title and both controls).
- Only sung lines are bilingual: Italian always, the translation under it. From 900 px
  wide the translation is a second column beside its line (piece pages widen to
  64rem). **Off** hides that translation and keeps one column.
- All other text (titles, directions, scene and act headings, singer names,
  comments, UI labels) shows one version: the last chosen language (default EN),
  falling back to the base text. The HTML holds both variants and CSS shows one;
  `app.js` swaps the texts that cannot hold markup (`<title>`, `<option>`,
  `aria-label`). UI texts are `[English, Greek]` pairs in `render.mjs`.
- **Hide stage directions** (checkbox on piece pages) hides `~` lines and the scene
  heading. Comments stay.
- Theme: **Auto (system)** (default) / **Light** / **Dark**, a native `<select>` laid
  invisibly over an icon (◐ ☀ ☾) to fit narrow screens. `data-theme` on `<html>`
  picks the colour tokens in `style.css`; Auto follows `prefers-color-scheme`, also
  without JS (the menu is then hidden).
- All choices are kept in `localStorage` (`lang`, `tr`, `directions`, `theme`) and
  applied by an inline script in `<head>`, so nothing flashes on load.
- Chorus lines are visually distinct from soloists; a women/men filter is not needed.
- Point notes: boxed, between lines. Spans: a box at the first line, a coloured side
  rail down to the last line, a small end marker; overlapping spans get parallel rails.
- Transitions: each shows once, with its own number: `@before` above it, `@after`
  below it. Where two files meet inside a page, the first one's `@after` and the
  second one's `@before` share one block. A page shows nothing from its neighbours.
- Bottom (and top) previous / next piece navigation.
- Videos: one collapsed `<details>` block per page with a production selector. The
  `youtube-nocookie.com/embed/ID?start=S` iframe is created only when opened, with
  `referrerpolicy="strict-origin-when-cross-origin"`. A line or comment with a
  timecode gets a small ▶ button: it opens the block, loads the selected production
  at that second and keeps the player visible while scrolling (sticky). Next to the
  player: "Open on YouTube" → `https://www.youtube.com/watch?v=ID&t=Ss`.
  ▶ buttons follow the selected production; hidden when it has no time there.
  With `embed: no` each ▶ is replaced by a ↗ link to
  `https://www.youtube.com/watch?v=ID&t=Ss`, and the block holds a short message and
  "Open on YouTube" instead of the iframe.

### Deploy

`.github/workflows/pages.yml`, on push to `main`: checkout, setup-node,
`node --test tools/test/`, `node tools/build.mjs`, `actions/upload-pages-artifact`
(path `dist`), `actions/deploy-pages`. Permissions `contents: read`, `pages: write`,
`id-token: write`. In the repo settings, Pages source = "GitHub Actions".
Do not use `--strict` in CI: a half-edited file should still publish if it parses.

### Local editing helper (`tools/edit.mjs`)

Not hosted, no dependencies. Binds to `127.0.0.1` only.

1. **Preview**: builds in memory and serves the site; a browser reload shows the
   latest edits; build errors are shown on the page.
2. **Stamp** (`/stamp`): choose a production and a piece; the video plays (YouTube
   IFrame API) beside the list of `start`, lines and comments. Tapping "set" writes
   the current time into the production file; "clear" removes it; existing times can
   be clicked to seek. Keyboard: Space play/pause, ←/→ 5 s, Enter stamps the
   highlighted row and moves to the next.

Writing rules: only existing files in `content/productions/`; change only the
affected entry line (create the section if absent) and preserve all other bytes,
remarks and labels. Re-read the file before every write so a text editor can be used
at the same time. Reject requests whose `Host` is not `127.0.0.1:<port>` or
`localhost:<port>`, and writes whose `Origin` differs or whose content type is not
`application/json`.

## 7. Content rules

- Include a number or scene only if the chorus is on stage, singing offstage, or
  waiting offstage and needing to follow it to enter. Omitted action between included
  numbers is summarised in a transition comment.
- Italian text comes from a public-domain source, recorded in `source:`.
- Translations are written for this project (no copying of copyrighted translations),
  line by line: each translation line renders its own Italian line.
- **No invented staging facts or timecodes.** Shipped comments only summarise omitted
  action and overlapping text; productions ship without timecodes.
