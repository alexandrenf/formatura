# Instagram Stories — convite de formatura

Three animated story invitations (1080×1920, 9:16), one per visual direction:

| file | direção |
|---|---|
| `serio.html` | Sério — black-tie, esmeralda e ouro, cinematográfico |
| `festa.html` | Festa — flyer de festa, adesivos, neon, confete |
| `cores.html` | Cores — impressão risográfica rosa/azul/amarelo, verão em Fortaleza |

Open any `.html` in a browser to watch it loop live (scaled to fit the window).
Rendered files land in `out/`: `<name>.mp4` (video story) and `<name>.png` (static story).

## Render

```bash
python3 -m http.server 8200 &          # from the repo root
node stories/render.js serio           # -> stories/out/serio.mp4 + serio.png
node stories/render.js festa --stills-only
```

## Page contract

```js
window.STORY = {
  width: 1080, height: 1920,
  duration: 15,          // seconds
  still: 13.5,           // moment used for the static PNG (everything readable)
  ready: Promise,        // fonts + images + textures loaded
  seek(t) { ... }        // draw EXACTLY time t, synchronously, no wall-clock/rAF/CSS animations
};
```

- `?render` in the URL = renderer mode: page is exactly 1080×1920 at 0,0, no own rAF loop.
- Without `?render`: page scales the 1080×1920 stage to fit the viewport and loops `seek()` with rAF.
- Everything is a pure function of `t`: GSAP timelines are `paused` and driven by `tl.seek(t)`;
  particles/noise use seeded PRNGs and closed-form motion; WebGL contexts use `preserveDrawingBuffer: true`.
- Instagram UI covers the top ~250 px and bottom ~340 px: keep text inside y ≈ 250–1580.
