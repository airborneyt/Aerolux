# Introduction

Aerolux is a Launchpad lightshow production suite developed by Airborne. It is for designing, programming and producing lightshows for the Novation Launchpad Pro. 

Traditional Launchpad lightshow production is often chain based. You build an effect pad by pad, in sequence, and arrange the results in order. Aerolux keeps that option available, mainly through the Note node in Kinetic and through imported MIDI files, but it adds other ways of working in the same application. Effects can be generated mathematically, drawn as shapes and splines, transformed in space and time, and combined as a graph. A gradient built in Velocity can drive colours inside Kinetic. Several Launchpads can be treated as one continuous canvas on the Stage.

## What Aerolux does

Aerolux brings several tools together in one application. A project (.alx file) contains both a Velocity gradient state and a Kinetic graph, plus Stage device placements.

### Velocity

Velocity is where gradients are built. You place colour stops on a track, choose how colours are interpolated between them, and Aerolux converts the result into a sequence of Launchpad palette indices. Velocity also provides presets, complementary gradient suggestions, a Python batch generator, a Launchpad preview panel, and optional Airbot generation from a text prompt or an attached image.

### Kinetic

Kinetic is a node-based visual programming environment on an infinite canvas. Each node performs one operation: generating a pattern, moving it, recolouring it, retiming it, simulating it, or combining it with another field. Wires show how fields flow from generators to an Output node. The graph is sampled on a canvas, and each device on the Stage picks out the part of the canvas that falls on its grid.

### Stage

The Stage is Kinetic's device arrangement. A project always has at least one device. You can add more devices, move them, rotate them and set their brightness and layer order. Effects are authored on the shared canvas, so a sweep or a ripple can cross from one Launchpad to the next without extra work, thus simplifying the process of creating multi-device effects.

### Airbot

Airbot is Aerolux's optional AI assistance. In Kinetic it can explain the current graph (Advise) or attempt repairs (Fix). It runs either on a local llama.cpp model downloaded to your machine or on an external OpenAI-compatible endpoint that you configure. Airbot never changes your Kinetic graph silently: any suggested result has to be loaded by you, and loading it is one undoable step. In Velocity, Airbot can generate gradients from a description or an image and can edit the gradient you have open. You are always in control of your data and your work.

You will also be able to use Airbot to explain any Aerolux concept throughout the app, and it will also route you to the relevant in-built documentation.

### Ambience

Ambience is a separate idle mode. Instead of a fixed timeline, it drives a Launchpad from layered generative modes, optionally reacting to audio input analysed on your machine. See [Ambience](ambience/index.md).

## A different way to build lightshows

Most Launchpad software thinks in pads. Kinetic thinks in a canvas. In Kinetic an effect is a field: a colour value that can be requested at any canvas position and tick. Generators and shapes produce fields, transforms remap the position being sampled, colour nodes remap the returned colour, temporal nodes remap the tick, simulations and particle modifiers advance state over time, and Output samples the final field through each device on Stage.

This introduces a whole new workflow for building light effects. You can build a sweep once and rotate it, mask it with a circle, slow it down, recolour it, and let it cross two Launchpads, all as separate nodes that you can edit independently. You can also ignore the graph for a section and draw notes directly in the Note node, which behaves much more like traditional lightshow authoring.

## Hardware position

Aerolux's grid layout, SysEx output and MIDI export notes are modelled on the Launchpad Pro. Only the Launchpad Pro has been tested with the hardware output in Aerolux. The canvas model itself is device agnostic, and MIDI files exported from Kinetic follow the Launchpad Pro Drum Rack note layout with palette indices as velocities. If you connect another MIDI grid controller, Aerolux will happily list its output port, but the SysEx messages are Launchpad Pro messages and other devices may ignore them. See [Compatibility](compatibility/index.md).

## Where to go next

- [Getting started](getting-started/index.md) covers installation, first launch, connecting a device and a first complete lightshow.
- [Workflow](workflow.md) explains the usual production order.
- [Velocity](velocity/index.md), [Kinetic](kinetic/index.md), [Stage](stage/index.md) and [Airbot](airbot/index.md) document each editor.
- [Ambience](ambience/index.md) documents the live atmosphere engine.

Aerolux is not an official Novation product and it is not affiliated with Novation or any other hardware company.