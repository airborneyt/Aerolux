# Creating your first lightshow

This walkthrough builds a complete, short lightshow using both editors: a **Velocity** gradient for colour and a **Kinetic** node graph for shape and motion.

## 1. Build a gradient in Velocity

1. On the **Home** screen, select **New Project** (and choose **Velocity** if Aerolux asks which editor to open).
2. Keep the two default colour stops on the gradient bar, or click anywhere along the bar to insert a new stop between existing colours. Drag stops left or right to reposition them, holding `Shift` to snap in **5%** increments.
3. Click the first stop on the left, then select a **red** swatch from the 127-entry Launchpad palette below to recolour it. (You can switch the default palette in **Settings**.)
4. Set **Steps** to **16**, and leave **Algorithm** on **RGB nearest** and **Curve** on **Linear**.
5. Check the **Output** card on the right — it lists the resulting Launchpad palette indices as `step, velocity` lines, which you can copy to your clipboard with **Copy**.

You now have a 16-step red-to-blue gradient. Because Velocity updates live across your project, Kinetic can immediately read this gradient as its current colour source.

## 2. Create a moving band in Kinetic

1. Switch to **Kinetic** in the left sidebar.
2. Locate the default **Output** node on the canvas. If your canvas is empty, open the node menu and add **Output** from the **Utility** category.
3. Add a **Sweep** node from **Generators** by clicking it in the node menu, dragging it onto the canvas, or double-clicking the canvas to search by name.
4. Drag a wire from the output port on the right side of **Sweep** to the input port on the left side of **Output**.
5. Click **Play** in the transport bar (or press `Space`). A white band now sweeps across your device preview.

> **Preview still dark?** Verify that **Sweep** is wired into **Output**, neither node is bypassed, and the playhead sits inside your project duration.

## 3. Apply your Velocity gradient

At this stage, **Sweep** is still using its default colour (palette index `1`, which is white in the default Airborne palette).

1. Select the **Sweep** node (or double-click it) to open its parameters in the right-hand inspector.
2. Change the **Colour** mode from **Colour** to **Gradient**.
3. Leave the gradient source set to **Current gradient**, **Cycle** set to **Synced**, and the cycle length at **96 ticks**.
4. Watch the preview: the moving band now shifts through your red-to-blue Velocity gradient.

* **Synced vs Per-pad:** In **Synced** mode, every lit pad displays the exact same point in the gradient at any given tick. Switching **Cycle** to **Per-pad** makes each individual pad start the gradient from the beginning the moment it lights up.

## 4. Mask the band into a circle

Next, you will confine the moving sweep inside a circular window.

1. Add a **Circle** node (found under **Generators > Shapes**) and a **Mask** node (found under **Utility**).
2. Wire **Circle** into the upper input port of **Mask** (the mask shape), and wire **Sweep** into the lower **Input B** port of **Mask** (the base visual layer that shows through).
3. Wire **Mask** into **Output**, replacing the direct connection from **Sweep**.

Your sweep now appears only inside the circle. Select **Circle** and adjust **Origin X**, **Origin Y**, or **Size** to reposition or resize the circular window on your Launchpad grid.

## 5. Shift colour and rotate the effect

1. Add a **Hue Shift** node between **Mask** and **Output** (wire **Mask** into **Hue Shift**, then **Hue Shift** into **Output**).
2. Select **Hue Shift** and set **Hue** to **120** — the masked sweep keeps its shape and motion while shifting to a new colour range.
3. To spin the entire masked shape around the centre of a Launchpad grid, insert a **Rotate** node after **Mask** and set its **Pivot X** and **Pivot Y** values to **4.5** and **4.5**.

This chain — **Generator → Mask → Colour/Transform → Output** — is the core building block of most Kinetic graphs.

## 6. Save and experiment further

Press `Cmd+S` (macOS) or `Ctrl+S` (Windows/Linux) to save your project as an `.alx` file.

From here, try extending your lightshow:

* **Swap the generator:** Replace **Sweep** with **Ripple** for expanding rings, or with **Note** to draw pad patterns by hand.
* **Automate parameters:** Add keyframes to **Hue** on the **Hue Shift** node so colours evolve throughout a track.
* **Expand your Stage:** Add a second device in **Stage** and watch the same canvas effect travel seamlessly across both Launchpads.
* **Export MIDI:** Export Standard MIDI Files from the Kinetic header once your preview looks right.

> **Troubleshooting a dark preview:** Always trace backwards from **Output**. Confirm that **Output** is enabled, targeted at the canvas, and receiving a lit input, then check each node upstream. Bypassed processing nodes pass their main input straight through, whereas a bypassed generator outputs nothing — and leaving a required input unwired stops most processing nodes from producing light.