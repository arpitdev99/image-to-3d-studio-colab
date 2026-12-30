# Image to 3D Studio — Google Colab GPU Backend

Turn any single photo into a textured, ready-to-use 3D model using a free or Pro Google Colab GPU — connected directly to the **Image to 3D Studio** web app.

Created by [Arpit](https://github.com/arpitdev99).

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/arpitdev99/image-to-3d-studio-colab/blob/main/image_to_3d_studio_colab_connector.ipynb)

## What It Does
- **Zero-setup GPU backend:** Runs the 3D generation engine in the cloud on your Google Colab GPU so nothing runs on your computer.
- **No login or API keys to buy:** Generates a private, temporary session URL and access key automatically for each run.
- **Works with the web studio:** Paste the URL and key (or click the launch button inside Colab) to generate, preview in 360°, and download 3D models.
- **Auto-cleanup & stop controls:** Temporary files expire automatically after 60 minutes, and you can cancel jobs, free GPU memory, or disconnect the runtime anytime.

## How to Use
1. Click **Open in Colab** above.
2. In Colab, open **Runtime → Change runtime type** and select a **GPU** (for example, T4, L4, A100, or G4).
3. Run the notebook cell and wait a few minutes for setup to finish.
4. Click the generated button (or copy the session URL and key) to connect your GPU to **[Image to 3D Studio](https://image-to-3d-studio.pages.dev/)**.

## Notes
- Your session URL is **temporary** and stops working when you disconnect or restart Colab.
- Download your finished 3D files before the 60-minute expiration window.
- Disconnect the Colab runtime when you are finished to avoid unnecessary GPU usage.

## Links
- **Web App:** https://image-to-3d-studio.pages.dev/
- **Creator:** https://github.com/arpitdev99
