# Configure Airbot

Open **Settings > AI Model** to select an Airbot provider and adjust its parameters.

## Choosing a provider

* **Local:** Runs a `llama.cpp` model directly on your computer.
* **External:** Sends requests to an OpenAI-compatible API endpoint that you configure. When using an external provider, that service determines Airbot's capability and reliability.

Switching between providers resets your active model connection — reconnect before starting a new Airbot run.

## Local sampling

The sampling parameters below apply only to the **Local** model and take effect on your next message. **Temperature** and **Top P** appear directly in the panel, while the remaining controls sit under **Advanced sampling**:

| Setting | Default | Valid range |
| --- | ---: | ---: |
| `temperature` | `0.4` | `0` to `2` |
| `top_p` | `0.95` | `0` to `1` |
| `top_k` | `40` | `0` to `200` (`0` disables) |
| `min_p` | `0.05` | `0` to `1` |
| `repeat_penalty` | `1.1` | `1` to `2` |
| `presence_penalty` | `0` | `-2` to `2` |
| `frequency_penalty` | `0` | `-2` to `2` |

Entering a value outside its valid range reverts that setting to its default, and **Reset** restores all sampling parameters to their defaults. You can also set up, start, stop, or delete the downloaded local model directly from the server controls in **Settings** — see [Models and providers](models-and-providers.md).

## External endpoint

To connect an external provider, enter the endpoint's **base URL** and **model name**. Aerolux sends chat requests to `/v1/chat/completions` and tests availability against `/v1/models`.

* **Transport security:** Base URLs must use `HTTPS` unless they point to a loopback, private, or LAN address — Aerolux rejects public endpoints over plain `HTTP`.
* **Connection verification:** Select **Check connection** to verify that the endpoint is reachable and supports the tool calling required for Kinetic runs. See [Models and providers](models-and-providers.md) for capability checks and fallback behaviour.

## API key and data handling

* **API key storage:** Type your key into the API key field and click outside the field to save it securely in your operating system's keychain. Once saved, the field appears masked and Aerolux never displays the raw key again; clearing the field deletes the stored key. Aerolux sends the key as a bearer token subject to the `HTTPS` and private-host rules above.
* **Privacy and data flow:** With **External** selected, Airbot sends your prompt, relevant documentation excerpts, and workspace context to the configured endpoint. With **Local** selected, all inference stays on your computer (internet access is only used when downloading the inference engine and model files during setup). See [Documentation knowledge, live context, history and actions](knowledge-context-and-actions.md).