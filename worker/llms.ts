// llms.txt (llmstxt.org) and the MCP discovery document.
import { ALL_BACKGROUNDS, FRAME_PRESETS, LAYOUT_PRESETS, SIZE_PRESETS } from "@shared/presets";
import { VERSION } from "./config";
import { MCP_TOOLS } from "./mcp";

export function llmsTxt(site: string): string {
  const mcp = `${site}/mcp`;
  return `# screenArt

> Beautiful screenshot mockups in seconds: drop a screenshot (or point at a live website) and get a share-ready image with gradient backgrounds, browser/macOS windows, iPhone/iPad/MacBook frames, shadows, tilt and headlines. Humans use the editor at ${site}; agents get the same renderer over MCP.

Everything is keyless. Rendered PNGs are public at \`${site}/r/<id>.png\`; every render also stores its scene so a person can open it in the editor at \`${site}/?scene=<id>\`.

## For agents

- [MCP server](${mcp}): streamable HTTP, stateless. Tools: ${MCP_TOOLS.join(", ")}. Add to Claude Code: \`claude mcp add --transport http screenart ${mcp}\`
- Quick start: \`create_mockup\` with \`website_url: "https://example.com"\`, \`background: "aurora"\`, \`frame: "browser-dark"\`, \`size: "16:9"\`.

## Presets

- Backgrounds: ${ALL_BACKGROUNDS.map((b) => b.id).join(", ")}, transparent, or any hex colour
- Sizes: ${SIZE_PRESETS.map((s) => `${s.id} (${s.width}x${s.height})`).join(", ")}, or WIDTHxHEIGHT
- Frames: ${FRAME_PRESETS.map((f) => f.id).join(", ")}
- Layouts: ${LAYOUT_PRESETS.map((l) => `${l.id} (${l.count})`).join(", ")}

## HTTP API

- \`POST ${site}/api/render\` — body \`{ "scene": Scene, "scale": 2 }\` → \`image/png\`
- \`POST ${site}/api/scenes\` — body \`{ "scene": Scene }\` → \`{ id, editor_url }\` (data: URL images are moved to storage)
- \`GET ${site}/api/scenes/{id}\` → Scene JSON
- \`POST ${site}/api/uploads\` — raw PNG/JPEG/GIF body → \`{ url, width, height }\`
- \`POST ${site}/api/capture\` — body \`{ "url": "https://…", "width": 1440, "height": 900, "dark": false }\` → \`{ url, width, height }\`
- \`GET ${site}/r/{file}\` — stored renders and screenshots
`;
}

export function mcpDiscovery(site: string) {
  const mcp = `${site}/mcp`;
  return {
    name: "screenart",
    title: "screenArt",
    description: "Screenshot and website mockups (backgrounds, device frames, shadows, headlines) for agents.",
    version: VERSION,
    transport: { type: "streamable-http", url: mcp },
    authentication: { type: "none" },
    tools: MCP_TOOLS,
    install: { claude_code: `claude mcp add --transport http screenart ${mcp}` },
    links: { app: site, llms: `${site}/llms.txt` },
  };
}
