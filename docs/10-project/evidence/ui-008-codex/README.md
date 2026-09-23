# UI-008 Codex visual evidence

**Status:** local Chromium evidence for candidate `8cc9ad13089e2969a1744412cce08820779e3a06`.

The screenshots were produced by `tests/e2e/ui008-canvas.spec.ts` using the candidate UI on port 5187 and the candidate Rust API on port 8087. They cover the example at 1440x900 and 1280x720 in both themes, selected detail, reduced motion, and the 25-component video platform.

- [Dark, 1440](canvas-dark-1440.png) / [light, 1440](canvas-light-1440.png)
- [Dark, 1280](canvas-dark-1280.png) / [light, 1280](canvas-light-1280.png)
- [Selected dark, 1440](selected-dark-1440.png) / [selected light, 1280](selected-light-1280.png)
- [Reduced motion](reduced-motion.png)
- [Video platform](video-platform.png)
- [Playback measurements](performance.json)

Read the [review](../../reviews/2026-09-23-codex-canvas-review.md) for scope and limitations. These are local development measurements, not a hardware-independent performance guarantee. The measured frame count is the application's own playback-clock probe. The very short 4x/8x samples can report above 60 fps because their first partial frame is included; they do not demonstrate a faster display.
