# Creating your first lightshow

This exercise builds a short lightshow using both editors: a Velocity gradient for colour, and a Kinetic graph for motion.

## 1. Make a gradient in Velocity

1. On Home, choose New Project and start in Velocity if Aerolux asks.
2. Leave the two default stops in place, or click the gradient bar to add a stop. Clicking adds a stop between the existing colours. Drag stops along the bar to move them. Shift while dragging snaps the position to steps of 5 percent.
3. Select a stop, then click a palette colour to recolour it. The palette is the 127 entry Launchpad palette, and you can change the default palette in Aerolux through the Settings page.
4. Set Steps to 16 if it is not already. Leave Algorithm on RGB nearest and Curve on Linear for this exercise.
5. Watch the Output card. It shows the gradient as text lines in the form step, velocity. Those numbers are palette indices. Copy sends them to the clipboard.

* Try it yourself! Select the first stop in the gradient, and recolour it to red.

You now have a red to blue gradient. The Velocity gradient is now registered live, so Kinetic can use it as the current gradient.

## 2. Build a moving band in Kinetic

1. Switch to Kinetic from the sidebar.
2. Find the default Output node that new projects start with. If your project does not have one, add Output from the Utility category in the node menu.
3. Add a Sweep node from Generators. Click it in the node menu to add it, or drag it onto the canvas. You can also double-click on the Node Graph to search for the node.
4. Drag a wire from the Sweep output port on its right side to the Output node input port on its left side.
5. Press play in the transport bar, or press Space. A band should travel across the device preview. If nothing appears, check that the Sweep output is wired to Output, that neither node is bypassed, and that the playhead is inside the project duration.

The gradient you've made in Velocity in the previous step is not used yet. Sweep defaults to palette colour 1, which is white in the default Airborne palette.

## 3. Use the Velocity gradient

1. Double-click the Sweep node, or click it once and use the inspector on the right.
2. In the Colour parameter, switch from Colour to Gradient.
3. Leave the gradient source on Current gradient and the cycle on Synced. Leave the cycle length at the default 96 ticks.
4. Watch the preview. The travelling band now cycles through your gradient.

Synced means every lit pad shows the same point in the gradient at a given tick. For a different feel, switch Cycle to Per-pad. Each pad then starts the gradient when it first lights.

## 4. Shape the band

1. Add a Circle shape node. Shapes live under Generators in the node menu.
2. Add a Mask node from Utility.
3. Wire Circle into the upper input of Mask. Wire Sweep into the lower Input B port of Mask. The upper input is the mask, and the lower input is the base field that shows through it.
4. Wire Mask into Output, replacing the direct Sweep to Output wire.

The sweep now only appears inside the circle. Move the circle with its Origin X and Origin Y parameters to place the window elsewhere on the device. Increase Size for a larger window.

## 5. Add motion and colour change

1. Add a Hue Shift node between Mask and Output and wire Mask into Hue Shift, then Hue Shift into Output.
2. Select Hue Shift and set Hue to 120. The band and circle keep their shapes and change colour.
3. Select Shift or Rotate if you want to move the masked area. A Rotate node after Mask, with its pivot set to 4.5 and 4.5, rotates the whole masked sweep about the centre of one device grid.

This is the basic Kinetic pattern: a generator, a mask, a colour node, and Output.

## 6. Save and extend

Save with `Cmd` or `Ctrl`+`S`. Give the file a name ending in .alx.

Natural next steps are:

- Replace Sweep with Ripple for expanding rings, or with Note for a hand drawn pattern.
- Automate Hue on Hue Shift so colour changes over the song instead of staying still.
- Add a second device in the Stage and watch the same canvas effect cross both grids.
- Export MIDI from the Kinetic header once the graph looks right in preview.

If the preview is dark, work backwards from Output. Confirm Output is enabled and targeted at the canvas. Confirm its input is lit. Then check each node upstream in the same way. Disabled nodes pass their main input through, but a disabled generator produces nothing, and an unwired input produces nothing for most processing nodes.
