# Keyframes: spec (#228)

Time-lapse edits that change over the sequence. You edit a few keyframes, and every frame between two of them gets a blend of the two looks. Deflicker is not here: Batch Consistency's **Sequence** mode already evens out flicker, and you run it after Keyframes.

## What ships elsewhere

- Batch Consistency 1.0.0: Sequence mode is the deflicker (centred moving average of rendered brightness and cast, capture order).
- Core 3.2.8: `api.catalog.getLook`, `applyParamPatches` (top-level settings only), `api.params` descriptors.

## Core seams (3.2.9)

1. `applyParamPatches` patches take an optional `paramBag`: bag keys merged over the photo's bag in the same one write. The checks are the same as for `applyBagPatch` (an object of bag keys).
2. `api.params` descriptors carry `computed: boolean` (a UniformDeclaration.computed value, which Copy Settings leaves out).
3. `api.library.captureTimeMs(exif)`: the EXIF capture time with its sub-seconds, in milliseconds on one fixed clock (the camera's reading taken as UTC, so only differences mean anything). Null without a usable time. Batch Consistency and Burst Detection drop their copies of it.

## Marking keyframes

- The grid menu item **Mark as keyframe** / **Unmark keyframe** works on the targeted photos. The rule is "all marked → unmark, else mark".
- The action **Toggle keyframe** (Library) is unbound by default.
- Thumbnails show a ◆ badge in the grid and Filmstrip.
- Marks are kept in the extension's settings as photo ids, so they persist and reach other windows. A photo removed from the catalogue loses its mark.

## Blending (Library panel "Keyframes")

- Frames are the selection in capture order: capture time, then file name. Photos with no time go after the rest, by file name. A frame's place on the timeline is its index (video frames are evenly spaced).
- A run needs two or more keyframes in the selection. Keyframes are never changed.
- Frames before the first keyframe get its look, and frames after the last get the last one's. A frame between keyframes K and K+1 gets the blend at t = (i − iK)/(iK+1 − iK).
- **Smooth** (the default) is a monotone cubic (Fritsch–Carlson tangents over the keyframes' frame positions). It never overshoots, and its tangent is zero at the first and last keyframe and at a local peak. **Linear** draws straight lines. Smooth with two keyframes is an ease in and out.
- Each value is blended by its kind, walking both keyframes' looks together:
  - Two finite numbers blend.
  - Objects with the same keys blend key by key.
  - Arrays of the same length blend element by element, matched by `id` when every element has one, and the ids must agree.
  - Anything else takes the earlier keyframe's value: booleans, strings, null, and values whose shape differs.
  - A Smooth tangent at a keyframe uses its neighbours' values at the same place (by key, index or id). Where a neighbour has none, the tangent is zero.
- Settings: every `DevelopParams` key except `processVersion`.
- Bag keys come from the union of the keyframes' bags and the frame's own. A described key that only the frame holds goes back to its default. Keys with a descriptor that are not computed take part, and a keyframe without the key counts as having its default. Only float uniforms (`float`, `vecN`, `mat`) blend, and not those whose slider step is 1 or more over at most 16 steps, which are modes or small counts (Blur Reduction's `kind` is 0/1/2), nor a single `float` with no range, which is a flag (Contrast Equalizer's `active`). A wider whole-step slider (Glow's Amount, 0 to 100 in ones) blends. A blended value is put on its slider's step. `int`, `bool`, short whole-step floats and other types take the earlier keyframe's value. Computed keys and keys with no descriptor (an extension that isn't installed) stay as each frame has them. A key nested inside a value (a mask's bag) blends structurally, except where its descriptor says int or bool.
- Commit: one `applyParamPatches` call labelled "Blend keyframes". Each in-between frame gets one step in Keyframes' history, and a frame already at the blend is left out. **Stop** while reading the looks writes nothing; reading yields to the panel every 16 ms and once before the commit so a press lands. During the commit Stop is disabled.
- Summary: "Blended N frames between K keyframes." The panel lists each photo that couldn't be read, with the reason, and leaves it out.

## Even out setting changes (holy grail)

A day-to-night time-lapse is shot with the shutter, aperture or ISO changed by a step every so often, which is the "holy grail" approach. Each step makes the picture jump in brightness. With **Even out setting changes** on (off by default, and remembered), Blend takes the steps out of Exposure:

- Each frame's camera exposure is E = log2(t · ISO / N²) in stops. It uses `api.library.shutterSeconds`, `exif.iso` and `exif.aperture`. A factor that no frame records is left out, as for a manual lens with no aperture. A frame missing a factor that other frames record has no reading.
- Plateaus are runs of consecutive frames (in capture order, among those with a reading) whose E is within 0.05 stops of the run's first frame.
- The smooth curve S runs as straight lines through each plateau's middle frame at the plateau's E. It is flat before the first middle and after the last.
- The correction is c = S − E. The frame's Exposure is the keyframes' blend plus c, minus the blend of the keyframes' own corrections (by the same curve). So keyframes stay as edited, and the correction fades to zero at each keyframe. A frame with no reading gets no correction.
- The correction rides the same commit, and the frame gets the same single step.
- The summary adds "Evened out N setting changes." (N = plateaus − 1). When some frames had no reading, it adds "M frames had no exposure settings."
- Run Batch Consistency's Sequence afterwards for what's left (metering flicker).

## Panel

- A Smooth / Linear segmented control, remembered.
- "K keyframes in N selected".
- A primary button "Blend N frames" (or "Mark two or more keyframes"), with a progress bar and Stop while it runs.
- A status line and a list of failures, shown only while the selection is the one the run used.
