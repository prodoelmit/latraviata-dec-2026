# La Traviata — chorus preparation site

Italian libretto with English / Greek translation, staging comments and links into
YouTube productions. Everything you edit is a plain text file in `content/`.

You need [Node.js](https://nodejs.org) 20 or newer. Nothing else to install.
Run the commands below in this folder.

## See your changes and set timecodes

```
node tools/edit.mjs
```

- Preview: <http://127.0.0.1:8137/> — save a file, reload the page. Mistakes are
  listed on the page with file name and line number.
- Timecodes: <http://127.0.0.1:8137/stamp>

It runs only on your computer. Stop it with Ctrl-C.

## Editing rules

- One item per line. Turn on "soft wrap" in your editor; never break a line yourself.
- A line starting with `%` is a private remark and never appears on the site.
- **Never renumber lines.** Comments and timecodes point at the numbers. To add a line
  after 12, call it `12a`.

## Stage directions

A `~` line is shown where you write it, so its place says whose it is:

- directly **below** `[GASTONE]`: that singer's own direction, shown under the name,
  as Piave prints "GASTONE (ad Alfredo)";
- **above** the `[…]` line: a scene direction or something other people do.

```
~ (Si stringono la mano.)
   en: (They shake hands.)
[GASTONE]
~ (ad Alfredo)
   en: (to Alfredo)
19| T'ho detto:
```

## Add a comment

Open the file in `content/numbers/`. Every comment needs an id that is
unique in that file: small letters, digits, hyphens, starting with a letter.

| what | write | where it shows |
|---|---|---|
| one moment | `@note men-grab Men grab Alfredo.` | exactly where you put it |
| several lines | `@span faint 17..24 The chorus stays still.` | box at line 17, side bar to line 24 |
| going into the number | `@before enter The chorus starts to make merry.` | top of the page |
| leaving the number | `@after exit Guests move to the next room.` | bottom of the page |

Write `@span` just above its first line. A transition shows only where it is
written; to show it on the neighbouring page too, write it in that file as well.

The text can be in any language. To give other versions, add indented `en:` / `el:`
lines directly below; readers see only the version in their language:

```
@note men-grab Men grab Alfredo.
   el: Οι άντρες αρπάζουν τον Αλφρέντο.
```

When the chorus enters or leaves, you can note it on its own line:
`@chorus onstage`, `@chorus waiting`, `@chorus offstage`, `@chorus absent`, or
`@chorus women=onstage men=waiting`. These notes (and the `chorus:` header line) are
for editors only: the site does not show them. To tell singers something, write a
comment.

## What readers see

- **Sung lines** show the Italian with the translation under it, or to its right on
  wide screens. The translation is always shown.
- The 🇬🇧 / 🇬🇷 switch chooses its language (English at first; Windows shows the
  flags as the letters GB / GR).
- **Everything else** (titles, stage directions, scene headings, singer names,
  comments, buttons) shows in that language too. Where it is missing, the original
  text shows.
- **Hide stage directions** (on every piece page) hides the libretto's own `~` lines
  and the scene heading above the title. Your comments stay.
- The theme button at the top right (◐ ☀ ☾) chooses **Auto** (follow the device),
  **Light** or **Dark**.

All these choices are remembered on the reader's device.

The other versions come from `en:` / `el:` lines (comments, `~` lines, sung lines, and
singers in `content/cast.txt`) and from `title.el`-style header lines (`title`, `scene`,
`summary`; `subtitle` in `content/site.txt`; `label` and `note` in a production). The
button texts are in `tools/lib/render.mjs`.

## Pieces

The site is organised by the choir's pieces (Ricordi numbering). `content/pieces.txt`
says which files, or which lines of a file, make up each piece:

```
== 14 Alfredo! Voi!
a2-60-questa-donna
a2-70-finale          ..8a

== 15 Di sprezzo degno
a2-70-finale          9..
```

`..8a` means up to line 8a, `9..` from line 9; `lead-in` after a name marks context
sung before the piece. Every file must be listed, whole and in order, so add a new
file here too. A `@span` cannot cross two pieces. Line ids, comment ids and timecodes
belong to the files, so moving a boundary loses nothing.

## Add a production

Create `content/productions/<short-name>.txt` (letters, digits, hyphens):

```
label: Teatro …, 2010
youtube: https://www.youtube.com/watch?v=XXXXXXXXXXX
note: director, cast, anything useful
order: 40
```

`youtube:` takes a link or the 11-character video id. `TODO` means "not chosen yet".
Optional `label.el:` and `note.el:` give Greek versions. Four productions are already
there.

### What readers see

A line, comment or number start with a timecode gets a ↗ link that opens YouTube at
that moment. The site has no video player of its own. With several visible productions
a moment gets one ↗ per production that has a time for it, in `order`.

`hidden: yes` keeps a production and its timecodes off the public site; the stamping
page and the Chrome extension still list it. Delete the line (or write `hidden: no`)
to publish it. At present only `la-traviata-a-paris` is visible.

`note:` is not shown on the site. `embed: yes|no` is still accepted but changes
nothing.

Some uploads refuse to play inside other pages ("This video is unavailable"), so the
stamping page cannot play them: use the Chrome extension (below) or type the times by
hand.

## Add timecodes

The stamping page and the Chrome extension list every production, hidden ones too.

**With the helper:** open the stamping page, pick production and piece, play the
video, and press "set" next to a row. Keys: Space play/pause, ← → 5 seconds,
↑ ↓ choose a row, Enter stamp and go to the next. "clear" removes a time; clicking a
time jumps there. (Click a row first: keys do nothing while the video has focus.)

**By hand**, in the production file:

```
== a1-20-libiamo
start      12:34
1          12:50
men-grab   13:02   optional short label
```

- The `==` line is the number's file name without `.txt`.
- First column: `start`, a line number, or a comment id.
- Time: `12:50`, `1:02:03`, seconds, or a pasted "copy video URL at current time" link.
- If an act is a separate upload, put `youtube: <id>` directly below the `==` line.

**On youtube.com** (for videos the stamping page can't play): load the Chrome
extension once.

1. Open `chrome://extensions` and switch on **Developer mode** (top right).
2. Press **Load unpacked** and choose the folder `tools/chrome-extension`.
3. Run `node tools/edit.mjs` (restart it if it was already running before you got the
   extension), then open or reload the production's video on youtube.com.

A panel appears beside the video. Pick the piece (and the production, if several use
this video), select a row and press **S** or "Stamp current time": the video's current
time is saved and the next row is selected. `[` and `]` move between rows, clicking a
time jumps there, × clears it. "–" collapses the panel and turns the keys off; the
extension's toolbar icon shows or hides it. Keys are ignored while you type in a text
box, and nothing is stamped while an ad plays. The panel says so when the editor is not
running. It only talks to port 8137, so do not set `PORT`.

After the extension's files change, press its reload button on `chrome://extensions`
and reload the YouTube tab.

## Check and build

```
node tools/build.mjs --check            # only look for mistakes
node tools/build.mjs --check --strict   # also report missing translations
node tools/build.mjs                    # write the site into dist/
node --test tools/test/*.test.mjs       # tests of the tools
```

## Publish on GitHub Pages (once)

1. Create an empty repository on GitHub.
2. In this folder: `git remote add origin <repository address>`, then
   `git push -u origin main`.
3. On GitHub: Settings → Pages → Source: **GitHub Actions**. If the first run failed
   because this was not set yet, re-run it from the Actions tab.

Later, publish changes with:

```
git add content
git commit -m "Update comments and timecodes"
git push
```
