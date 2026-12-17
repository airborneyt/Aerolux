# Palette

The Palette card contains the colours that Velocity can output. The default palette has 127 entries with indices from 1 to 127. Each entry stores red, green and blue values in the Launchpad range from 0 to 63. Index 0 is invalid and cannot be selected.

## The Airborne palette

The Airborne palette represents the pinnacle of mathematical accuracy for RGB-equipped Novation Launchpads. It was derived via custom Python scripting to empirically ensure superior color balance, eliminating hue biases while perfectly complementing various aesthetic styles with integrated pastels and smooth fades.

The palette has a unique no-light colour at ID 7, allowing you to easily mask out colours or use it for other utility purposes. All fade groups are arranged in 4s, and converting a deep colour to its pastel equivalent is easy by simply adding 60 to its ID value.

## Regions

The default Airborne palette is organised into three index regions:

* Grey, indices 1 to 7. These run from bright grey at index 1 down to black at index 7.
* Deep, indices 8 to 67. These are the saturated deep colours.
* Pastel, indices 68 to 127. These are the lighter pastel variants.

The region quick select buttons in Pick mode use these same fixed index ranges even when a custom palette is loaded. Switching to a custom palette changes the colour stored at each index, but the Grey, Deep and Pastel buttons still select indices 1 to 7, 8 to 67 and 68 to 127. You will be able to use the hue sort functions with any palette.

## Sort modes

The sort tabs are Original, Hue, Sat, Lum and Pick.

Original and Pick keep the swatches in the Launchpad layout arrangement used by the default palette. The grid has 16 columns, and positions follow the physical pad layout mapping seen in the Novation Launchpad and Ableton.

Hue sorts swatches by hue value from low to high. Sat sorts by saturation from high to low. Lum sorts by lightness from low to high.

Pick keeps the Launchpad layout arrangement and turns swatch clicks into toggles. Pick mode is for building a selection, described in the next section.

The footer count shows the number of selectable colours. When a Pick selection is active as a filter outside Pick mode, the footer shows the visible count against the total selectable count.

## Pick selections and filters

In Pick mode, clicking a swatch toggles that index in the current selection. The selection strip under the quick select buttons shows the chosen colours, and the text beside it shows the selected count or reports that no swatches are selected. Clear all empties the selection.

The selection also acts as a display filter after you leave Pick mode. While the selection is not empty and the sort mode is not Pick, an indicator bar appears showing the filtered colour count and a Clear filter button. In Hue, Sat and Lum modes, swatches outside the selection are omitted from the grid. In Original mode, swatches outside the selection remain visible but dimmed and unclickable. The filter changes display and clicking only. It does not restrict palette matching during gradient calculation.

Pick mode takes precedence over normal stop recolouring. A swatch click in Pick mode toggles the selection instead of assigning that colour to the selected stop. Tint picking takes precedence over Pick mode, so when Pick is active in the Tint card, the next swatch click sets the tint colour and ends tint picking.

## Quick select filters

Three groups of quick select buttons appear in Pick mode. Each button toggles every colour that matches its rule. Pressing the button again removes those colours from the selection.

Hue buttons are Red, Orange, Yellow, Green, Blue, Purple and Pink. Hue grouping uses the HSL hue of each palette colour, with red covering the wrap at the ends of the hue range and the remaining bands in order through orange, yellow, green, blue and purple to pink. Colours with very low saturation are assigned to no hue group.

Brightness buttons are Bright, Muted, Dim and Dark. Bright is lightness 0.45 and above. Muted is lightness 0.30 and above but below the Bright band. Dim is lightness 0.18 and above but below the Muted band. Dark is the remaining low lightness band.

Region buttons are Deep (8 to 67), Pastel (68 to 127) and Grey (1 to 7). The labels show the index range for the region.

## Selecting a colour

In the normal sort modes, clicking a swatch assigns that palette index to the selected stop and then advances the selection to the next stop in position order. Hovering a swatch shows its index and hex colour in the card footer. Swatches used by a stop, used only inside the calculated gradient, or used as the tint colour are marked with different outline styles.

Arrow keys move a focus outline through the grid and Enter activates the focused swatch.

## Custom palettes through Settings

Settings contains a Default Palette row with an Upload Palette button. That button opens the palette import dialog. The file must contain exactly 128 entries, one per index from 0 to 127. Each line gives the index followed by red, green and blue values, in the form used by the parser, with a comma after the index and spaces between the colour values. An entry for index 12 in the default palette colours looks like this:

```text
12, 63 25 0
```

Duplicate indices are rejected, indices outside 0 to 127 are rejected, and a file with any other entry count is rejected.

Confirming the import replaces the palette used by the editor, clears the cached LAB values for the old palette, and saves the custom palette in Settings. On the next start, Settings loads the saved custom palette back into the editor. Resetting all Settings restores the default palette.

The default palette at startup comes from the built in 128 entry table unless a saved custom palette has been loaded in Settings.
