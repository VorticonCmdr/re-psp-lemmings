# Lemming behavior on PSP

The **Behavior** tab simulates groups on the 156 PAW levels in the European release UCES-00109. It reads the local ISO through the same Vite server as the archive. The simulation runs in JavaScript. No PSP code executes and no extracted game files are required.

Choose **Open in lab** in the inspector to compare the current run with a modified copy in the [simulation lab](LAB.md). The lab also accepts exported Behavior traces.

## Try a run

1. Open `#behavior/fun001` or choose **Simulate lemmings** in a level. The simulation pauses at the first landing. **First release** goes back to the moment the first lemming drops out. This is useful when that first fall is fatal.
2. On Fun 01, leave the first walker selected, press **Digger** once and choose **Follow**. Turn on the speaker for live sound effects. Press Play, use 8× speed or jump with **+10 s**. All ten should reach the exit.
3. Click a lemming or choose its number in the inspector. **Selected only** filters transitions. Click a transition to seek to its tick. The inspector shows the feet in PAW pixels, state, clip, permanent skills, drop distance, fuse or script progress as applicable.
4. Use **Collisions** for material regions, exits, traps, active blocker fields, script probes and foot positions. Zoom in and drag to pan. Turn off Follow for free panning.
5. The timeline replays accepted inputs. The step buttons move 20 ms. A new accepted action after rewinding replaces later commands. **Start** rewinds, **Reset** clears inputs. Changing mode or level also clears the run.
6. **Sandbox** disables automatic release and stock limits. Choose the arrow direction and click in empty space to drop up to 100 actors. Switch to **Select** to pick an existing one. **Nuke** stops releases and starts successive countdowns.

**Trace JSON** exports the command list, events through the playhead, actor snapshots, inventory, sound cues, and the shared terrain edits. Script traces retain original source lines, actual dispatch times and contact probes after the skill ends. Commands later than the current playhead remain in the file until the run branches. Times are milliseconds since the beginning of the simulation, including the entrance sequence. Terrain edits are half-open rectangles in PAW coordinates. Y increases downward. Script-local movement uses positive Y upward.

## Reproducing observations

These are predictions of the reconstruction. They are useful for comparing future builds with hardware captures.

| Level | Input | Result in this build |
| --- | --- | --- |
| Fun 01 | Digger on #01 at the first landing, 4,980 ms | Feet at (736, 222). The script stops at 34,620 ms on losing support. Last rescue at 65,220 ms. Ten saved, none lost. |
| Fun 02 | No input, then retry with Floater on #01 at 5,060 ms | The unassisted first walker splats at 19,140 ms. With Floater it opens the umbrella and reaches the exit. |
| Fun 09 | No input | At rate 99, releases are 280 ms apart. #01 turns at a wall and hits the mincer at 20,100 ms. |
| Fun 17 | Raise release to 99 at the first landing | Successive entrance X coordinates are 367, 563, 769, 975, 367. |

In an unattended run, **Mayhem 11, 15, 16, 24 and 27, Taxing 03 and Team 23** time out before the last release at the initial rate. Raising the rate to 99 at the first landing allows the full group out on each of these maps. This says nothing about whether they survive.

## Disc evidence

Addresses below are hexadecimal offsets relative to the code image in `PSP_GAME/SYSDIR/BOOT.BIN`. Add `0x80` for file offsets. [The disc reader](server/behavior.js) checks the loop instruction and reads the step, fuse, trigger sound IDs and flame samples from the executable. It reads the active numeric settings from `Common/commondata.txt` and resolves the explosion template from MainGame. [The simulation](shared/behavior.js) combines these with the level records, PAW occupancy mask and [utility interpreter](INTERPRETER.md).

| Offsets | Evidence used |
| --- | --- |
| `0x55fc–0x565c`, `0x18c340` | Common settings and landscape scale of 0.0489 world units per pixel. |
| `0x1ccb0–0x1cf74`, `0x1f0e4–0x1f128` | Intro delay, two seconds before the door opens, opening clip duration, and a separate origin for the level timer. |
| `0x1c158–0x1c194`, `0x1d0c8–0x1d118`, `0x1eea4–0x1ef48` | Counter preload, strict threshold, reset and increment, release adjustment between the level minimum and 99. |
| `0x1b914–0x1ba1c`, `0x217fc` | Entrances rotate in file order. Each new actor starts falling 1.5 units below its entrance. |
| `0x1d13c–0x1d1b4` | Actor pass, death animations, utility scripts, effects and level objects. The clock advances by 20 ms per iteration. |
| `0x1ddb8`, `0x21f2c`, `0x24bba0`, `0x24bf38` | Per-state updates and initialization tables. |
| `0x1eb90–0x1ee50`, `0x21e40–0x21ed8` | Skill dispatch, flags, duplicate rejection and switching between tools. |
| `0x1dde4–0x1e0b0`, `0x1f6cc–0x1f94c` | Walking, upward surface scan, downward support scan, turn and climb decisions. |
| `0x1e0b8–0x1e248`, `0x22218` | Fall origin, landing puff, splat threshold, umbrella threshold and reduced descent speed. |
| `0x1e250–0x1e458`, `0x1b1c0–0x1b420` | Four-column climbing probe five pixels up, overhang, crest, blocker range and release on loss of support. |
| `0x1b440–0x1b500`, `0x1cffc`, `0x22278` | 5,000 ms fuse, 50 ms group countdown spacing rounded up to the next update, and the subsequent Explode clip timer. |
| `0x1c73c`, `0x1c958–0x1c998`, `0x1e530–0x1e634` | Template loading, color threshold, material test and the blast offset 0.42 units above the feet. |
| `0x1b074`, `0x1e6a0`, `0x23d6c–0x23dd0`, `0x23e78–0x2411c` | Inclusive trigger boxes, first accepted contact, per-object sound cooldown and removal effects. |
| `0x2439c–0x24490`, `0x24ce4–0x24d98`, `0x2715b4`, `0x271670` | Flamejet extension from clip time at 24 samples per second, 29 stored values, mirrored with a factor of 1.6. |
| `0x24518–0x24630`, `0x24d9c–0x24dc0` | Triggered clip timeout and return to idle. |
| `0x271574`, `0x23ef8–0x23f3c` | Sixteen bank indices for the exit and trap types, with voice variants and a 200 ms sound gate. |
| `0x1ba34–0x1baa8`, `0x1dbfc` | End check includes groups consisting entirely of stationary blockers after release has stopped. |

### Movement and skill rules

The native states are 1 inactive, 2 walk, 3 fall, 4 climb, 5 float, 6 explode, 7 block, 8 Builder, 9 Basher, 10 Digger, 11 Miner and 12 shrug. The trace preserves the last motion state alongside the removal outcome. Climber, Floater, active utility and countdown are separate flags. A lemming can have both permanent abilities while digging with an active fuse.

Walking covers 0.033 units per tick. The step threshold is 0.75 units, about 15.34 pixels. Climbing advances by 0.02 units. Falling uses a constant downward step of 0.11 units, reduced to 0.065 under an umbrella. The umbrella opens after 5 units, about 102.25 pixels. An unassisted drop exceeding 10 units, about 204.50 pixels, is fatal. A blocker turns walkers entering the horizontal interval of ±0.5 units when their height relative to the blocker is between −0.49 and 1.19 units.

Release spacing in ticks is `14 + (99 - rate) × SpawnRateUnit`. The update loop loads the common setting of 2. Level text also contains a value of 5. The simulation follows the common setting. At rate 50 the resulting interval is 2,240 ms. The timer begins when opening finishes. Two further ticks account for the phase change and strict release threshold.

The four active utility programs run on the same mutable mask. A bridge can catch a different lemming and a cut can release a blocker. Rewinding rebuilds the mask from the untouched PAW and replays inputs. The two commented Builder implementations remain available in **Scripts**. The actor loop uses the released version. Each tick dispatches at most one due utility event plus the new cycle's first event. Closely spaced records can cross a wrap, including the final move after the 99% Digger event. The separate inspector can step through every source event.

The blast uses MainGame records `644 → 1359 → 1314 → 1223`. The 64 × 64 expanded image has 2,440 pixels above `0x08000000`, with one contiguous span per nonempty row. A nonzero material at the center suppresses the cut. For excavation, steel and directional checks follow the utility probe rules. See [level materials and object bounds](RENDERING.md).

Type 13 plays the drowning and splash sequence. Type 14 removes the actor without that sequence. The inspector calls the latter a liquid boundary based on its location. Mechanical traps can be busy while other actors pass. Spikes and moving flamejets can affect successive actors. The collision overlay uses the same dynamic flame bounds as the simulation.

### Fidelity and tests

The timing model comes from static analysis. Hardware or emulator traces are still needed to verify the exact first release, subpixel rounding at ledges, simultaneous blocker and tool contacts, animation phase, trap rearming and end conditions. The viewer estimates the render scale, uses simple colors for placed bricks, and approximates some death and prop tracks. The noose uses the first triggered clip and spikes share the mincer death art. Sound and animation variants use the actor number for repeatability. Browser audio is opt-in, plays at normal pitch, caps simultaneous voices and stays silent during seeks. The trace records simulated cues regardless of mute. The reconstruction covers level actors and their interactions, excluding PSP menus, camera control, scoring screens and the original replay file format.

Run `node --test test/behavior.test.js` for the targeted checks or `npm test` for the archive suite. With Vite running, `npm run check -- http://localhost:5177/` exercises the browser controls, sound request, timeline, trace download, sandbox, level switching and narrow layouts. Substitute the current server URL if the port differs.
