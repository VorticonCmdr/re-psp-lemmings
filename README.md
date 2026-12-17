# Lemmings Asset Explorer

**[Open Lemmings Asset Explorer ↗](https://www.decompile.tools/re-psp-lemmings/)**

Explore the European PSP release of *Lemmings* (2006, **UCES-00109**) from your own uncompressed ISO. Browse 156 levels, inspect textures and 3D scenes, listen to music and effects, or compare the original skill scripts in the simulation lab. The [disc audit](AUDIT.md) and [toolchain notes](TOOLCHAIN.md) document what the files reveal about the game.

## Open in your browser

1. Visit the [GitHub Pages viewer](https://www.decompile.tools/re-psp-lemmings/) in a recent desktop browser with service workers enabled. The 3D scene explorer also requires WebGL 2.
2. Drag your ISO onto the page or select **Choose ISO**. No extraction or installation is required.
3. Start with **Levels → Just dig!** to inspect terrain and collision layers, or [open the lab](https://www.decompile.tools/re-psp-lemmings/#lab) to compare two runs.

**The ISO stays on your device.** A worker reads the selected file in memory. A service worker routes asset requests back to that tab. Reloading asks you to select the file again. Neither the repository nor the deployment includes the ISO or extracted game assets. The header mascot and pixel landscape are original interface illustrations.

Choose [**Finds**](https://www.decompile.tools/re-psp-lemmings/#finds) and set **All findings → Game Sharing** to see all 12 entries. Open any of the three inventories to inspect its embedded resources and jump to the matching level. The remaining entries include four textures, three meshes, the loader animation and the shared English text comparison. Try [**Scenes → Loader**](https://www.decompile.tools/re-psp-lemmings/#scenes/Loader) to see the animated loading bar.

The browser loads a 48 KiB WebAssembly reader when you open the disc. It checks the three Game Sharing DAT files against known SHA-256 values before decoding the embedded resources. No PSP program runs. The separate media decoder downloads on demand (about 31 MiB for music and movie support).

## Run

For the local server, place your disc image at `game/Lemmings.ISO` in the checkout. Use Node 22.12+ with npm and FFmpeg on PATH, including ATRAC3, ATRAC3+, H.264 and AAC support. The integration tests also use ffprobe.

```sh
npm ci
npm run setup:share
npm run dev
```

For the full inventory, `npm run setup:share` builds an optional helper with Git, a C compiler and a C++17 compiler. The build downloads [pspdecrypt at the pinned revision](https://github.com/John-K/pspdecrypt/tree/c156627db7634d395c380c0a9589130f603307fc). You can also supply a local checkout with `npm run setup:share -- /path/to/pspdecrypt`. The helper stays in the ignored `.local/` directory. It reads PSP payloads in memory without executing game code. Restart Vite after installation. Without it, the three original DAT files remain available in Files and the 12 Game Sharing findings are omitted.

Open the Network URL printed by Vite on a trusted LAN. Devices with access can read and download the catalog and original files. The server has no authentication. To serve only on this computer, run `npx vite --host 127.0.0.1`.

`npm run build` bundles the local interface in `dist/`. Use `npm run preview` to serve that build with the same disc middleware.

## GitHub Pages build

The [deployment workflow](.github/workflows/pages.yml) publishes only `dist-pages/` on pushes to `main`. The build uses Node, Git, tar and Zig 0.14.1. It runs without a disc or native FFmpeg. The example installs Zig into the ignored `.local/` directory. Skip the pip command if Zig 0.14.1 is already on your PATH.

```sh
npm ci
python3 -m pip install --only-binary=:all: --no-deps --target .local/wasm-toolchain ziglang==0.14.1
npm run setup:share:wasm
npm run build:pages
npm run preview:pages -- --host 127.0.0.1 --port 4187
```

Open [the static preview](http://127.0.0.1:4187/re-psp-lemmings/). The service worker requires HTTPS or a loopback address. For a fork, set the project path in [pages.config.js](pages.config.js) and select **GitHub Actions** as the Pages source.

The WebAssembly and native readers use the same [C++ adapter](scripts/share-reader.cpp), pinned pspdecrypt revision and [package parser](server/share-packages.js). To build from a local checkout, use `npm run setup:share:wasm -- /path/to/pspdecrypt`. The **Game Sharing reader source** download on the opening screen includes the adapter, upstream source files, license and build script. To rebuild the module from that archive, unpack it and run `node build-share-wasm.mjs` inside `share-reader/` with Zig 0.14.1 on PATH.

The static build uses [@ffmpeg/core 0.12.10](https://www.npmjs.com/package/@ffmpeg/core/v/0.12.10) ([GPL-2.0-or-later](https://www.gnu.org/licenses/old-licenses/gpl-2.0.html), [source and build instructions](https://github.com/ffmpegwasm/ffmpeg.wasm)) for browser media conversion.

## Explore

- Open **Finds** or append `#finds` to the server URL for the [disc audit](AUDIT.md). Filter by evidence type. Search works with source names, descriptor aliases, glyphs and Unicode codes such as `U+0065`.
- Under **Data**, expand **Object index and original bytes** in a bundle, language table, sound bank or shared package inventory. Filter by type, select an object and follow links. Record 0 covers the header and string table. Record offsets are relative to the selected archive.
- In **Graphics**, switch to **Ignore alpha** or **Alpha mask** to examine transparent areas. Font and sprite sheets include individual PNG crops. **Clips** can isolate one part at a time. Scene tracks have separate keyframe plots and text exports.
- Press / or Cmd/Ctrl+K to search across categories. Bookmark assets to save them in the current browser.
- Open an item and use the arrow keys to move through results. Escape closes the viewer.
- Double-click a map or graphic to zoom, then drag to pan. Objects marks entrance, exit and trap coordinates. STE preview switches to the game's miniature, which can have a different crop from the terrain.
- Clips plays individual paper animation tracks. Pause to step through frames. Separate prop tracks and overlapping sprite layers can differ from the final game rendering.
- **Models** renders the original image textures and vertex colors. Drag to orbit, compare surface modes, inspect the linked texture or place a model on a level.
- In **Levels**, toggle original art, materials, hazards and camera metadata. Add clips and models, then export a scene PNG or layout JSON. See [meshes and level layers](RENDERING.md) for the controls, evidence and reconstruction limits.
- Data includes language tables, configuration, scripts, bundle types and string tables. Files includes 214 ISO files and 217 ZIP members, including duplicate data and software components. Open a file to page through its bytes. ZIP offsets refer to local ZIP headers on the disc.
- The separate team040 map and editor sheet are in Graphics under Terrain. The 19 sections in global.laf are exact copies of files already present elsewhere on the disc.

## Simulation lab

Open **Lab** or append `#lab` to the server URL to compare two runs on the same ISO level. The first example shows how assigning a single Digger changes Fun 01. Choose **Start**, set **Pause on…** to **A / B difference** and press Play to catch the first differing tick.

Edit timed inputs, draw terrain, change physics or try either earlier Builder draft. **Open in lab** brings an existing Behavior run into the comparison. Save experiments locally or exchange JSON files. See [the simulation lab guide](LAB.md) for examples and controls.

## Lemming behavior

Open **Behavior** or choose **Simulate lemmings** in a level. Try `#behavior/fun001`, assign **Digger** to the first walker at the opening pause, then press **Follow** and Play. All ten can reach the exit. The speaker enables original disc sound effects.

Run all eight skills against shared terrain, inspect individual actors, step through collisions and export a JSON trace. **Sandbox** allows manual drops with unlimited skills. See [the behavior reconstruction](BEHAVIOR.md) for experiments, executable offsets, tests and fidelity limits.

## Scene explorer

Open **Scenes** in a WebGL 2 browser, or use **View 3D background** from any of the 156 cataloged levels. Try `#scenes/Crystal` for moving water and fog, `#scenes/Roman/fun009` for a level composite, `#scenes/Permanent` for the skinned flag, or `#scenes/Loader` for the Game Sharing loading bar.

Choose **INTRO** to follow the recorded camera and target, or **Free orbit** to look behind the scenery. Click an object or select an animated node, then expand its keys to seek. **Solo** isolates a branch and **Frame** moves the camera to it. **Show all** restores hidden nodes. Use **Graph JSON** for the source hierarchy, transforms, bindings and tracks. See [scene reconstruction](RENDERING.md#scene-reconstruction) for the evidence and limits.

## Script inspector

Open **Scripts** or append `#scripts/compare` to the server URL for the three Builder versions together. Direct views include `#scripts/builder`, `#scripts/builder-1`, `#scripts/builder-2`, `#scripts/basher`, `#scripts/miner` and `#scripts/digger`. You can also launch the inspector from each skill in Data.

The inspector reads Team17’s utility command format from `Common/utilityscripts.txt` inside data.zip. It runs the [reconstructed utility interpreter](INTERPRETER.md) and retains the original line numbers, source spelling and comments. The file contains no Lua code. Two Builder blocks are disabled on disc. Their labels follow file order, with no claim about development chronology. The parser removes one layer of comments for playback so doubly commented commands stay disabled.

| Version | First line | Events | Brick placed | Movement |
| --- | ---: | ---: | ---: | --- |
| Builder release | 238 | 5 | 50% | 7, 3.501 at 100% |
| Builder draft 1 | 197 | 4 | 1% | 7, 3.5 at 0% |
| Builder draft 2 | 217 | 3 | 50% | 7, 3.5 at 100% |

To run on one of the 156 original maps, open a level and choose **Run scripts on this level**, or choose **Terrain → ISO level** in Scripts. Try `#scripts/digger/fun001` for the first entrance of “Just dig!” or `#scripts/basher/fun011/438/440/right` for a one-way wall. Click the overview to place the lemming, or enter X and Y in level pixels and press **Set start**. The address records the level, start and facing. The skill inspector allows experiments regardless of the level’s inventory.

Use **Cycle** to jump to a later pass with accumulated terrain, movement and brick counts. **Continue across cycles** runs up to 13 cycles on test ground so the second Builder draft can reach its final check. On ISO terrain, excavation can continue across the map until a check stops it. **Restart** clears the run and restores the original terrain. Enable **Sound** for the selected Builder’s last three brick warnings. Try **Wall ahead** or **Short ground** to investigate stops. **Assume pass** and **Fail first hotspot** override the terrain probes for comparison.

Use the frame buttons to inspect a pose or the event buttons to catch commands closer together than one frame. Select a trace row, source line, comparison cell or timeline mark to seek. Select a preview to focus its trace. **Trace JSON** includes previous cycles, terrain edits, check results, commands and cues. **Script** downloads the selected section. **Edit** opens a temporary copy. **Apply & run** validates it and starts at cycle one. Restore the original or leave Scripts to discard edits. The ISO stays read-only.

For an elapsed-time experiment, run `npm run --silent interpret -- digger 20000 60 fun001`. See [the reconstruction notes](INTERPRETER.md) for the update loop, binary evidence and limits of the test terrain.

## Original PSP build

See [Language, compiler and version evidence](TOOLCHAIN.md) for the C++ game code, SN Systems SNC attribution, Lua 5.0.1 and the limits of version identification. Run `npm run toolchain` to check the original executables.

## Verification

Run `npm run audit` with the helper installed to verify disc gaps, archive inventories, terrain padding, sound-bank coverage, and the executable comparison.

Run `npm test` with the original disc present. With both readers built, it compares all three decoded payloads byte for byte. The suite reads the inventory, checks map and graphic decoding, validates level objects and animation links, renders every mesh, and tests all audio and movie conversions. It checks stream timings with ffprobe. It does not compare the reconstructed scenes frame by frame with PSP hardware.

With Google Chrome installed, run `npm run check -- http://localhost:5177/` using the live Vite URL. For the static build, start the Pages preview above and run `npm run check:pages` in another terminal. It opens `game/Lemmings.ISO` through the file picker, verifies that the service worker handles disc reads, then exercises the same viewer and lab controls.

Music is decoded to stereo PCM WAV for listening and export. The original ATRAC files remain available. Silent PMF files have no separate private audio stream on this disc.
