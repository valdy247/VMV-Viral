# VMV Motion Lab

Native Motion Canvas 3.17.2 proof of concept, vertical 1080x1920, 30fps, 10 seconds. Original vector artwork, no paid AI calls. Preview at /motion-lab. Run npm run motion:build before npm run motion:render. The export uses Motion Canvas Renderer with a custom frame writer over a loopback-only server, Chromium and FFmpeg (install Playwright Chromium + FFmpeg first). Output is verified for duration, resolution and frame count. Existing publication and generation stay independent.
