# Reaction-Diffusion node

`reactionDiffusion` is a stateful simulation node running a Gray-Scott two-chemical reaction across a canvas grid, producing evolving spots, worms, and Turing patterns.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Grid resolution** (`resolution`) | Integer | `12` | `4` to `20` | Board span is `resolution + 1` per axis (`12` = `13×13`). |
| **Feed rate** (`feedRate`) | Number | `0.037` | `0.01` to `0.09` | Rate at which chemical A is replenished. |
| **Kill rate** (`killRate`) | Number | `0.06` | `0.03` to `0.08` | Rate at which chemical B is removed. |
| **Diffusion A** (`diffusionA`) | Number | `1` | `0.1` to `2` | Diffusion rate of chemical A. |
| **Diffusion B** (`diffusionB`) | Number | `0.5` | `0.1` to `2` | Diffusion rate of chemical B. |
| **Seed density** (`seedDensity`) | Number | `0.02` | `0` to `0.3` | Initial B seeding probability from position/seed hash; `0` disables self-seeding. |
| **Inject amount** (`injectAmount`) | Number | `1` | `0` to `2` | Chemical B injected at lit input cells. |
| **Wrap edges** (`wrapEdges`) | Toggle | On | On / Off | Wraps neighbour sampling toroidally; Off clamps to grid edges. |
| **Seed** (`seed`) | Integer | `0` | `0` to `9999` | Deterministic initial B seeding hash. |
| **Steps/sec** (`stepsPerSecond`) | Number | `30` | `1` to `60` | Simulation update rate on the fixed `60`-step/s clock. |
| **Iterations/step** (`iterationsPerStep`) | Integer | `4` | `1` to `12` | Reaction sub-iterations executed per simulation step. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | `127` usable swatches (`0` disabled) or gradient | Palette mode tints brightness; gradient mode supports **Synced** or **Per-pad** timing with **Stop with pad** or **Play full gradient**. |

## Behaviour

Two coupled grids (**A** and **B**) evolve by diffusion and Gray-Scott reaction. **Feed rate** replenishes **A**, **Kill rate** removes **B**, and **Diffusion A** / **Diffusion B** govern spatial spreading. Initial **B** seeds where a spatial hash of position and **Seed** falls below **Seed density**; any wired lit input cells inject **B** scaled by **Inject amount**. **Iterations/step** advances multiple reaction passes per simulation step, and **Wrap edges** toggles toroidal wrapping versus edge clamping. Colour and gradient modes follow [Simulations](index.md) (including per-pad hold options).

## Example

Set **Seed density** to `0` and wire a small **Circle** into **Reaction-Diffusion** so the disc injects **B** and blooms into spots or worms according to **Feed rate** and **Kill rate**.

## Notes

* **Parameter sensitivity:** Small shifts in **Feed rate** and **Kill rate** can transition patterns between spots, stripes/worms, and uniform states.
* **Grid dimensions & cost:** Board size is `resolution + 1` per axis; high **Iterations/step** values multiply full-grid compute cost.
* **State & resets:** Advances on the simulation clock and resets on recompile or backwards scrubs per [Simulations](index.md).

Return to [Simulations](index.md).