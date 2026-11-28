# screenArt

Beautiful mockups from any screenshot, for humans in the browser and for agents over MCP.

**Live:** https://screenart.shipwith.si · **MCP:** `https://screenart.shipwith.si/mcp`

## What it does

- **Editor**: drop, paste (⌘V) or pick a screenshot and get a polished mockup in seconds.
  - Frames: bare screenshot, browser (light/dark), macOS window (light/dark), iPhone, iPad, MacBook.
  - Styles: Default, Glass Light/Dark, Inset Light/Dark, Outline, Bezel. Radius, five shadow types (incl. **adaptive**, tinted by the screenshot), opacity.
  - Backgrounds: transparent, solids, linear gradients, mesh gradients, your own image (with blur), grain, and **Magic** backgrounds generated from the screenshot's own colours.
  - Real 3D tilt (X/Y/Z) with a drag pad, drag-to-position, zoom.
  - Up to 3 screenshots per canvas with live-preview layouts (device duo, side by side, stacked, fan, trio), auto-arranged when you add one.
  - Headlines and subheadings (sans, serif, mono), watermark.
  - 20 canvas sizes: ratios plus Instagram, X, LinkedIn, YouTube, Dribbble, Product Hunt and App Store presets, or any custom size.
  - Export PNG / JPEG / WebP at 1×, 2×, 3×, copy to clipboard, and **share links** that reopen the exact mockup.
  - Undo/redo, keyboard shortcuts (⌘K), autosave.
- **MCP server** (`/mcp`, streamable HTTP, stateless): agents can mock up an image URL, base64 image or a **live website** (captured with Cloudflare Browser Rendering), compose multiple screenshots, or send a full scene JSON. Each result returns a PNG URL and an "open in editor" link.

## Add to your agent

```bash
claude mcp add --transport http screenart https://screenart.shipwith.si/mcp
```

Try: *"Make a mockup of https://stripe.com in a dark browser frame on the aurora background, sized for an X post."*

## Architecture

One Cloudflare Worker with static assets.

```
shared/scene.ts      Scene JSON: the contract between editor, server renderer and MCP
shared/presets.ts    Backgrounds, sizes, frames, styles, shadows, layouts
shared/visuals.ts    Shadow/frame/style constants used by both renderers
shared/render-svg.ts Scene -> SVG (server)
src/                 React editor; DOM renderer (src/render/SceneView.tsx), export via modern-screenshot
worker/              Hono app: /api/render, /api/scenes, /r/*, /mcp, llms.txt; resvg-wasm PNG rendering
```

The editor renders the scene to DOM (true CSS 3D perspective). The server renders the same scene to SVG and rasterises it with resvg; 3D tilt there is an orthographic projection of the same rotation.

## Develop

```bash
npm install
npm run dev        # editor + worker (Vite + @cloudflare/vite-plugin)
npm run typecheck
npm run deploy     # build + wrangler deploy (custom domain screenart.shipwith.si)
```

Bindings (see `wrangler.jsonc`): `RENDERS` (R2 bucket `screenart-renders`), `BROWSER` (Browser Rendering).
