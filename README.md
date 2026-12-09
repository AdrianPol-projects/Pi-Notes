# Pi Notes

Handwritten notebooks, presentations and designs that you host yourself, for example on a Raspberry Pi.
It is one small Python server and a web app that installs on phones, tablets and computers (PWA) and
works offline.

## What it does

**Notebooks**
- Handwriting with pen, highlighter and eraser (Rnote's stroke engine, compiled to WebAssembly).
- Hold a stroke to straighten it into a line, arrow, rectangle, ellipse and more.
- Shapes: lines, arrows, rectangles, ellipses, curves, grids and axes, triangles, diamonds, polygons, stars,
  hearts, crosses and spirals. Choose a shape with the lasso and drag its points (corners, line ends, an
  ellipse's axes) to change it. Points snap to other points and to angles in steps of 15°.
- Text boxes with per-word formatting, tables, and images. Pictures can be cropped (and uncropped).
- Palm protection for writing with a stylus: the hand resting on the screen doesn't draw, scroll or zoom.
  Set the writing hand and wrist position, or measure your own hand in *Settings → Palm protection*.
- A suggestion bar while typing: word completions and corrections, the answer after "=" (`17/8=` offers
  `2.125`), and molar masses (`M(H2O)=` offers `18.02 g/mol`). Numbers are written the English way
  (`1,234.5`) or the Czech way (`1 234,5`).
- An optional scientific keyboard (maths, sets and logic, Greek, chemistry) in place of the system keyboard.
- The lasso moves writing, text and pictures between pages. Tap a line to choose just that one.
  *Style* changes the colour, thickness, opacity, fill and look of everything chosen at once.
  What is chosen moves and resizes with the Pencil or a finger.
- *Pages* shows every page small: choose some, drag them to a new place, duplicate, delete, or export just
  those as a PDF or pictures.
- Import Word (.docx), Excel (.xlsx), CSV, text, Markdown, PDF and images; export PDF, Word, Excel and pictures.
- Folders, favourites, search, earlier versions and a trash.
- Saved on the device first and synced with your server whenever there is a connection.
  In *Settings → Offline notebooks* you choose which notebooks are kept whole on the device, with all their
  pictures and PDF pages, and which stay in the cloud only (to save space).

**Presentations**
- A slide editor with themes, shapes, images, tables and rich text.
- Present on any screen, with presenter view.
- Import and export PowerPoint (.pptx), and export PDF.
- Live editing together: everyone sees who is in it and what they change, as they change it.

**Designs**
- A Canva-like editor for posters, social posts, stories and videos.
- Templates, charts, and a timeline for animations.
- Export PNG, JPG, MP4, WebM, GIF and PowerPoint, made in the browser.

**People and sharing**
- The main key (`NOTES_KEY`) is the admin.
- In *Settings → People and permissions* the admin makes a key for each person, and chooses whether
  they get their own private notebooks and whether they can make presentations and designs.
- Keys are shown once. The server keeps only a fingerprint of each key.
- The owner of a presentation or design adds people to it, to edit or only to look.
- Changes to someone's access apply at once, even while they are working in it.
- Anyone can be given a share link instead (edit or view), no key needed.
- *Save a copy as mine* keeps a presentation as it is now in your own space.

## Run it

You need Docker with Compose.

```sh
git clone https://github.com/AdrianPol-projects/Pi-Notes.git pi-notes
cd pi-notes
echo "NOTES_KEY=$(python3 -c 'import secrets; print(secrets.token_urlsafe(24))')" > notes.env
docker compose up -d --build
```

- The app listens on `127.0.0.1:8094`. Open it there and enter the key from `notes.env`.
- To reach it from other devices, put it behind HTTPS: the installable app, offline mode and the
  clipboard need it. A reverse proxy (Caddy, nginx) or a Cloudflare tunnel both work.
  `install-site.sh` is an example for Caddy plus a Cloudflare tunnel; change the hostname in it first.
- `notes.env` is in `.gitignore`. Keep the key private: it opens everything.

### Settings

| Variable        | Default | Meaning                                               |
|-----------------|---------|-------------------------------------------------------|
| `NOTES_KEY`     | (none)  | The main (admin) key                                  |
| `DATA_DIR`      | `/data` | Where everything is stored                            |
| `PORT`          | `8080`  | Port inside the container                             |
| `KEEP_VERSIONS` | `40`    | Earlier versions kept for each notebook               |

### Running without Docker

```sh
pip install aiohttp==3.11.18 pycrdt==0.14.13
NOTES_KEY=your-key DATA_DIR=./data PORT=8080 python3 server.py
```

## Where things are kept

Everything is in `DATA_DIR`. With Docker, that is the `notes-data` volume.

| Path | Contents |
|---|---|
| `notebooks/`, `history/`, `trash/`, `inbox/`, `folders.json` | The admin's notebooks, earlier versions and trash |
| `users/<id>/` | The same, for each person who has their own notebooks |
| `assets/` | Images, stored by content (shared by everyone; only reachable from a notebook or presentation you can open) |
| `pres/`, `pres-trash/` | Presentations and designs, and deleted ones |
| `accounts.json` | People, their key fingerprints and permissions |

Back it up by copying the volume, for example:

```sh
docker run --rm -v pi-notes_notes-data:/data -v "$PWD":/b alpine tar czf /b/notes-backup.tgz -C /data .
```

## Code

| Path | What it is |
|---|---|
| `server.py` | Notebooks, sync, assets, accounts API |
| `slides.py` | Presentations and designs: rooms, live sync (Yjs over WebSocket), share links, members |
| `accounts.py` | Keys, people and permissions |
| `static/` | The web app: `app.js` (notebooks and library), `office.js` (tables, Word, Excel), `keys.js` (suggestions, calculator, scientific keyboard), `slides*.js` (presentations), `design*.js` (designs), `sw.js` (offline) |
| `ink/` | The handwriting engine (Rust → WebAssembly); see `ink/README.md` to rebuild it |
| `yjs-build/` | Builds `static/lib/slides-lib.min.js` (Yjs, Quill and friends) with esbuild |

The app loads no code from other sites: every library is bundled in `static/lib/`. The presentation and
design pages also send a strict content security policy that allows only their own scripts.

## Licence

Pi Notes is free software under the **GNU General Public License v3.0 or later**: see [LICENSE](LICENSE).
It has to be, because the handwriting engine in `ink/rnote-compose` comes from
[Rnote](https://github.com/flxzt/rnote) (GPL-3.0-or-later, The Rnote Authors).

Bundled third-party code keeps its own licence:

- [Rnote](https://github.com/flxzt/rnote) stroke engine: GPL-3.0-or-later
- [PDF.js](https://github.com/mozilla/pdf.js) (`static/lib/pdf*.js`): Apache-2.0
- [Yjs](https://github.com/yjs/yjs), y-protocols, y-indexeddb, y-quill, lib0: MIT
- [Quill](https://github.com/slab/quill): BSD-3-Clause
- quill-cursors: MIT
- [gifenc](https://github.com/mattdesl/gifenc) and [mp4-muxer](https://github.com/Vanilagy/mp4-muxer)
  (`static/lib/video-lib.min.js`): MIT
- [Fraunces](https://github.com/undercasetype/Fraunces) font: SIL Open Font License 1.1 (`static/fonts/OFL.txt`).
  `static/fonts/fraunces-page-*.woff2` ("Fraunces Page") are a modified version of it, fixed at one optical
  size so text keeps the same shape at every zoom. They are under the same licence.
- Word lists in `static/words/` (the 20,000 most used English and Czech words, for suggestions): taken from
  [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer, whose data is licensed
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The lists are shared under the same licence.
