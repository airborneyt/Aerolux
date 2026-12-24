# Airbot problems

Airbot failures fall into local model setup, external endpoint, capability gating, and graph validation groups. The Airbot panel status text and activity log usually name the group. See [Airbot](../airbot/index.md) for configuration.

## Local model will not start

Errors you may see include:

- Hardware acceleration is required for Airbot.
- No supported acceleration backend detected.
- Not compatible, no GPU acceleration available.
- The Airbot model did not respond to its health check.
- Model download failed, followed by the underlying error.

Local Airbot needs GPU acceleration through Metal, CUDA or Vulkan as detected by Aerolux. It will not run on CPU only. The compatibility checker in Settings explains the detected GPU, memory and verdict scoring, and records a declared VRAM value when backend detection cannot supply one, notably on Apple Silicon unified memory systems.

If the model is not set up yet, use Set up model in the Airbot server controls. It downloads the llama.cpp engine first, then the model. Downloads restart from scratch if interrupted. There is no resume for the local engine or model download in this build.

If the server starts then fails its health check, stop it, then start it again. Persistent health check failures are usually memory pressure from other applications. Close other large applications before retrying. The server log is kept in the application data logs folder for llama-server.log.

## Fix mode is disabled locally

Local Fix is hardware gated. Aerolux measures whether the machine meets minimum memory, disk and generation speed thresholds for reliable repair work. Thresholds are 6 GB usable memory, enough disk for the model estimate plus margin, and at least 8 tokens per second measured generation speed.

If Fix is disabled, you can:

- Run Check speed in Airbot to measure current generation speed.
- Enable the override after reading the warning. The override requires confirmation because results may be slow or unreliable on that hardware.
- Use an external endpoint instead. External provider selection bypasses local eligibility checks entirely.
- Use Advise mode, which has no equivalent local hardware gate for asking questions, although a very slow machine will still answer slowly.

Advise is the default mode and remains available when Fix is gated.

## External endpoint will not connect

Check, in order:

1. Base URL format. It must be an http or https URL without spaces. Aerolux appends /v1/chat/completions and probes /v1/models.
2. Model name spelling. The model identifier must match what the endpoint serves.
3. Reachability. Aerolux distinguishes could not reach the endpoint from reachable but no tool calling detected. The second message means the server answered, but Airbot cannot use it for graph work because the model did not pass tool calling probes.
4. Context window. Known context windows below 16384 tokens are refused. Ask messages include graph summaries and tool results, and Aerolux trims older tool results before refusing, but a request that still does not fit returns a context too large error. Shorten the goal or choose a larger context model.

External API keys are stored in the operating system keychain. After entering a key in Settings, leave the field to save it. The field does not reveal a saved key; its masked placeholder indicates that one is stored. If requests receive an authorisation error, check that the endpoint accepts the key and that it is still present in the keychain. See [Models and providers](../airbot/models-and-providers.md).

## Airbot refuses to run in Kinetic

Run starts can refuse before any model call when:

- The provider is unreachable.
- Native tool calling was not detected and the prompt fallback probe also failed. Advise has a one-shot plain completion exception when context allows it, which returns an answer without tools.
- The context window is below 16384 where known.
- The request is still too large after trimming tool results and older turns. System prompt and goal are always kept, so very large graphs plus a long goal can exceed even a large window.

## A proposed result will not load

A Kinetic result can be loaded only when final validation has no errors, the graph path it was built on still exists, and the live graph fingerprint has not changed since the run started. Fingerprint divergence means the graph moved under the run, typically because you edited it while Airbot was working. The remedy is to rerun Airbot on the current graph.

Fix results with unresolved errors cannot be applied. Read the remaining validation findings in the result view. Often the independent repair pass already removed dangling wires, unknown nodes and invalid parameters, and the remaining items need a manual decision, for example deleting a node you actually wanted to keep.

Cancelled runs and interrupted batches cannot be loaded. Stop is cooperative between turns and tool calls. The native request may still finish in the backend after the interface stops waiting, which can consume resources once. However, it does not commit anything on completion.

## Velocity Airbot panels do nothing

Both Velocity Airbot panels require a ready runtime. Local mode needs the model set up, downloaded and started, with GPU acceleration available. External mode needs a reachable endpoint. When the runtime is not ready, the panels show a banner and disable controls. Load the model from the Airbot panel at the bottom of the screen once Airbot has been opened in Kinetic, or configure and test the external endpoint in Settings.

Attached images in the local generative panel require the vision projector file. If the panel warns that no mmproj was found, generation may still proceed textually, but the image will not be understood as an image. Complete the local setup download, which includes the projector, before relying on image prompts.
