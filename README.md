# mcp-drawthings (fork)

An MCP (Model Context Protocol) server for [Draw Things](https://drawthings.ai/), to generate and edit images locally on a Mac from an MCP client such as Claude Desktop.

This is a fork of [james-see/mcp-drawthings](https://github.com/james-see/mcp-drawthings) (MIT). It is not published on npm: build it from this repository.

## Differences from the original

| Area | Original | This fork |
|------|----------|-----------|
| Image size in `transform_image` | Not sent: the size set in the app is used, and Draw Things rejects a source image of a different size (HTTP 422) | `width` and `height` are read from the source image (PNG, JPEG, WebP) or can be given; they must be multiples of 64, otherwise a clear error suggests the nearest valid values |
| Unspecified parameters | The server forced its own defaults (`steps` 20, `cfg_scale` 7.5, `denoising_strength` 0.75, random seed, 512x512 for `generate_image`) | Only parameters you pass are sent: everything else keeps the value currently set in the Draw Things app |
| Checking the loaded model / LoRAs | Not possible | Optional `expect_model` and `expect_loras`: if the loaded model or LoRAs differ, nothing is generated and the error says what is loaded |
| Existing files | `output_path` was silently overwritten | An existing file is never replaced unless `overwrite: true`: a numeric suffix is added (`name_2.png`) and reported. The source image is never overwritten, even with `overwrite` |
| Result report | Echoed the defaults | Lists the parameters actually sent and the settings Draw Things really applied (read from the PNG metadata) |
| Repository | `node_modules` and `dist` committed | Not committed: install and build locally |
| `guidance_scale`, `strength` | n/a | Accepted as aliases of `cfg_scale`, `denoising_strength` |

Note on parameter names: the Draw Things API accepts `cfg_scale` and `denoising_strength` (they end up as "Guidance Scale" and "Strength" in the image metadata), so the tool keeps these names.

Note on defaults: a parameter you do not pass is left for Draw Things to fill in, and in practice Draw Things seems to keep the values of earlier API requests in its own settings (in testing, steps, guidance, strength and seed from a previous call showed up in the app and were reused by a later call that did not specify them). To get reproducible results, pass `steps`, `cfg_scale`, `denoising_strength` and `seed` explicitly, and use `applied_settings` in the result to see what was really used.

`get_config` returns the app's settings but, apart from the prompt, it does not reflect the parameters of the last request. To check what a generation really used, read `applied_settings` in the tool result (or the PNG metadata).

## Prerequisites

- macOS with Apple Silicon
- [Draw Things](https://drawthings.ai/) with the API Server enabled (port 7860 by default)
- Node.js 18 or later

## Install and build

```bash
git clone https://github.com/omarmilhouse/mcp-drawthings
cd mcp-drawthings
npm install
npm run build
```

## Configure your MCP client

Claude Desktop (`~/Library/Application Support/Claude/claude_desktop_config.json`). Use absolute paths: the app does not load your shell profile, so a Node installed through nvm must be given with its full path (`which node`).

```json
{
  "mcpServers": {
    "drawthings": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/mcp-drawthings/dist/index.js"]
    }
  }
}
```

Restart the app completely after changing the configuration.

## Available tools

### `check_status`

Check if the Draw Things API server is running and accessible.

### `get_config`

Get the current Draw Things configuration, including the loaded model and LoRAs.

### `generate_image`

| Parameter | Type | Description |
|-----------|------|-------------|
| `prompt` | string, required | Text description of the image |
| `width`, `height` | number | Multiples of 64. Default: the size set in the app |
| `model` | string | Model file name. Default: the loaded model |
| `negative_prompt`, `steps`, `cfg_scale` (alias `guidance_scale`), `seed`, `sampler` | | Default: the value set in the app |
| `output_path` | string | Where to save the image |
| `overwrite` | boolean | Replace an existing `output_path` (default: false) |
| `expect_model`, `expect_loras` | | Check the loaded model / LoRAs before generating |

### `transform_image`

Same parameters as `generate_image` (without `model`), plus:

| Parameter | Type | Description |
|-----------|------|-------------|
| `image_path` / `image_base64` | string | Source image (one of the two is required) |
| `denoising_strength` (alias `strength`) | number 0-1 | Default: the value set in the app |
| `width`, `height` | number | Default: the size of the source image |

If you pass a size different from the source image, Draw Things may reject the request: the source image must match the size sent.

`expect_model` matches the model file name (or part of it, case-insensitive). `expect_loras` is a list of `{ "file": "...", "weight": 1 }` (`weight` is optional); the loaded LoRAs must be exactly these, and an empty list means no LoRA.

## Environment variables

| Variable | Default | Description |
|----------|---------|-------------|
| `DRAWTHINGS_HOST` | `localhost` | Draw Things API host |
| `DRAWTHINGS_PORT` | `7860` | Draw Things API port |
| `DRAWTHINGS_OUTPUT_DIR` | `~/Pictures/drawthings-mcp` | Folder for images saved without `output_path` |

## Development

```bash
npm install
npm run build   # compile to dist/
npm run dev     # watch mode
```

## Troubleshooting

- **Cannot connect to Draw Things API**: make sure Draw Things is running with the API Server enabled and that the port matches.
- **422 "init_images height doesn't match"**: the source image size and the size sent to Draw Things differ; use the default (size taken from the image) or resize the image.
- **Permission errors saving images**: check that the output folder is writable (`DRAWTHINGS_OUTPUT_DIR`).

## License

MIT, as the original. See `LICENSE`.

## Related projects

- [james-see/mcp-drawthings](https://github.com/james-see/mcp-drawthings) - the original server this fork is based on
- [Draw Things](https://drawthings.ai/)
- [Model Context Protocol](https://modelcontextprotocol.io/)
