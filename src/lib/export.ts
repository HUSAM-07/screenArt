import { domToBlob } from "modern-screenshot";
import { REFERENCE_WIDTH, type Scene } from "@shared/scene";

export type ExportFormat = "png" | "jpeg" | "webp";

const MIME: Record<ExportFormat, string> = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp" };

/**
 * Capture the (unscaled, 1000px reference) scene node at the scene's output
 * resolution times `quality` (1x, 2x, 3x).
 */
export async function exportScene(node: HTMLElement, scene: Scene, format: ExportFormat, quality: number): Promise<Blob> {
  const scale = (scene.width / REFERENCE_WIDTH) * quality;
  await document.fonts.ready;
  const blob = await domToBlob(node, {
    scale,
    type: MIME[format],
    quality: 0.95,
    backgroundColor: format === "jpeg" && scene.background.type === "transparent" ? "#ffffff" : null,
  });
  if (!blob) throw new Error("Export failed");
  return blob;
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function copyBlob(blob: Blob) {
  // Clipboard only accepts PNG reliably across browsers.
  const png = blob.type === "image/png" ? blob : await toPng(blob);
  await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
}

async function toPng(blob: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
}

export const fileName = (format: ExportFormat) => `screenart-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${format === "jpeg" ? "jpg" : format}`;
