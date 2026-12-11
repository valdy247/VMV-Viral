# VMV Motion Lab

Native Motion Canvas 3.17.2 proof of concept, vertical 1080x1920, 30fps, 10 seconds. Original vector artwork, no paid AI calls. Preview is generated during Next build and served at /motion-lab. `npm run motion:render` uses Motion Canvas Renderer and its image exporter via a local Vite server, Chromium and FFmpeg (install Playwright Chromium + FFmpeg first). The render script verifies resolution and duration. Export is deliberately separate from current publishing and generation.
