# Lemmings PSP disc audit

This report covers the supplied UCES-00109 image, 450,887,680 bytes, SHA-256 `63cabfc2d054bb7158314f56232cb292536570b7cc6ead671141ca9dcbef3ccf`. Results and byte offsets are specific to this build.

Open **Finds** for 75 entries. The 47 additions to the original catalog include views and reports. The other 28 entries add context or inspection controls to existing items. Counts overlap the normal categories. The full catalog contains 1,338 rows, including original files, duplicates and decoded views.

## Where to look

| Search or filter | Evidence |
| --- | --- |
| Demo Splash | Promotional artwork announcing a spring 2006 release. In MainGame.bdl, follow bitmap descriptor SplashScreen1 through records 1355 and 1330 to image 1269. |
| DebugDot | Sprite descriptor 706 links to shape 903. The shape and texture 1266 share the scanner_point.tga source name. |
| Battery indicators | A tiled 32 × 72 RGBA sheet in BOOT.BIN at byte 2,628,096 contains four 32 × 18 charge states. The three shared executables contain identical bytes. |
| Game Sharing | Three embedded package inventories, four textures with distinct pixel data, three distinct mesh geometries, one loader sequence and an English comparison. |
| Game Sharing · English | 503 entries. Seventeen differ from the main English table and nine retail keys are absent. TEXT.Tax016 reads “Mary Poppins' land” in the shared build and “Mary Pop land” in retail. |
| Scene tracks | 24 main sequences plus the shared loader under Game Sharing. Together they contain 605 tracks and 3,943 keys. Egypt Idle2 has a name but zero tracks. |
| Font pages and sprite sheets | 808 character mappings on 11 pages, 38 rectangular regions on seven sprite sheets and a separate HUD table with 32,768 single-pixel entries. Inspect the latter in the object index. |
| Effects and skills | Five emitter definitions and four skill scripts from Emitters.xml and utilityscripts.txt. |
| Unlisted terrain | team040.paw has no AllLevels.txt entry. Its bytes exactly match team016.paw. |

## Candidates for unused content

Three movie filenames and three language filenames have no case-insensitive literal match in BOOT.BIN. They are review_splash.pmf, lemmings_startup.pmf, sonyLogo.pmf, Czech.xom, Polish.xom and Russian.xom. The **Bundle name cross-check** lists ten further descriptor names without a literal match in the executable or TXT, XML and CFG files. All 127 main bundle descriptors have graph references. Search the names to see related clips where the mapping is available.

The game can generate names, use IDs or load content conditionally. A string hit can also be incidental. Confirming use would require tracing gameplay, regional settings and Game Sharing paths. Even an unobserved asset could be reachable under different conditions.

## Inventory and duplicate checks

- The Files tab covers 214 ISO files and 217 ZIP files. All 220 ZIP local headers are accounted for, including three directory entries. The first 77,824 bytes cover the system and filesystem area. Between files, 26,461,660 bytes are zero. After the final file, 29,180 zero bytes precede a 32 KiB duplicate of data.zip content beginning at ISO offset 450,592,768.
- All 19 global.laf sections match other files exactly. All 29,434 PAW tiles have zero-filled tails. No tile coordinates repeat within a map. The 156 STE files end at their expected pixel boundaries.
- All 67 retail sound ranges leave 2,720 bytes of fill in SFX.sbr. The only fill values are 0x5F and 0xC5. Each shared bank has 32 populated samples matching retail by name, rate, size and sample bytes, plus 35 empty headers.
- Each Game Sharing package embeds a map and preview matching fun004, fun017 or team025. Decoded retail EBOOT.BIN matches BOOT.BIN byte for byte. The native and WebAssembly readers use the same revision of [pspdecrypt](https://github.com/John-K/pspdecrypt/tree/c156627db7634d395c380c0a9589130f603307fc).
- The object index covers 12,196 main records and 6,437 shared records in 47 archive instances, with 779 graph links. These totals count occurrences. The shared copies of Startup.bdl and BundleStrings.xom are byte-identical to their indexed originals and listed in each package inventory. Each index partitions its archive into a header and records, including untagged sections. The viewer validates record boundaries against the type table and tagged offsets.
- Game Sharing comparisons use expanded color data and dimensions for textures, local vertices and triangles for meshes, and decoded channels for animation. Distinct layouts, palettes, material bindings or other metadata can share the same visual preview. The object index retains the underlying records.

See [the PSP build analysis](TOOLCHAIN.md) for compiler evidence, embedded runtime versions and reproducible executable offsets.

## Scope and reproducibility

Run `npm run setup:share` once, then `npm run audit` and `npm test`. Build the [Pages reader](README.md#github-pages-build) before running the tests to also check all three decoded payloads against the native reader and the [reference hashes](test/share-wasm.test.js). The Pages browser check requires all 12 Game Sharing findings and the Loader scene. All game data comes from the original ISO at runtime.

Record coverage does not establish a complete interpretation of every field. The viewer exposes bytes for incompletely understood scene structures, materials, software modules and system update files. Keyframe plots connect stored values. Mesh views show local geometry. The separate [Scenes viewer](RENDERING.md#scene-reconstruction) reconstructs the hierarchy and estimates interpolation from stored tangents. No full PSP runtime or hardware comparison was performed. Unmarked data within executable code or proprietary structures may still contain additional resources.
