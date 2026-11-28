// Live website capture with Cloudflare Browser Rendering (@cloudflare/puppeteer).
import puppeteer from "@cloudflare/puppeteer";
import type { FrameKind } from "@shared/scene";
import { UserError } from "./config";
import { assertPublicUrl, toLoadedImage, type LoadedImage } from "./images";

export interface CaptureOptions {
  url: string;
  width?: number;
  height?: number;
  deviceScaleFactor?: number;
  dark?: boolean;
  /** Extra settle time after load (ms), e.g. for intro animations. */
  delayMs?: number;
}

export interface Viewport {
  width: number;
  height: number;
  deviceScaleFactor: number;
  mobile: boolean;
}

/** Sensible capture viewport for the device frame the screenshot will sit in. */
export function viewportForFrame(frame: FrameKind | undefined): Viewport {
  switch (frame) {
    case "iphone":
      return { width: 393, height: 852, deviceScaleFactor: 3, mobile: true };
    case "ipad":
      return { width: 834, height: 1194, deviceScaleFactor: 2, mobile: true };
    case "macbook":
      return { width: 1512, height: 945, deviceScaleFactor: 1.5, mobile: false };
    default:
      return { width: 1440, height: 900, deviceScaleFactor: 1.5, mobile: false };
  }
}

const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

export async function captureWebsite(env: Env, opts: CaptureOptions): Promise<LoadedImage & { url: string }> {
  const target = assertPublicUrl(normalizeWebsiteUrl(opts.url));
  if (!env.BROWSER) throw new UserError("Website capture is unavailable: the Browser Rendering binding is not configured.", 503);

  const width = clampInt(opts.width ?? 1440, 320, 2560);
  const height = clampInt(opts.height ?? 900, 320, 2560);
  const mobile = width <= 820;
  const dsf = Math.min(3, Math.max(1, opts.deviceScaleFactor ?? (mobile ? 3 : 1.5)));
  if (width * height * dsf * dsf > 16_000_000) throw new UserError("Capture too large: reduce width/height or device_scale_factor.");

  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;
  try {
    try {
      browser = await puppeteer.launch(env.BROWSER as never);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new UserError(`Website capture is temporarily unavailable (${msg.slice(0, 160)}).`, 503);
    }
    const page = await browser.newPage();
    if (mobile) await page.setUserAgent(MOBILE_UA);
    await page.setViewport({ width, height, deviceScaleFactor: dsf, isMobile: mobile, hasTouch: mobile });
    await page.emulateMediaFeatures([
      { name: "prefers-color-scheme", value: opts.dark ? "dark" : "light" },
      { name: "prefers-reduced-motion", value: "reduce" },
    ]);
    try {
      const res = await page.goto(target.toString(), { waitUntil: "networkidle2", timeout: 15_000 });
      if (res && res.status() >= 400) throw new UserError(`${target.hostname} responded with HTTP ${res.status()}.`, 502);
    } catch (err) {
      if (err instanceof UserError) throw err;
      // Busy pages (analytics, long-polling) may never go idle; capture what has rendered.
      const name = err instanceof Error ? err.name : "";
      if (name !== "TimeoutError") {
        const msg = err instanceof Error ? err.message : String(err);
        throw new UserError(`Could not load ${target.hostname}: ${msg.slice(0, 160)}`, 502);
      }
    }
    // Hide scrollbars and give fonts / lazy images a moment.
    await page.addStyleTag({ content: "::-webkit-scrollbar{display:none!important}html{scrollbar-width:none!important}" }).catch(() => {});
    await page.evaluate("document.fonts ? document.fonts.ready.then(() => true) : true").catch(() => {});
    await new Promise((r) => setTimeout(r, Math.min(5000, Math.max(0, opts.delayMs ?? 600))));
    const shot = await page.screenshot({ type: "png", fullPage: false });
    const img = toLoadedImage(new Uint8Array(shot), "Website screenshot");
    return { ...img, url: target.toString() };
  } finally {
    await browser?.close().catch(() => {});
  }
}

/** "example.com" -> "https://example.com". */
export function normalizeWebsiteUrl(raw: string): string {
  const s = raw.trim();
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`;
}

const clampInt = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo)));
