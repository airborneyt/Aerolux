# Automation

The **Python script** tab exports a batch script (`aerolux_batch.py`) that generates variations from the gradient open in Velocity. Aerolux only downloads the `.py` file — it does not execute the script or write output files on your behalf. Run the downloaded script yourself using **Python 3.8 or newer**.

For editing the open gradient directly inside Aerolux, switch to the separate **Airbot automation** tab — see [Airbot in Velocity](airbot-in-velocity.md).

## Set up the batch

The base job starts from your editor's active colour stops. Configure its baseline parameters before adding variation packs:

* **File name & Output folder:** Sets the base output name and the script's default destination folder.
* **Algorithm, Easing, HSL direction & Steps:** Choose specific values or select **Current (from editor)** to keep your active editor settings. Leave **Steps** blank to use the editor's current step count.
* **Tint:** Choose none, the active editor tint, white, black, or a custom hex colour, then set the tint **strength** and **fade**.
* **Brightness envelope:** Select **None**, **Fade in**, **Fade out**, **Fade both ends**, **Bell**, or **Valley**. Where applicable, **attack**, **release**, and **floor** controls appear beneath the selector.

Toggle variation packs to append related jobs to the generated script:

* **Hue rotation:** Builds a sequence shifting hue by a fixed increment per variation.
* **Saturation sweep & Luminance sweep:** Generates variants across the comma-separated multipliers you supply.
* **Length sweep:** Produces jobs at each listed step count (values outside `2` to `16` are discarded).
* **Algorithm comparison:** Outputs five algorithm variants alongside an HSL variant using the longest hue direction.
* **Easing comparison:** Creates one variant for every supported easing curve.
* **Tint strength sweep:** Steps across tint strengths for the base tint (defaulting to white at 30 per cent if the base job has no tint).
* **Envelope suite:** Generates one job per brightness envelope shape.

As you toggle packs, **Estimated output count** updates automatically. Enabling **Also include example tweaks** appends sample jobs to the file — delete them from the script if you do not want them generated.

## Generate and run the script

Select **Generate Python script** to download `aerolux_batch.py`, then execute it from a terminal:

```bash
python aerolux_batch.py
python aerolux_batch.py --preview
python aerolux_batch.py --out DIR
```

* **`--preview`:** Prints the computed gradients and target file paths to the terminal without writing any files to disk.
* **`--out DIR`:** Overrides the configured **Output folder** for that single run.

You can combine `--preview` and `--out DIR` in the same command. During a normal run, the script writes one extensionless text file per job formatted with the same `step, velocity;` lines shown in the [Output card](output-and-presets.md).