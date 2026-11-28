# shots.so parity (branch feat/shots-parity)

- [x] Unsplash proxy: /api/unsplash/search (q | category, edge-cached 6h), /api/unsplash/download ping; key in .dev.vars / wrangler secret
- [ ] Device catalogue in code (shared/devices.ts): iPhone 16/17/18 Pro, Pro Max, Air + colour variants; iPad Air/Pro 11/13; MacBook Air/Pro; iMac/desktop; Watch; browser/window frames. Same geometry in DOM + SVG renderers
- [ ] Device picker: category filters All/Phone/Tablet/Laptop/Desktop/Watch, colour swatches
- [ ] Generated backgrounds: Desktop, Abstract, Mystic, Radiant, Glass categories (original, code-generated)
- [ ] Photo categories: Earth, Cosmic, Texture via Unsplash with credits + search
- [ ] Editor UI panel-for-panel pass (Radix + framer-motion)
- [ ] MCP: expose new devices/backgrounds in list_presets + scene schema
- [ ] Verify editor vs server render parity, typecheck, build; preview to user before deploy
