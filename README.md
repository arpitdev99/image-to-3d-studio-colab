# Image to 3D Studio — Headless Google Colab Backend

Public 1-click Google Colab launcher for **Image to 3D Studio** by [Arpit](https://github.com/arpitdev99).

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/arpitdev99/image-to-3d-studio-colab/blob/main/image_to_3d_studio_colab_connector.ipynb)

## Headless Architecture Audit
`image_to_3d_studio_colab_connector.ipynb` is a **100% headless REST & MCP API server** (2 cells: launcher markdown + Python backend, **0** Gradio/Streamlit/ipywidgets/blocking `input()` calls):
- **44 FastAPI REST routes** (auth via `Authorization: Bearer <API_KEY>` or `X-API-Key: <API_KEY>`)
- **11 MCP tools** (`POST /mcp`): `get_help`, `get_status`, `list_models`, `create_3d_job`, `get_3d_job`, `cancel_3d_job`, `create_3d_batch`, `get_3d_batch`, `cancel_3d_batch`, `image_to_3d`, `reexport_3d_job`
- **Newly added REST endpoints:**
  - `GET /api/v1/preprocessors` (public) — List registered zero-GPU image preprocessors
  - `GET /api/v1/queue` (auth) — Live queue counts, pending depth, GPU busy flag, and active job summary
  - `POST /api/v1/jobs/cancel-all` (auth) — Emergency stop cancelling all queued/running jobs and interrupting ComfyUI
  - `GET /api/v1/jobs/{job_id}/progress` (auth) — Lightweight progress, ETA, and `queue_position` polling endpoint
  - `GET /metrics` (auth) — Prometheus-compatible runtime metrics (`st3d_jobs_total`, `st3d_active_jobs`, `st3d_gpu_busy`, `st3d_disk_free_bytes`, `st3d_uptime_seconds`)
  - **HTTP `Range: bytes=start-end`** (`206 Partial Content` + `Accept-Ranges: bytes`) resumable downloads on `GET /api/v1/files/{filename}`
- **All 7 registries active:**
  - `MODEL_REGISTRY`: 6 models (`trellis2`, `pixal3d`, `triposplat`, `direct3d_v3`, `triposg`, `triposr`)
  - `BG_REMOVERS`: 5 background removers (`birefnet`, `birefnet_v2_lite`, `birefnet_v2`, `ben2`, `none`)
  - `HELPER_REGISTRY`: `MoGe`
  - `PRESET_REGISTRY`: 7 workflow presets (`game_prop`, `character_mixamo`, `hero_product`, `game_quad_ready`, `print_sharp`, `print_mit_only`, `fast_draft`)
  - `QUALITY_PROFILES`: 4 quality tiers
  - `EXPORT_FORMATS`: 10 formats (`glb`, `mixamo_zip`, `obj_zip`, `stl`, `3mf`, `ply`, `usdz`, `quad_obj`, `quad_glb`, `fbx_blender`)
  - `PREPROCESS_REGISTRY`: `delight` (zero-GPU photo delighting)

## Cancellation & Stop Controls
- **Single job:** `DELETE /api/v1/jobs/{job_id}` (sets `cancel_event`, clears ComfyUI queue via `POST /queue {"clear": true}`, sends `POST /interrupt`)
- **All jobs (emergency stop):** `POST /api/v1/jobs/cancel-all`
- **Batch:** `DELETE /api/v1/batches/{batch_id}`
- **Free GPU VRAM:** `POST /api/v1/system/free-vram` (guarded by `GPU_LOCK`)
- **Prune expired files:** `POST /api/v1/system/prune`
- **Disconnect Colab GPU runtime:** `POST /api/v1/system/disconnect` with `{"confirm": true}`

## Recent Production Hardening
- Prefer dedicated `_WEBHOOK_SECRET` over `API_KEY` when signing outbound webhooks
- Dedicated `_webhook_pool` separate from CPU `_export_pool` with clean shutdown
- Streaming disk-tempfile `ZIP_STORED` bundle downloads (4.61× faster on 8 MB, no 2× RAM copy)
- `scipy.ndimage.gaussian_filter` fast path in `_gaussian_blur_f32()` (NumPy fallback)
- UTF-8 safe `hmac.compare_digest()` in `_check_auth()`
- CGNAT `100.64.0.0/10` blocked in `_is_safe_ip()` SSRF check
- `"not enough gpu memory"` classified as HTTP `503 OUT_OF_MEMORY`
- `_verify_public_url()` returns `False` on timeout (no DNS-only false positive)
- Cgroup-aware `ram_info_gb()`, `probe_gpu()` CUDA smoke test + `arch_list`, safe `cpu_export_workers` sizing on 2-vCPU T4
- Removed dead duplicate block inside `_ensure_triposg()`
- Updated `GET /llms.txt` with Cancellation & Stop Controls documentation

## Docs Endpoints (Live Session)
- `GET /health` — GPU & tunnel readiness
- `GET /llms.txt` — Quick API & stop-controls reference
- `GET /llms-full.txt` — Full API reference
- `GET /api/v1/capabilities` — Machine-readable capabilities JSON
- `GET /api/v1/help` — Structured JSON guide
