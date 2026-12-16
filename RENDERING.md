# Meshes and level layers

These notes refer to UCES-00109. All assets come from the supplied ISO. The viewer keeps the disc read-only. Scene layouts live in the current browser, keyed by game serial and level code.

## Using the viewer

In **Models**, search by object name, shader name or bundle. Drag the model to orbit, use **Rotate** for a turntable, and compare the original surface with vertex colors or studio lighting. **Wireframe** works with any surface. **View texture** opens the linked image when one is present. Select a destination, choose **Place on level**, then click the level to place a projection at the current angle.

In **Levels**, choose any clip or model in the object picker to start placement. **Place object** repeats the current selection. Drag the center of a placement, or select it in the second menu and edit its coordinates. You can resize, mirror, duplicate or delete a placement. Clips have an automatic playback mode and a fixed frame slider. Models have a horizontal orbit slider. Custom objects are visual annotations. They leave the terrain, original object records and script simulation unchanged.

**Scene PNG** captures the full terrain, visible art and active metadata layers at native resolution. Zoom, pan, selection handles and interface pins are excluded. **Layout JSON** includes the original points, reconstructed bounds, level settings, material records and custom placements. The plain terrain PNG and original bytes remain separate downloads.

## Mesh reconstruction

The catalog follows archive record IDs from an XShape or XSkinShape to XInterleavedGeoSet and XSimpleShader. A shader with an image layer references an XOglTextureMap, which references an XImage. Game Sharing images are matched to the catalog by dimensions and decoded pixel content. The [archive audit](AUDIT.md) describes how repeated Game Sharing geometry is counted.

| Surface | Main bundles | Additional Game Sharing | Total |
| --- | ---: | ---: | ---: |
| Image and UVs | 140 | 3 | 143 |
| Vertex color only | 103 | 0 | 103 |
| Total | 243 | 3 | 246 |

The decoder reads position, UV and color offsets from the vertex layout. Packed 16-bit positions use per-axis scales. The color stream uses four 4-bit channels or four 8-bit channels. Absent colors default to opaque white. The primitive field at byte 27 distinguishes strips from independent triangles. The viewer skips degenerate connector triangles and reverses the winding of alternating strip faces.

The browser renders orthographic projections with depth testing, interpolated UVs and vertex RGBA, repeated image sampling, and approximate back-to-front transparency. Display images are already flipped vertically, so UV sampling reverses the image row. The viewer normalizes individual meshes for inspection. Studio light is synthetic. The skinned flag is static. Full scene transforms, skeletal animation, PSP blending, texture filtering, lighting and gameplay effects have not been reproduced or compared frame by frame on hardware.

## Level layers

Coordinates are full PAW pixels from the top left. The cropped STE miniature has its own coordinate system and hides these layers.

| Layer | Interpretation |
| --- | --- |
| Original art | Theme-specific entrance and exit clips plus idle trap clips at their AllLevels.txt anchors. Play clips loops the animations for inspection. |
| Materials | Green marks ordinary solid terrain. Blue marks steel. Gold arrows indicate the allowed horizontal excavation direction. The pointer reports the material under the cursor. |
| Hazards | Red marks trap bounds, including rectangular liquids. Cyan marks exit bounds. Small circles mark point anchors. |
| Camera | Purple dashed lines mark CameraMinX and CameraMaxX. A crosshair marks the first two CamThroughLand coordinates. |

The fill is clipped to opaque PAW pixels. Outlines show the full material rectangles, including portions in air. The 363 material definitions use inclusive bounds and first-match priority. The inverted range in tri023 remains empty. One-way rules apply to directional excavation. Digger ignores the horizontal restriction. Steel can stop a skill at a check after a cut has already started. See [the interpreter notes](INTERPRETER.md) for the distinction between material classification and the actual sequence of events.

Across 156 levels the viewer reads 178 entrances, 160 exits and 250 traps. Of the traps, 133 reference point objects. Types 13 and 14 supply 117 liquid rectangles. They share the Liquid initialization path and have no corresponding named idle clip in the trap table. The viewer draws the rectangles with their original type IDs when Hazards is enabled.

### Evidence and limits

Addresses below are code-relative in BOOT.BIN. Add 0x80 for file offsets.

- The switch at 0x24ea8 uses the table at 0x24c3c8. The name table at 0x271538 starts with type 2. Type 1 denotes the exit. Types 10 and 15 use Spikes, and 11 and 16 use Flamejet. The latter member of each pair is mirrored in the preview.
- The initialization code at 0x24ef8–0x25758 supplies local interaction bounds. The viewer converts X and Y using approximately 0.0489 world units per pixel and reverses the vertical axis. Flamejet has zero horizontal extent and appears as a line. These are estimated initial bounds. Activation, actor size, state changes and timing can affect collisions during play.
- The scale vectors at 0x25908–0x25974 and their use at 0x257dc–0x25810 inform the estimated clip projection. The viewer uses 1.3 for exits and 1.61 for other objects, divided by 128 and by the world units per pixel. Clip alignment, orientation and compositing are reconstructions. The level view does not simulate trap actions or draw a complete 3D background.

Try **Fun 09** for three Mincers and a liquid area. **Fun 11** shows steel and a leftward excavation restriction together.
