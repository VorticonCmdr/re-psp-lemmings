# PSP utility script interpreter

The game uses a small command language for the four skills in `Common/utilityscripts.txt`. The interpreter in [shared/utility.js](shared/utility.js) reads that text and `Common/commondata.txt` from the supplied ISO. It executes all six blocks, including the two disabled Builders when selected. The [Lua library evidence](TOOLCHAIN.md) is separate. This file is parsed by the game’s own utility manager.

## Reproduce a run

Open **Scripts → Builder → Compare all**. With **Test ground** selected, jump to cycle 12 at 70%. The release stops there. Draft 1 stops at 100% and Draft 2 stops at the start of cycle 13. Each places twelve bricks. The release ends at (84, 42.012) facing right. Both drafts end at (84, 42). The extra 0.012 comes from twelve increments of 3.501 instead of 3.5. At its final check the release commits the event’s graphic offset and skips the 100% move.

For an excavation example, select **Basher → Short ground**. The first stroke removes terrain. The 30% check finds empty space ahead, commits the 10.2 offset and stops at X = 27.2. **Fail first hotspot** instead stops at 1%, after one cut and before any particle effect can run.

The browser seeks by event phase. This makes every command reachable regardless of the display refresh rate. The 13-cycle window on test ground is a viewer choice. ISO maps use a longer limit for excavators based on the width or height and the original movement per cycle. The command-line runner uses elapsed milliseconds and a specified update rate. For example, run these from the project directory with the ISO in place.

```sh
npm run --silent interpret -- builder 20000 60
npm run --silent interpret -- builder-2 20000 30
npm run --silent interpret -- digger 20000 60 fun001
npm run --silent interpret -- basher 5000 60 fun011 438 440 right
```

The arguments are the skill identifier (`builder`, `builder-1`, `builder-2`, `basher`, `digger` or `miner`), simulated milliseconds and updates per second. Defaults are Builder, 20,000 ms and 60 Hz. Optionally append a level code to use its first entrance, then X and Y to replace the start, then left or right to set facing. The JSON includes the scheduled thresholds, actual dispatch times in `state.trace[].ms`, probes, terrain edits, positions and cues. These are simulated measurements. A run can stop before its requested duration.

For programmatic use, construct `new UtilityInterpreter(program, options)` with a parsed block. Use `update(ms)` with monotonic time since assignment, or `step()` and `nextCycle()` for manual event dispatch. `seek(cycle, phase)` reconstructs a one-based cycle at phase 0–1. All return live state. Call `reset()` before starting another elapsed-time run. Options include `facing` (left or right), `frames`, `fps`, `mode` (terrain, gap, wall, pass or fail) and `base` (solid rectangles in raster coordinates). Each rectangle is [left, top, right, bottom] with right and bottom excluded.

## ISO terrain and collisions

Open a map in **Levels** and select **Run scripts on this level**, or choose **ISO level** in the script inspector. The inspector loads the level’s original PAW bytes from the ISO on demand. A run starts on the first exposed solid surface below the selected entrance. This is a placement shortcut. **Snap to ground** moves a click to the nearest exposed surface in the same column. **Set start** accepts exact coordinates, including points in midair or inside terrain. A rejection at assignment leaves the command trace empty.

The map, entry and facing are encoded in the URL. These experiments show different results on this disc.

| Inspector route | Reconstructed behavior |
| --- | --- |
| `#scripts/digger/fun001` | Starts at (736, 222), makes 40 cuts and loses support at (736, 342) after 20 cycles. |
| `#scripts/digger/fun011` | Steel blocks assignment at (327, 441). |
| `#scripts/basher/fun011/438/440/right` | The first contact is in a type 2 region. Rightward excavation is blocked. |
| `#scripts/basher/fun024/730/169/right` | Rightward excavation is allowed in a type 3 region. |

[The terrain decoder](shared/terrain.js) reads each 10,240-byte tile record as two little-endian tile coordinates, 64 × 64 RGB5551 pixels and padding. It keeps the full tile extents, even where the STE preview is narrower. Bit 15 supplies the initial solid mask. On this ISO all nonzero terrain pixels have that bit set. Every check queries edits newest first, then the unchanged bitmask. The close-up and overview use the same cuts and brick footprints. Rewind reconstructs the edits without changing the map. The tests compare the rendered bytes for every listed PAW against the archive’s independent image decoder.

`AllLevels.txt` contains 363 material rectangles, including four lines without a comma after the type. The original order matters. The first rectangle containing the first solid hotspot pixel supplies its material. Type 1 blocks excavation. Type 2 permits leftward excavation and type 3 permits rightward excavation. Digger ignores the horizontal restriction. The inverted Y range in tri023 is preserved and matches no points. These are check-time rules. The dispatcher can cut before it checks for a stop. The viewer does not unconditionally clip every cut to steel boundaries.

For programmatic use, pass `map` from `decodeTerrain(bytes, level)` and `start: [x, y]` to the interpreter. Level positions, contact and support use raster coordinates with positive Y down. Commands retain their relative X and positive-up Y values. Trace rows include absolute `mapPosition`. Add the level start to both corners of a relative edit or check rectangle to obtain map pixels. The selected theme supplies the brick and particle clips.

## Evidence from the supplied disc

Offsets below are relative to the start of the ELF code image in `PSP_GAME/SYSDIR/BOOT.BIN`. Add 0x80 for file offsets in this build. The native source path includes `UtilityScriptManager.cpp`. These observations come from static inspection of the MIPS code. No executable code from the disc runs in the viewer.

| Offset | Observed behavior |
| --- | --- |
| 0x55fc–0x565c, 0xc8c8–0xc8f8 | Skill speed multipliers come from BurrowSpeed (0.7), DigSpeed (1.35), PickSpeed (1.03) and BuildSpeed (1.4). |
| 0xb9e0–0xc898 | Skill names, command keys, flags and event fields. An event record has a stride of 44 bytes. The event Anim handler copies the first event’s animation to the skill descriptor at 0xbddc–0xbe94. This supplies Dig1 despite the commented-out header. |
| 0x9fd4–0xa020, 0x9db4–0x9ed8 | Multiply the event time by 100 in single precision and truncate. Convert that percentage to milliseconds using animation duration minus 0.25 seconds. Digger’s 0.291 and 0.791 become 29% and 79%. |
| 0x973c–0x99ac | Scale elapsed milliseconds by skill speed, truncate and compare with the current threshold. Dispatch at most one due record per update. When elapsed time exceeds the cycle duration, recheck continuation and dispatch a zero-time record on restart. |
| 0xca68–0xce10 | The dispatcher handles movement before terrain removal. Cuts use the moved position even though the file’s example mentions a start position. X follows facing. Movement Y points up. Region Y points down. Both endpoints are included. |
| 0x53b8–0x54c0, 0xa630–0xa6a4, 0x204a8 | Width is four times BuildingBlockSize and height is one unit of that setting, giving 16 × 4 script pixels. Placement subtracts a small Y epsilon and offsets leftward placements by one brick width. |
| 0xce50–0xcf68 | Increment the brick counter. From ten onward, request EffectSoundChink and sound 0x14 (entry 20, CHINK). Brick twelve switches to BuildEnd and restarts the time base. |
| 0xcf6c–0xd168 | CHECK_BRICK tests for exactly twelve and clears the counter. On exit, apply the event offset with signed X. A failed hotspot after building also reverses direction. |
| 0xd170–0xd4d8 | Particle dispatch, a diagnostic for SoundFX, animation change and cursor advancement follow the operation. An early return skips these fields. The six programs have no SoundFX command. The brick warning is native behavior. |
| 0xa37c, 0xb2a8, 0xb428, 0xd510, 0x215fc | Assignment, continuation and explicit checks use landscape and actor queries. The position helper can include the event offset. Builder uses HitLand, while excavators check for remaining material and support. |
| 0x18c334–0x18c340, 0x18cf50–0x18d048 | The initial landscape scale is 0.0489 units per pixel. The landscape keeps scale factors and reciprocals. |
| 0x18c814–0x18ca24 | Terrain writes check map bounds. The collision query can skip uniform blocks or test individual bits within a 32 × 16 block. |
| 0xd6c4–0xd770, 0x1f980–0x1fa0c, 0xb428–0xb574 | Search top to bottom and left to right, then test the first occupied pixel against inclusive material bounds and apply direction and skill exceptions. |
| 0xd774–0xd7c8, 0x1f7bc–0x1f94c | Scan down from one pixel above the position using the absolute gravity setting and an extra end pixel. At integral positions and the disc setting of −0.11, the scan covers rows −1 through +3. |

## Reconstruction limits

Test ground remains a synthetic alternative textured from Fun 01. ISO level mode uses original pixels, a reconstructed occupancy mask and the original material definitions. The approximation assumes empty space beyond the mapped edges and uses script pixels for placement, so floating-point rounding near boundaries can differ from the PSP. The native renderer’s bitmask generation and edge modes have not been compared against memory on running hardware. The standalone Scripts inspector focuses on one skill at a time and ends the trace when the skill exits. The [Behavior tab](BEHAVIOR.md) runs the released programs within a group of actors at 50 Hz. It shares terrain writes, checks blockers and traps, and continues through subsequent movement states.

The viewer uses original disc clips. Pose alignment, particle placement and the mapping of clip length to elapsed time are approximations. The CLI uses frame count divided by frame rate as its animation duration input. The browser keeps all three Builders on the same phase for comparison, including the BuildEnd transition. Timing and physics have not been compared frame by frame on PSP hardware.

The editor accepts the commands and clip names used by these skills. It requires a single block with a matching event count, ordered distinct percentages from 0 to 100, matching region counts and bounded coordinates. It rejects SoundFX and unknown assets. The game has a numbered particle variant path that these scripts never request. Edited copies use their own line numbers and are marked in trace exports. Draft editing removes one outer comment layer and preserves disabled inner lines.
