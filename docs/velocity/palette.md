# Palette

The **Palette** card holds the 128-entry colour table shared across Velocity and the rest of Aerolux. Each entry stores red, green, and blue values in the Launchpad range (`0` to `63`). Index `0` is reserved as invalid and cannot be selected for light output.

## The default palette

Aerolux divides the default palette into three index ranges:

* **Grey (`1` to `7`):** Steps down from bright grey at index `1` to black at index `7`.
* **Deep (`8` to `67`):** Saturated, high-intensity colours.
* **Pastel (`68` to `127`):** Lighter, softer colour variants.

In **Pick** mode, the region quick-select buttons always target these fixed index ranges — even if you load a custom palette that changes the colours stored at those indices. Sorting by hue, saturation, or luminance still works dynamically with any custom palette.

## Sort modes

Use the sort tabs at the top of the card to change how swatches are arranged:

* **Original:** Displays swatches in a 16-column grid matching the physical Launchpad and Ableton pad layout.
* **Hue:** Orders swatches by hue angle from low to high.
* **Sat:** Orders swatches by saturation from high to low.
* **Lum:** Orders swatches by lightness from low to high.
* **Pick:** Keeps the **Original** Launchpad layout while turning swatch clicks into selection toggles (see below).

The card footer displays the total number of selectable colours. When a **Pick** selection is filtering another sort view, the footer shows the visible count out of the total selectable count.

## Pick selections and filters

In **Pick** mode, clicking a swatch toggles that index in or out of your active selection. Selected colours appear in the strip beneath the quick-select buttons alongside a selection count (or a notice when empty). Select **Clear all** to reset the selection.

Once you switch away from **Pick** mode, any non-empty selection acts as a display filter — an indicator bar appears showing how many colours are active alongside a **Clear filter** button:

* **In Hue, Sat, and Lum modes:** Swatches outside your selection are hidden from the grid.
* **In Original mode:** Unselected swatches stay in place for spatial reference, but appear dimmed and cannot be clicked.

Filtering affects swatch visibility and clicking only — Aerolux still matches gradient steps against the full 127-entry palette during calculation.

### Click priority

When multiple selection modes overlap, Aerolux resolves swatch clicks in the following order:

1. **Tint picking:** If **Pick** is active in the **Tint** card, the next swatch click assigns the tint colour and exits tint-picking mode.
2. **Palette Pick mode:** Otherwise, if the palette is in **Pick** mode, clicking toggles the swatch in your filter selection.
3. **Normal stop assignment:** In all other modes, clicking assigns the swatch to the currently selected gradient stop.

## Quick-select filters

**Pick** mode provides three rows of quick-select buttons. Clicking a button toggles every matching swatch into your selection; clicking it again removes those swatches:

* **Hue (`Red`, `Orange`, `Yellow`, `Green`, `Blue`, `Purple`, `Pink`):** Groups swatches by HSL hue angle (`Red` wraps across both ends of the hue spectrum). Very low-saturation colours are excluded from all hue groups.
* **Brightness (`Bright`, `Muted`, `Dim`, `Dark`):** Groups swatches by HSL lightness — **Bright** (`0.45` and above), **Muted** (`0.30` to `0.44`), **Dim** (`0.18` to `0.29`), and **Dark** (below `0.18`).
* **Region (`Deep`, `Pastel`, `Grey`):** Selects fixed index ranges (`8–67`, `68–127`, and `1–7`).

## Selecting a colour

In normal sort modes, clicking a swatch assigns that palette index to the active stop and automatically advances focus to the next stop in position order. Hovering over any swatch reveals its palette index and hex code in the card footer, while distinct swatch outlines indicate colours currently used by a stop, generated inside the calculated gradient, or assigned as the active tint.

You can also browse and select colours from the keyboard using the `Arrow` keys to move the focus ring and `Enter` to activate the focused swatch.

## Custom palettes in Settings

Aerolux loads its built-in 128-entry palette at startup unless you import a custom palette in **Settings** (`Default Palette > Upload Palette`).

Custom palette files must contain **128 lines** — one for every index from `0` to `127` — formatted with a comma after the index and spaces separating the 6-bit RGB values (`0` to `63`):

```text
12, 63 25 0
```

Aerolux rejects files with missing or extra lines, duplicate indices, or indices outside `0` to `127`. Confirming a valid import replaces the active editor palette, clears cached LAB colour lookups for the previous palette, and saves the custom palette in **Settings** so it reloads automatically on future launches. Resetting all **Settings** restores the built-in default palette.