# Simulation lab

**Lab** runs two independent copies of the [PSP actor reconstruction](BEHAVIOR.md) on the same level. **A** is the pinned reference and **B** is the editable trial. Both use the same 20 ms clock. Each has its own terrain mask, actors, skill inventory and script interpreters. No experiment writes to the original ISO.

## First experiment

Open **Lab** and choose **One digger**. This starts Fun 01 at 35.50 seconds. The cyan marker shows the first walker in A. The green marker shows the same actor in B after a single Digger assignment. The shaft has removed 2,393 solid pixels relative to A.

1. Choose **Start**. Set **Pause on…** to **A / B difference** and play at 16×. The simulation tests every tick and stops at 4.98 seconds. A is walking while B starts digging.
2. Choose **Script operation** and resume. At 5.20 seconds the **Actor** tab shows the animation change and its line in `utilityscripts.txt`.
3. Choose **Terrain edit** and resume. The first cut occurs at 5.36 seconds. Inspect the material under the pointer with the view set to **Both**. Where occupancy differs, the readout shows both results.
4. Open **Inputs** and move the Digger assignment one tick earlier. The actor is still falling at 4.96 seconds, so the trial reports the skipped input. **Undo** restores the original schedule.
5. Choose the empty **Pause on…** option to play continuously. By 65.22 seconds the trial has saved all ten lemmings. These timings are results of the reconstruction, pending validation against a PSP recording.

## Starting points

Append a fragment to the running viewer URL. The level selector opens a fresh level run. Use **New** to clear the current experiment on the same level and mode.

| Fragment | Starting point |
| --- | --- |
| `#lab` or `#lab/fun001/dig` | One digger, with no assignments in A |
| `#lab/fun002/float` | The long fall. Compare the first splat in A with the open umbrella in B |
| `#lab/fun001/bridge` | Two builders. Release in A and the first commented draft in B |
| `#lab/fun009` | Unmodified Fun 09 with original entrance timing and skill inventory |
| `#lab/fun009/manual` | Empty Fun 09 with manual drops and unlimited skills |

**Open in lab** in the Behavior inspector copies the current playhead, selection and recorded commands into both runs. You can also import a Behavior trace. The lab reconstructs it from the commands and current ISO data. A URL ending in `/trial` refers to an in-memory handoff. Save or export the experiment to reopen it later.

## Controls

- **Both** shows the terrain and group in B with a cyan overlay for the selected actor in A. Choose **A** or **B** to view that run alone. Select a lemming in the view or by number. **Paths** shows up to 30 seconds of movement sampled at 100 ms intervals. **Follow** tracks the selected actor. Disable it to pan by dragging while zoomed.
- **Compare runs** shows positions, outcomes and input counts at the current time. Added and removed pixels are the differences between the final bitmasks at this tick. Repeated edits to the same pixel count only once. **Pin B as A** copies the entire trial schedule and settings into A. **Restore A** in Inputs replaces B with the pinned plan. Both operations support undo and redo.
- **Level run** keeps automatic spawning and stock limits. **Manual drops** lets you choose facing and drop up to 100 lemmings in empty space. Drops, skills, release changes and the group countdown are timed commands. Manual actor numbers follow drop order. Inserting a drop earlier can change which actor a later command targets.
- **Add** and **Cut** let you drag a rectangle of solid or empty pixels in the trial. A click changes one pixel. These research tools bypass material protection and leave the underlying material rectangles intact. **Collisions** shows the original regions, trap and exit boxes, blocker fields and active script probes.
- **Inputs** lists the scheduled commands. Use the orange timeline markers or the time in the list to jump. Move an input in 20 ms steps or edit its time in milliseconds and press Enter. Times snap to the nearest tick. Later inputs remain in the schedule. The list reports skipped commands as the playhead passes them. Undo and redo retain up to 100 changes in this session.
- **Physics** edits trial settings. Press Enter or leave the field to replay from the beginning with that value. You can vary movement speeds, gravity, air resistance, the step and fall thresholds, fuse duration and four script speeds. Values for A appear next to each field. **ISO values** resets the overrides and selects the released Builder. Both commented Builder variants are [documented drafts](INTERPRETER.md).
- **Actor** shows the motion clip, position, direction, abilities, countdown and recent utility operations for either run. Choose an operation to jump to its tick. **Events** lists the last 120 transitions up to the playhead, filtered by actor or group.
- **Pause on…** can stop on the selected actor's next transition or utility operation, any terrain edit, input, rescue or loss in B. **A / B difference** checks the selected actor's position, direction, state, removal outcome, permanent abilities and fuse deadline. Rewind to Start to find the first differing tick. A finished run holds its last state while the other continues.
- Outside form fields, left and right step 20 ms. Hold Shift to step a second. Space plays or pauses outside buttons and fields. Playback is silent in Lab. Use **Behavior** for the original sound cues.

## Saving and reproducibility

**Save** stores a named copy in browser storage for this origin. **Library** reopens or deletes copies. Changing level, example or mode replaces unsaved work. Use **Export experiment JSON** to move an experiment between browsers. Import on another instance of the viewer with the same disc. Files contain inputs and parameters, without game assets.

The format identifier is `UCES-00109/lab/1`. The top level includes the level code, manual-mode flag, selected actor, playhead in milliseconds and name. Each of `reference` and `trial` contains a Builder version, numeric overrides and time-ordered commands. Terrain rectangles use half-open PAW coordinates. Same-tick inputs retain file order. The loader checks supported commands, bounds, parameter ranges, timeline limits and file sizes. The JSON omits undo history, presentation settings and derived simulation state.

The lab is a comparison tool for the current model. A and B share the reconstruction's uncertainties, including edge rounding and trap rearming. Matching runs demonstrate repeatability within this implementation. See [the executable evidence and fidelity notes](BEHAVIOR.md) for what has been verified.

Run `node --test test/behavior.test.js` for the targeted tests or `npm test` for the full suite. With Vite running, `npm run check -- http://localhost:5177/` checks browser playback, the overlay, breakpoints, input editing, drawing, persistence and responsive layout. Use the current server port.
