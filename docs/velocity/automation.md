# Automation

The Automation card sits under the Palette card. Its Mode switch has two tabs, Python script and Airbot automation. This page covers Python script mode. Airbot automation mode is covered in [Airbot in Velocity](airbot-in-velocity.md).

Python script mode does not run anything inside Aerolux. The panel collects settings, generates a Python file named `aerolux_batch.py`, and downloads that file. You run the file with a Python interpreter on your own machine. No gradient files are written by Aerolux during generation.

## Output folder and base file

Output folder is a text field with the default value aerolux_output. The value is written into the generated script as its default output directory.

Base file contains the settings for the main job in the generated batch:

* File name sets the job name. The default value is my_gradient.
* Algorithm selects Current (from editor), RGB nearest, Perceptual (LAB), HSL path, Vivid or Stepped. Current uses the algorithm selected in the editor.
* Easing selects Current (from editor) or one of the 13 easings.
* HSL direction selects Current (from editor), Shortest or Longest.
* Steps is a number field for 2 to 32 steps. Leaving it empty uses the current editor step count.

The generated job copies the current editor stops as RGB triples with the hex colour and palette index recorded in comments. The generated job always sets anti-repeat to True in the script, regardless of the editor anti-repeat toggle. Do keep that in mind when producing batch gradients.

## Tint in the Python panel

The Tint mode select offers None, Current (from editor), White, Black and Custom hex. Current uses the editor tint palette colour and strength. None generates no tint for the base job.

The options row for custom tint values appears only when Custom hex is selected. It contains a Colour hex text field, a Strength percentage field with a default of 30, and a Fade select with None, Fade in, Fade out and Centre bell. White, Black and Custom hex use the strength field value and the fade field value when the script is generated.

## Brightness envelope in the Python panel

The envelope shape select offers None, Fade in, Fade out, Fade both ends, Bell (bright centre) and Valley (dim centre). Attack, Release and Floor percentage fields appear for Fade in, Fade out and Both ends. Their defaults are attack 25, release 25 and floor 0.

## Variation packs

Ticking a variation pack adds generated variations to the base job. The Estimated output text updates as packs are ticked or edited. When at least one pack is ticked, the job name in the script gains a trailing star. In the Python engine, a job name ending with a star means the base job is skipped and only its variations are written.

Hue rotation adds a count of hue shifted variations. The count field defaults to 12 and the step field defaults to 30 degrees, so successive variations shift by 0, 30, 60 degrees and so on.

Saturation sweep adds one variation for each comma separated multiplier in its Values field. The default values are 1.0, 0.6, 0.3, 0.05.

Luminance sweep adds one variation for each comma separated multiplier in its Values field. The default values are 1.4, 1.0, 0.6, 0.3.

Length sweep adds one variation for each length in its Lengths field. The default values are 4, 8, 12, 16. Values below 2 or above 16 are discarded when the script is generated.

Algorithm comparison (all 6) adds variations for rgb, lab, hsl, vivid and stepped, plus a longest direction HSL variation. The label counts that longest direction variation as the sixth entry.

Easing comparison (all 13) adds one variation for each easing name understood by the script.

Tint strength sweep adds one variation for each percentage in its Strengths % field, using the base tint settings with the strength replaced. The default values are 10, 25, 50, 75. If the base tint mode produces no tint, the sweep uses a white tint at 30 percent as its starting point before replacing strengths.

Envelope suite (all shapes) adds variations for none, fade in, fade out, fade both, bell and valley.

Also include example tweaks adds a block of example jobs to the generated batch when ticked. Those example jobs are part of the batch and will produce output files when the script runs, unless you edit them out of the generated file.

## Generating and running the script

Generate Python script downloads `aerolux_batch.py`. The generated file header states that Python 3.8 or newer is required.

Run the downloaded file from a terminal in the folder that contains it:

```bash
python aerolux_batch.py
python aerolux_batch.py --preview
python aerolux_batch.py --out DIR
```

The two options can be combined as `python aerolux_batch.py --preview --out DIR`. Without `--out`, the script uses the Output folder value written into the file. `--preview` prints each gradient as a coloured bar and a velocity list and reports the path it would write to, without writing files. A normal run writes one file per job or variation into the output folder. Output file names combine a sanitised job name with the velocity values joined by underscores and have no file extension. The files contain the same `step, velocity;` lines as the Output card.
