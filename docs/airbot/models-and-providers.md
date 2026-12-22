# Models and providers

Airbot can run a local model through `llama.cpp` or connect to an external OpenAI-compatible API endpoint. Both **Advise** and **Fix** in Kinetic use whichever provider you configure in [Settings](configuration.md).

## Setting up the local model

Select **Set up model** in the Airbot panel or **Settings > AI Model** to download the local `llama.cpp` inference engine for your operating system alongside a **Gemma 4** model and its `mmproj` vision projector. All files are saved inside Aerolux's application data folder. Local setup requires GPU acceleration — if no compatible GPU is detected, setup halts before downloading anything.

* **Resuming interrupted downloads:** Aerolux downloads the engine and model files as separate stages. If setup is interrupted, run it again — already completed files remain intact, while the interrupted file restarts from the beginning.
* **Managing local files:** Use the model controls to start or stop the local server, or delete the downloaded model files (deleting the model leaves the `llama.cpp` engine installed).

## Local Fix eligibility

When using the **Local** provider, **Fix** checks your system hardware before enabling a run:

* **Usable memory:** At least **6 GB** available.
* **Free disk space:** Enough room for the estimated **3.5 GB** model plus a **1 GB** buffer.
* **Inference speed:** At least **8 tokens per second** measured on your hardware (**Fix** stays disabled until a speed benchmark finishes).

If your machine fails any check, the panel lists the specific issues and provides a manual override requiring confirmation. Neither **Advise** nor **External** provider runs are subject to this local hardware gate — external providers rely on endpoint capability checks instead.

## Configuring an external endpoint

In **Settings > AI Model**, enter your endpoint's **base URL** and **model name**. Aerolux probes `/v1/models` when testing the connection and sends chat requests to `/v1/chat/completions`.

* **Tool-calling requirement:** Kinetic tool runs require tool calling. Aerolux tests tool support when connecting and rejects endpoints that fail the probe for Kinetic tool runs, as well as any endpoint reporting a context window smaller than **16,384 tokens**.
* **Fallback modes:** Endpoints without native tool calling can still run if they pass Aerolux's prompt-based tool probe. For local models without tool support, **Advise** also offers a plain-response fallback without graph inspection tools — see [Advise](effort-levels/advise.md).
* **Velocity panels:** Velocity's Airbot panels use grammar-constrained output formats rather than tool calling, so they work even on endpoints without tool support.

## Data sent to an external provider

When **External** is active, Airbot transmits your prompt alongside the workspace context required to answer it — including graph summaries, selected node parameters, matched documentation excerpts, tool arguments, and tool results. Connect only to endpoints you trust. API keys are stored in your operating system's keychain and transmitted solely to verified `HTTPS` or private-network endpoints — see [Configuration](configuration.md).

## Reviewing Kinetic changes

Regardless of your chosen provider, Airbot always edits a separate copy of your node graph. Review every proposed fix and load it into your project manually; Aerolux validates the graph before applying changes, and a single Kinetic undo step reverts the entire load.