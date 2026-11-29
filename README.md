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

## Add a comment

Open the number's file in `content/numbers/`. Every comment needs an id that is
unique in that file: small letters, digits, hyphens, starting with a letter.

| what | write | where it shows |
|---|---|---|
| one moment | `@note men-grab Men grab Alfredo.` | exactly where you put it |
| several lines | `@span faint 17..24 The chorus stays still.` | box at line 17, side bar to line 24 |
| going into the number | `@before enter The chorus starts to make merry.` | top of the page |
| leaving the number | `@after exit Guests move to the next room.` | bottom of the page |

Write `@span` just above its first line. A transition also appears on the
neighbouring number's page, so write it only once.

The text can be in any language and is always shown. To give other versions, add
indented lines directly below:

```
@note men-grab Men grab Alfredo.
   el: Οι άντρες αρπάζουν τον Αλφρέντο.
```

When the chorus enters or leaves, mark it on its own line:
`@chorus onstage`, `@chorus waiting`, `@chorus offstage`, `@chorus absent`, or
`@chorus women=onstage men=waiting`.

The shipped comments whose id starts with `ex-` show a red **EXAMPLE** badge. They are
in `content/numbers/a1-20-libiamo.txt`; delete them when you no longer need them (and
any timecodes you gave them).

## Add a production

Create `content/productions/<short-name>.txt` (letters, digits, hyphens):

```
label: Teatro …, 2010
youtube: https://www.youtube.com/watch?v=XXXXXXXXXXX
note: director, cast, anything useful
order: 30
```

`youtube:` takes a link or the 11-character video id. `TODO` means "not chosen yet".
Delete `example-a.txt` and `example-b.txt` once you have real ones.

## Add timecodes

**With the helper:** open the stamping page, pick production and number, play the
video, and press "set" next to a row. Keys: Space play/pause, ← → 5 seconds,
↑ ↓ choose a row, Enter stamp and go to the next. "clear" removes a time; clicking a
time jumps there. (Click a row first: keys do nothing while the video has focus.)

**By hand**, in the production file:

```
== a1-20-libiamo
start      12:34
1          12:50
ex-note    13:02   optional short label
```

- The `==` line is the number's file name without `.txt`.
- First column: `start`, a line number, or a comment id.
- Time: `12:50`, `1:02:03`, seconds, or a pasted "copy video URL at current time" link.
- If an act is a separate upload, put `youtube: <id>` directly below the `==` line.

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
