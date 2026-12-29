# Image to 3D Studio — Google Colab GPU Connector

Turn any single photo into a textured, ready-to-use 3D model using your own **free Google Colab GPU** — **zero logins, zero API keys, zero server fees.**

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/arpitdev99/image-to-3d-studio-colab/blob/main/image_to_3d_studio_colab_connector.ipynb)
&nbsp;
[![Live Web Studio](https://img.shields.io/badge/Live%20Studio-image--to--3d--studio.pages.dev-e5a03c)](https://image-to-3d-studio.pages.dev/)

By **Arpit** · [github.com/arpitdev99](https://github.com/arpitdev99)

---

## Quick Start (3 Easy Steps)

1. **Open the notebook** — Click the **Open In Colab** badge above.
2. **Select a GPU** — In Colab, go to **Runtime → Change runtime type** and select a GPU (**T4** works on free Colab with `Fast`; **L4 / A100 / G4 / H100** are faster). *Do not choose CPU or TPU.*
3. **Run & connect** — Click **▶ Run** on **Launch Image to 3D Studio**. Once the status card shows **Ready** (~2–3 minutes on first start), click **Open Image to 3D Studio** to launch the web app auto-connected to your Colab GPU.

> **Tip:** Want to preview a local `.glb` file without a GPU? Open [image-to-3d-studio.pages.dev](https://image-to-3d-studio.pages.dev/) directly and drag & drop your file.
> When you're finished, click **Runtime → Disconnect and delete runtime** to stop your GPU and shut down the temporary tunnel.

---

## What It Does

1. **Automatic Background Removal** — Cleanly isolates your subject (keeps PNG transparency; optional zero-GPU photo delighting preview).
2. **Single-Image 3D Generation** — Builds a 3D mesh with full PBR textures (base color, roughness, metallic, normal, ambient occlusion).
3. **Interactive 360° Studio Viewer** — Inspect models in PBR, Wireframe, Clay, Normals, or Base Color modes with lighting presets and screenshots.
4. **Fast Direct Exports** — No Blender download required by default (~35s default model download).
5. **Temporary Headless REST API** — Starts a zero-login HTTPS tunnel (`trycloudflare.com` with `localhost.run` fallback) protected by a fresh per-session Bearer key (`st3d_...`).

---

## GPU Speed Guide

| Rank | GPU | VRAM | Recommended Preset | Typical Speed (`Fast` → `Balanced`) |
| :---: | --- | --- | --- | --- |
| 1 | **H100** | 80 GB | `High` / `Ultra` | Fastest overall |
| 2 | **G4 (RTX PRO 6000)** | 96 GB | `Ultra` (4K textures) | Best for max detail |
| 3 | **A100** | 40 / 80 GB | `High` / `Ultra` | Very fast |
| 4 | **L4** *(Recommended)* | 24 GB (~22.5 GB usable) | `Balanced` / `High` | ~45–90s |
| 5 | **T4** *(Free tier)* | 15 GB | `Fast` (default) | ~35–75s |

---

## 1-Click Workflow Presets

You can pick a preset in the Studio (or pass `preset` to the REST API) and still customize any model, quality level, export format, or any of the **26 advanced override keys** on top.

| Preset | Model | Quality | Formats | Best For |
| --- | :---: | :---: | --- | --- |
| **`game_prop`** | `trellis2` | `Balanced` | `glb`, `obj_zip` | Unity / Unreal / Godot / web game props (delighting + normal/AO) |
| **`character_mixamo`** | `trellis2` | `Balanced` | `glb`, `mixamo_zip` | Mixamo auto-rigging (1.75 m tall, Y-up, `+Z` front) |
| **`hero_product`** | `pixal3d` *(lazy)* | `High` | `glb`, `usdz` | Exact 1:1 photo alignment, product shots & iOS AR (`auto_fov`) |
| **`game_quad_ready`** | `pixal3d` *(lazy)* | `Balanced` | `glb`, `quad_obj`, `quad_glb` | Blender / Maya clean quad edge-flow topology |
| **`print_sharp`** | `direct3d_v3` *(lazy)* | `Balanced` | `stl`, `3mf`, `glb` | Sharp watertight SDF 3D prints & mechanical parts |
| **`print_mit_only`** | `triposg` *(lazy)* | `Balanced` | `stl`, `3mf`, `glb` | 3D prints with strictly MIT + Apache-2.0 weights (no DINOv3) |
| **`fast_draft`** | `triposplat` *(lazy)* | `Fast` | `glb` | Free T4 / low-VRAM rapid concept previews |

---

## Commercial-Safe Models

Every default model and core export tool allows commercial use — no gated Hugging Face tokens or non-commercial weights required.

| Model | Download | PBR? | Speed | Best For |
| --- | :---: | :---: | :---: | --- |
| **`trellis2`** *(default)* | ~7.1 GB | Full PBR | Balanced | Best all-rounder for games, web, AR, characters |
| **`pixal3d`** *(lazy)* | +6.3 GB *(shares VAEs)* | Full PBR | Balanced | Tightest pixel alignment for products & hero props |
| **`triposplat`** *(lazy)* | +3.1 GB | Color mesh | Fast | Low-VRAM / rapid Gaussian Splat concept previews |
| **`direct3d_v3`** *(lazy)* | +4.5 GB | Shape only | Slow (2-stage) | Sharp watertight SDF refinement for 3D printing / CAD |
| **`triposg`** *(lazy)* | +3.0 GB | Shape only | Fast | Standalone MIT + Apache-2.0 solid sculpts |
| **`triposr`** *(lazy)* | +1.6 GB | Vertex color | Ultra Fast | Quick silhouette checks in seconds |

**Background Removers:** `birefnet` *(default, 444 MB)* · `birefnet_v2_lite` *(lazy, 70 MB)* · `birefnet_v2` *(lazy, 580 MB)* · `ben2` *(lazy, MIT)* · `none` *(pre-masked RGBA)*.

---

## Export Formats

| Format | Default? | Best For | Notes |
| --- | :---: | --- | --- |
| **`.GLB`** | Yes | Web, Godot, Unity, Unreal, Blender | Grounded on `Y=0`, full PBR maps preserved |
| **`Mixamo .ZIP`** | Yes | Mixamo auto-rigging | Flat ZIP (`model.obj` + `model.mtl` + `albedo.png`), Y-up, `+Z` front, 1.75 m |
| **`.OBJ .ZIP`** | Optional | Universal 3D tools | Flat OBJ + MTL + textures at original scale |
| **`.STL`** | Optional | 3D printing (Prusa, Cura, Bambu) | Binary STL, Z-up, mm-scaled, watertight check |
| **`.3MF`** | Optional | Modern 3D printing slicers | Compact mm-scaled solid mesh |
| **`.PLY`** | Optional | Research, point clouds, sculpting | Mesh with vertex colors when available |
| **`.USDZ`** | Optional | iOS AR Quick Look & RealityKit | Best-effort OpenUSD export with unpacked PBR |
| **`.OBJ` (Quad)** | Opt-in lazy | Blender / Maya retopology | True quad faces via `pyinstantmeshes` / `AutoRemesher` |
| **`.GLB` (Quad-Flow)** | Opt-in lazy | Game engines & web viewers | Quad-remeshed edge flow exported as glTF 2.0 triangles |
| **`.FBX` (Blender)** | Opt-in only | Older Mixamo / 3D pipelines | Downloads Blender only if explicitly enabled |

---

## Headless REST API Overview

When the Colab cell finishes starting, it displays your temporary **Base URL** and **Session Key** (`Authorization: Bearer st3d_...`).

- **Discovery & docs:** `GET /health`, `GET /llms.txt`, `GET /llms-full.txt`, `GET /api/v1/capabilities`, `GET /api/v1/presets`, `GET /api/v1/models`, `GET /api/v1/exports`, `GET /api/v1/help`
- **Preprocessing (zero GPU):** `POST /api/v1/preprocess` (photo delighting preview)
- **Single & batch jobs:** `POST /api/v1/jobs`, `GET /api/v1/jobs/{job_id}`, `GET /api/v1/jobs/{job_id}/events` (SSE), `POST /api/v1/batches`
- **Re-export (CPU-only):** `POST /api/v1/jobs/{job_id}/export` (add formats/scales including lazy `quad_obj` / `quad_glb` without re-running the GPU)
- **Downloads & cleanup:** `GET /api/v1/files/{filename}`, `DELETE /api/v1/files/{filename}`, `GET /api/v1/jobs/{job_id}/bundle.zip`, `GET /api/v1/batches/{batch_id}/bundle.zip`
- **Runtime & live config:** `GET/PATCH /api/v1/config` (incl. `idle_shutdown_minutes`), `GET /api/v1/system/status`, `POST /api/v1/system/free-vram`, `POST /api/v1/system/prune`, `POST /api/v1/system/disconnect` (`{"confirm": true}`)

### Session Limits & Security
- **No saved credentials:** No API key or tunnel URL is stored in this repository or notebook. Every session generates a fresh token.
- **Temporary links:** Tunnel URLs stop working when the Colab runtime disconnects, restarts, or the key is rotated.
- **Auto-expiry:** Generated 3D files and previews expire automatically after **60 minutes**.
- **Upload limits:** Max **25 MB** per image, max **16 images** per batch.
- **Idempotency:** Send an `Idempotency-Key` header on retries to avoid duplicate jobs.

---

## License & Attribution

Copyright © 2026 **Arpit** · [github.com/arpitdev99](https://github.com/arpitdev99)

- **TRELLIS.2**, **Pixal3D**, **TripoSplat**, **Direct3D-v3**, and **BiRefNet-v2** use Meta's **DINOv3** vision encoder under the Meta DINOv3 License (*Built with DINOv3*). Review the DINOv3 license terms if redistributing model weights.
- **TripoSG** (`MIT` + DINOv2 `Apache-2.0`), **TripoSR** (`MIT` + DINOv1 `Apache-2.0`), **BEN2** (`MIT`), and **MoGe** (`MIT`) have no DINOv3 dependency.
- **ComfyUI** is used strictly as the execution engine (`GPL-3.0`); generated 3D outputs belong to you.
