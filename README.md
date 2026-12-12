# Keyframes

Edit a time-lapse the way the light changed. You edit a few keyframes, such as the first frame, the sunset and the blue hour. Every frame between two keyframes then gets a blend of their looks, so exposure, white balance, crop, masks and extension sliders move smoothly through the sequence. Each changed frame gets an ordinary edit you can see, adjust and undo.

To even out flicker afterwards, use **Batch Consistency**'s **Sequence** mode on the same frames. It measures each frame as it now looks and matches it to the frames around it.

## Using it

1. Select a frame in the Library and choose **Mark as keyframe** from the grid's menu. Keyframes show ◆ on their thumbnail. To mark them from the keyboard, bind **Toggle keyframe** in Preferences, under **Shortcuts › Extensions**.
2. Edit each keyframe as you want that moment of the sequence to look.
3. Select the whole sequence, open the **Keyframes** panel and press **Blend**.

Frames are taken in capture order. Frames before the first keyframe get its look, and frames after the last keyframe get the last one's. Keyframes themselves are never changed. Each blended frame gets one undoable step, "Blend keyframes", in Keyframes' own local history.

- **Smooth** eases through each keyframe and never overshoots it, so a steady climb keeps moving and a peak stays at its keyframe.
- **Linear** changes at an even rate from one keyframe to the next.

## Even out setting changes

A day-to-night time-lapse is often shot by changing the shutter, aperture or ISO a step at a time as the light fades, which is the "holy grail" approach. Each change makes the picture jump in brightness. Turn on **Even out setting changes** before **Blend**. Keyframes reads each frame's settings from its metadata and finds the runs shot at the same settings. It then adjusts Exposure so that each jump becomes a smooth ramp from the middle of one run to the middle of the next. A one-third-stop change moves no frame by more than a sixth of a stop. The adjustment fades out at each keyframe, so keyframes look as you edited them. A frame whose metadata lacks a setting is left alone, and the summary says how many there were.

At least the first and last frames must be keyframes. Mark them and leave them as they are if you only want the steps evened out. Run Batch Consistency's **Sequence** afterwards to smooth the small flicker the camera's metering leaves.

## What blends

- Every number that both keyframes have blends. That includes the sliders, the crop and straighten, curve points when both curves have the same number of points, masks the two keyframes share (matched by their id), and the float sliders of installed extensions, including the many that move in ones from 0 to 100. A blended extension value lands on its slider's step. An extension value that one keyframe doesn't set counts as that slider's default.
- Anything that can't sit between two values takes the earlier keyframe's value. That covers switches (including an extension's on/off value), menus, modes and short whole-step sliders that pick one of a few positions, the display transform, and curves or brush strokes whose shape differs. It changes at the next keyframe.
- A value an extension works out for each photo, such as a lens profile, stays as each frame has it. So does a value from an extension that isn't installed.

**Stop** cancels a run while it reads the frames and changes nothing. Once the blends are being written it can't be stopped; undo each frame's step instead. A frame that can't be read is listed by name and left as it is. If a keyframe can't be read, nothing is changed.

## Languages

From 1.1.0, on Safelight 3.2.11 or newer, the panel, the keyframe badge, the grid menu item, the shortcut and the run's summary follow Safelight's language: English, French, German, Simplified Chinese and Traditional Chinese. The translations are in `locales/`, keyed by the English text; `locales/en.json` holds only the English plural forms. Each frame's undo step keeps its English name, because it is saved with the edit.

## Install and develop

```bash
npm install
npm run check    # typecheck, build, then test
```

Needs Safelight 3.2.9 (`api.catalog.applyParamPatches` with `paramBag`, `api.params` descriptors that say `computed`, and `api.library.captureTimeMs` and `shutterSeconds`). Install **Developer Tools** from the Extensions store to load it from this folder; Safelight reads `dist/index.js`.

GPL-3.0-or-later.
