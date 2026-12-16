# Lemmings Asset Explorer

A local archive viewer for the European PSP release UCES-00109. It reads `game/Lemmings.ISO` directly and keeps decoded content in memory. The pixel landscape and header mascot are original interface illustrations. The asset previews come from the disc.

## Run

Use Node 22.12+ with npm and FFmpeg on PATH, including ATRAC3, ATRAC3+, H.264 and AAC support. The integration tests also use ffprobe.

```sh
npm ci
npm run dev
```

Open the Network URL printed by Vite on a trusted LAN. Devices with access can read and download the catalog and original files. The server has no authentication. To serve only on this computer, run `npx vite --host 127.0.0.1`.

`npm run build` bundles the interface. Use `npm run preview` to serve the build with the same disc middleware. The static files alone cannot read the ISO.

## Explore

- Press / or Cmd/Ctrl+K to search across categories. Bookmark assets to save them in the current browser.
- Open an item and use the arrow keys to move through results. Escape closes the viewer.
- Double-click a map or graphic to zoom, then drag to pan. Objects marks entrance, exit and trap coordinates. STE preview switches to the game's miniature, which can have a different crop from the terrain.
- Clips plays individual paper animation tracks. Pause to step through frames. Separate prop tracks and overlapping sprite layers can differ from the final game rendering.
- Models shows local mesh geometry as rotatable wireframes. It does not reconstruct the complete game scene, lighting or materials.
- Data includes language tables, configuration, scripts, bundle types and string tables. Files includes 214 ISO files and 217 ZIP members, including duplicate data and software components. Open a file to page through its bytes. ZIP offsets refer to local ZIP headers on the disc.
- The separate team040 map and editor sheet are in Graphics under Terrain. The 19 sections in global.laf are exact copies of files already present elsewhere on the disc.

## Verification

Run `npm test` with the original disc present. The suite reads the inventory, checks map and graphic decoding, validates animation links and mesh indices, and tests all audio and movie conversions. It checks stream timings with ffprobe. It does not compare the reconstructed scenes frame by frame with PSP hardware.

For the browser smoke test, run `npm run check -- http://localhost:5177/` with the live Vite URL and Google Chrome installed. Music is decoded to stereo PCM WAV for listening and export. The original ATRAC files remain available. Silent PMF files have no separate private audio stream on this disc.
