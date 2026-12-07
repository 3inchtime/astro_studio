<p align="center">
  <img src="src/assets/logo.png" alt="Astro Studio" width="360" />
</p>

<h1 align="center">Astro Studio</h1>

<p align="center">
  A desktop platform for connecting the image generation APIs you choose
  <br />
  Freedom to plug in the third-party image generation services that fit your workflow.
</p>

<p align="center">
  <strong>English</strong> · <a href="./doc/README.zh-CN.md">简体中文</a> · <a href="./doc/README.zh-TW.md">繁體中文</a> · <a href="./doc/README.ja.md">日本語</a> · <a href="./doc/README.ko.md">한국어</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS-lightgrey" alt="Platform" />
  <img src="https://img.shields.io/badge/Product-AI%20Image%20Studio-5b7cff" alt="Product" />
  <img src="https://img.shields.io/badge/License-MIT-green" alt="License" />
</p>

---

Astro Studio is a desktop platform built for AI image creation. Its goal is not to lock you into a single model provider, but to give you a cleaner way to connect third-party image generation APIs and manage different services, models, and ongoing creative work from one place.

It is designed to solve more than a single generation request. The real focus is turning image generation into a stable, usable, long-term creative workflow.

## Product Positioning

Astro Studio is not a single-model demo shell, and it is not just another web tool optimized for one-off image outputs.

It is closer to a creator-owned image generation workspace:

- You can freely configure third-party image generation APIs
- You can bring different providers into one desktop entry point
- You can generate, review, filter, favorite, and continue editing in the same space
- You can turn your creative history into a long-term, manageable asset library

If you do not want your workflow tied to a single platform, Astro Studio is built for exactly that way of working.

## Create an image series in Design mode

Open **Canvas → Design mode** to keep an existing layout, describe a new one, or start with photos, reference views, sketches or a GLB. Calibrate the views, resolve conflicting measurements, confirm the model and save camera positions. Export the reviewed geometry and its embedded materials as a GLB to reuse it in another project. Generate and review alternate visuals for each view while sharing the same layout.

Add, group and reorder text, images and logos directly on the H5 preview. Export a single PNG, export the whole series as a ZIP or save an independent editable copy. Saved models, camera capture and GLB export work offline.

In **3D modeling → LLM**, select an image-capable service, describe the object, and optionally add reference photos. **Generate model** creates an editable Three.js program. The service reviews renders from two viewpoints and can revise its code. Continue with another instruction, or open **Three.js source** to edit and apply the code yourself. Confirm the model to save a revision for camera shots and export. This staged modeling and visual review workflow is inspired by [img2threejs](https://github.com/img2threejs/img2threejs).

**Advanced editing** contains the drawing calibration and manual part tools. Choose a text or multimodal service when generating or editing an **AI layout**. The workspaces remember their choices separately and can share the same saved service. When adding or editing a service, use **Fetch models** to retrieve the available IDs and their declared image capabilities, or enter an ID manually. Image rendering uses the image provider selected for the view.

For a bent-tube chair, import front, side and top drawings, set a known length and mark their shared origin. **Fit a bent-tube chair to three views** builds an editable local template from the measured outer dimensions. Internal joints and the initial tube diameter are estimates. A configured vision model can also propose parts from the original views. Select the armrests, compare the original with the model in the same view or inspect the silhouette differences, and preview a manual or AI correction. Changing the centerline span preserves the circular tube diameter. Confirm the revision to export its GLB.

**Inspect the reconstruction.** Compare up to three calibrated reference views with registered model renders. Select a finding to open its part and drawing. Profiled panels support elliptical through-holes. Revisions preserve editable paths, diameters and surface finishes. GLB exports contain the resulting geometry and materials.

**Check armrest width.** In a calibrated front view, select both rails or a continuous U-rail and place the measurement band across the outer edges. Choose the measured drawing width or enter the manufacturer's dimension. Preview a measured correction or ask the modeling service to read both images. The editor rebuilds the geometry, compares absolute errors and offers an improved symmetric correction for explicit approval. The accepted measurement is saved with the model revision.

## Compatibility Progress

- [x] `gpt-image-2.6-flare`, `gpt-image-2.6-sunburst`, plus GPT Image 2 / 2.5
- [x] `nano banana`
- [x] `nano banana 2`
- [x] `nano banana pro` (GA)
- [x] `nano banana 2.1`
- [x] `grok-imagine-image-2.0`
- [x] Seedream 5.0 Pro / Flash
- [ ] More third-party image generation APIs

## Why This Product Exists

Many AI image products focus heavily on model capability, but give much less attention to what happens after the image is generated:

- History becomes messy very quickly
- Good results are hard to organize
- Iteration is awkward once context is lost
- Switching providers often means relearning the whole workflow

Astro Studio tries to reorganize those scattered steps and turn image generation from isolated experiments into a continuous creative process.

## Core Value

### Open Connection

Astro Studio is not centered around a preset platform. It supports configurable API keys, base URLs, and model endpoints so you can connect third-party image generation services on your own terms.

### Unified Entry Point

Whether you use official services, proxy gateways, or compatible third-party providers, the goal is to keep everything inside one desktop interface instead of splitting your work across multiple dashboards.

### Built For Ongoing Creation

It focuses on more than successful generation. History, review, favorites, continued editing, and later iteration all matter, so your output does not disappear the moment it is created.

### Desktop-First Experience

Compared with browser tools, Astro Studio emphasizes stability, focus, and repeat use. It is meant to feel like a creative workspace you open every day, not just a webpage you visit occasionally.

## Who It Is For

- Designers, illustrators, and content creators who generate images frequently
- Individuals or small teams using more than one image generation service
- People who want freedom to switch API providers without platform lock-in
- Users who want their history, favorites, assets, and configuration to live in a long-term desktop environment

## What You Can Do With It

- Start image generation quickly from a prompt
- Switch **Generate → Nodes** to connect prompts and reference images. Run an image generator, then choose **Create variation** on its result to branch into another edit. The conversation keeps its node layout on this device.
- Connect your own third-party image generation APIs
- Create one consistent entry point across services and models
- Browse your full history and revisit past creative outputs
- Favorite images and organize them into folders
- Continue editing and iterating from existing images
- Search past results more efficiently
- Manage the full creative process in a more stable desktop environment

## Feature Screenshots

| Generate Images | Extract Prompts |
| --- | --- |
| <img src="./doc/pics/generate.png" alt="Generate images" /> | <img src="./doc/pics/extract-prompt.png" alt="Extract prompts from images" /> |

| API Management | Project Management |
| --- | --- |
| <img src="./doc/pics/api-management.png" alt="API management" /> | <img src="./doc/pics/project-management.png" alt="Project management" /> |

## Current Experience Highlights

- Custom API connection
- Image generation and continued editing
- Persistent conversation history
- Gallery browsing
- Favorites organization
- Trash and recovery flow
- Local creative management

## What We Believe

Astro Studio believes the future of image creation tools should not be limited to being an accessory for a single model. It should be a more neutral, open, and durable platform.

Models will change. Providers will change. Interfaces will change. But creators should not lose control of their workflow every time the ecosystem shifts.

That is why Astro Studio is built to return choice to the user:

- Choose who to connect
- Choose how to work
- Choose how to preserve creative history
- Choose how to organize your asset world

## Get It

Download the installer for your platform from [Releases](https://github.com/3inchtime/astro_studio/releases).

After first launch, complete your API configuration and Astro Studio is ready to serve as your unified desktop entry point for third-party image generation services.

## Build Locally

If you want to run Astro Studio from source, prepare the local toolchain first:

- Node.js `22+`
- npm `11+`
- Rust stable toolchain
- Platform dependencies required by Tauri on your OS

Install dependencies:

```bash
npm install
```

Start the desktop app in development mode:

```bash
npm run tauri dev
```

On macOS, you can install dependencies, fetch Rust crates, compile, and start from source with one command:

```bash
./scripts/start-macos-source.sh
```

To build a runnable macOS app bundle from source:

```bash
./scripts/build-macos-source.sh
```

If you only want to run the frontend in the browser:

```bash
npm run dev
```

Create production builds:

```bash
npm run build
npm run tauri build
```

Current automated GitHub releases publish Windows artifacts. If you build macOS locally for your own use, the app can run normally on your machine, but public distribution still requires Apple signing and notarization.

## Roadmap

- [ ] Add support for more third-party image generation services
- [ ] Improve the multi-provider switching experience
- [ ] Build stronger project-based creative management
- [ ] Expand image editing and reference-image workflows
- [ ] Continue refining favorites, filtering, and asset organization

## License

This project is licensed under the [MIT License](LICENSE).

## Image engine configuration

| Provider | Models | Default API base URL |
| --- | --- | --- |
| OpenAI | GPT Image 2.6 Flare / Sunburst, GPT Image 2 / 2.5 | `https://api.openai.com/v1` |
| Google | Nano Banana, Nano Banana 2 / Pro (GA), Nano Banana 2.1 | `https://generativelanguage.googleapis.com/v1beta/models` (legacy models); `https://generativelanguage.googleapis.com/v1beta` (2.1 Interactions) |
| xAI | Grok Imagine Image 2.0 | `https://api.x.ai/v1` |
| Volcengine Ark | Seedream 5.0 Pro / Flash | `https://ark.cn-beijing.volces.com/api/v3` |

Configure each model's API key and named provider profiles in **Settings → Model configuration**. Custom base URLs and full generation/edit URLs must implement that provider's native protocol. Grok edits use JSON, OpenAI edits use multipart, and Seedream generation and edits share `/images/generations`. Local reference images are sent as inline data; no public image hosting is needed.

The composer shows only model-supported controls. GPT Image 2.5 / 2.6 support `xhigh` and `max`; Google and Grok separate aspect ratio from resolution. Seedream Pro/Flash offer `1K`, `1.5K`, `2K`, and `auto`, PNG/JPEG output, and at most 10 reference images. Grok supports up to 5 references. Google and Seedream requests produce one image per submission in this release; no automatic paid fan-out is performed.

New installations default to GPT Image 2.6 Flare. Existing model selections and legacy GPT Image 2 configuration are retained. Retired Google preview IDs resolve to GA models; only exact official default URLs are upgraded automatically. Custom gateway URLs and submitted job snapshots remain unchanged. Persisted responses can be recovered locally without resubmitting image generation.

Official protocols: [OpenAI](https://developers.openai.com/api/docs/guides/image-generation), [Google](https://ai.google.dev/gemini-api/docs/image-generation), [xAI](https://docs.x.ai/developers/model-capabilities/images/generation), [Seedream](https://docs.volcengine.com/docs/ark/seedream-5-0-pro?lang=en).

### Studio workbench refresh (v0.0.32)

The frontend now uses a consistent desktop workbench layout across generation, prompt extraction, canvas, projects, gallery, favorites, trash, and settings. Navigation and context panels adapt to smaller windows, with keyboard-resizable sidebars and compact detail drawers. Switch between Day mode and Night mode from the navigation rail or Settings. Astro Studio remembers your choice and supports eight interface languages.

The generation composer separates reference images, prompt input, and actions, with common parameters visible and advanced controls collapsed. Enter adds a new line; Cmd/Ctrl+Enter submits outside IME composition. Dialogs restore focus, Escape closes only the top dialog, failed saves retain edits, and stale responses cannot overwrite feedback after navigation.

### GPT Image 2.6 (v0.0.31)

Flare and Sunburst now expose image complexity, SVG vector output (including transparent backgrounds), animated GIF output, markup-guided edits, masks, JPEG/WebP compression, up to ten outputs, and streaming partial previews. Advanced controls are available in the composer and for supported canvas edits. SVG is generation-only and always produces one image; GIF supports 2–16 frames and frame delays of at least 20 ms (encoded delay caps at 655,350 ms). New format controls are preserved through retries and recovery.

GIF access and SVG author model selection depend on your provider/account. Original GIF/SVG files are preserved when exporting. The canvas shows GIFs as still frames; open the original to play them. SVG rendering accepts a bounded static subset. See [supported options, constraints, and validation](doc/gpt-image-2.6.md).

## Reliability features

Generation recovery, reusable generation recipes, original-image batch export, portable library backups with rollback, and non-generating provider diagnostics are described in [the usage and validation notes](RELIABILITY.md).
