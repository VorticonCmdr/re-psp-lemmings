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

The browser renders orthographic projections with depth testing, interpolated UVs and vertex RGBA, repeated image sampling, and approximate back-to-front transparency. Display images are already flipped vertically, so UV sampling reverses the image row. The viewer normalizes individual meshes for inspection. Studio light is synthetic. The standalone Models viewer displays the flag in its bind pose. Scenes applies the hierarchy and animated skin described below.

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
- The scale vectors at 0x25908–0x25974 and their use at 0x257dc–0x25810 inform the estimated clip projection. The viewer uses 1.3 for exits and 1.61 for other objects, divided by 128 and by the world units per pixel. Clip alignment, orientation and compositing are reconstructions. Use View 3D background to compare this level with the animated scene. Neither view simulates trap actions.

Try **Fun 09** for three Mincers and a liquid area. **Fun 11** shows steel and a leftward excavation restriction together.

## Scene reconstruction

**Scenes** loads Three.js on demand and uses WebGL 2. Geometry, material records, images, node names, transforms and keyframes are read from the ISO. The viewer composes the hierarchy in the bundle's own coordinate system. It keeps the original scale and placement of individual meshes.

| Source | Scenes | Nodes | Sequences | Channels | Keys |
| --- | ---: | ---: | ---: | ---: | ---: |
| Main bundles | 16 | 1,225 | 24 | 603 | 3,939 |
| Additional Game Sharing loader | 1 | 16 | 1 | 2 | 4 |
| Total with the optional helper | 17 | 1,241 | 25 | 605 | 3,943 |

The six backgrounds are Crystal, Earth, Egypt, FrontEnd, Hell and Roman. The others include interface components, success effects, the flag and the loading bar. MenuLetters and the two regional front-end layouts contain locators without meshes. Green dots show their positions. Several menus occupy the same space in each layout. Select a menu group and choose **Solo** to separate it. Letter groups retain the geometry or locator in the file. The runtime's text substitution is outside the reconstruction.

### Following the records

1. In a bundle, follow XMeshDescriptor to its XGraphSet and XInteriorNode root. The graph set also references the XAnimClipLibrary records used by that scene. IDs are local to the bundle. For example, Crystal's Background descriptor 108 leads to graph 121, root 203 and library 1.
2. Walk child lists in serialization order. Groups reference a transform or use identity. XBinModifier has two extra header bytes. XSkin has a separate skeleton root. The original matrix stores three basis vectors followed by translation. The viewer multiplies parent and child transforms in order.
3. For each shape, resolve the shader and geometry independently. Loader uses five shapes with three distinct geometries. Two instances override shared UVs or texture bindings. The loader graph uses the first Game Sharing package as its representative. Other shared copies of retail scenes are omitted.
4. Match animation targets to their node paths. A unique path suffix resolves nested joints and the scrolling cloud material. The JSON export includes source IDs, transform data, material references and keys. Catalog asset IDs link to the current viewer session.

### Motion and cameras

- The viewer uses stored matrices for unanimated nodes. For animated transforms, it starts with the stored translation, rotation in radians and scale. The Euler composition is ZYX, with the joint orientation applied before the animated rotation. Across the supplied transforms, the largest absolute difference from a stored matrix component is below 0.031.
- Attributes 2, 3 and 4 drive translation, rotation and scale. Attribute 1 on ScrollingClouds is interpreted as UV offset. The viewer treats the first four values of a key as incoming and outgoing tangent vectors and the final two as time and value. Cubic Hermite interpolation estimates the motion between stored keys. At 21 pairs of coincident timestamps, the later key takes effect immediately, allowing fog, clouds and water to wrap.
- **All idle tracks** loops the idle sequences concurrently, each at its own duration within the combined preview. This is a viewing convention. The sequence picker also exposes the individual clips and stored pose. Keys beyond the declared clip duration remain in the graph export.
- The six INTRO sequences animate CAMPOS and TARGPOS. With the scene camera selected, INTRO follows those paths. Other sequences use the final INTRO camera. The front-end camera returns to its starting point after 30 seconds. BLENDCONTROL is retained as a channel. Its runtime compositing behavior is unknown.
- The flag uses five joint transforms, five inverse bind matrices and five vertex weights from the interleaved geometry. Skinning sums the transformed contributions in local space. The tests verify normalized weights, actual deformation and repeatable seeking.

### Visual limits

The viewport uses a 480 × 272 aspect ratio and an adjustable vertical field of view, initially 45°. The field of view, horizontal parallax and level crop are estimates. The terrain is a separate foreground layer with original entrance, exit and point-trap art. It follows the pan slider and hides during free orbit. Local editor placements stay in the level editor.

Color comes from the source textures and vertex colors. The renderer uses the shader state references to approximate depth writes, transparency and alpha testing. Fog, light shafts, smoke, moving water and lava appear where the original scene includes meshes for those effects. Native lighting, render order, procedural particles, liquid surfaces generated at runtime and exact PSP blending have not been verified. A recorded camera path does not guarantee a frame-identical PSP image.
