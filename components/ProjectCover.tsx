"use client";

import { useEffect, useRef } from "react";
import { BAYER, field, oklch, type RGB } from "../lib/field";
import type { Media } from "../lib/projects";

const CELL = 8;
const HUES = [250, 235, 262, 222, 275, 210]; // blues only, to match the sky

// A real image when the project has one; otherwise a pixel cover generated from the project's name,
// in the same dithered language as the sky, drifting slowly like the clouds. Same box either way,
// so nothing shifts when an image is added (set `cover` in lib/projects.ts).
export function ProjectCover({ name, cover, className }: { name: string; cover?: Media; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (cover) return <img className={className} src={cover.src} alt={cover.alt} loading="lazy" decoding="async" />;
  return <Generated name={name} className={className} />;
}

const FRAME_MS = 100; // 10fps, and only while the card is hovered

function Generated({ name, className }: { name: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    let seed = 0;
    for (const ch of name) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) | 0;
    seed = Math.abs(seed);
    const hue = HUES[seed % HUES.length];
    // Night: deep blues. Day: pale sky blues. Rebuilt when the theme toggle flips <html data-theme>.
    const mkPal = () => document.documentElement.dataset.theme === "day"
      ? [0.97, 0.92, 0.86, 0.8, 0.74, 0.68].map((l, i) => oklch(l, [0.02, 0.04, 0.06, 0.08, 0.1, 0.11][i], hue + i * 4))
      : [0.14, 0.26, 0.4, 0.56, 0.72, 0.88].map((l, i) => oklch(l, [0.04, 0.08, 0.12, 0.13, 0.1, 0.04][i], hue + i * 4));
    let pal = mkPal();
    // Theme flips ease the palette over the sky's own 1.6s, so covers turn with it instead of snapping.
    let fade = 0;
    const fadeTo = (to: RGB[]) => {
      cancelAnimationFrame(fade);
      const from = pal, t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / 1600), e = k * k * (3 - 2 * k);
        pal = to.map((c, i) => c.map((v, j) => Math.round(from[i][j] + (v - from[i][j]) * e)) as RGB);
        draw();
        if (k < 1) fade = requestAnimationFrame(step);
      };
      fade = requestAnimationFrame(step);
    };
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

    let cols = 0, rows = 0, img = ctx.createImageData(1, 1), t = (seed % 50) / 10, raf = 0, last = 0;
    const size = () => {
      cols = Math.max(1, Math.ceil(cv.clientWidth / CELL)); rows = Math.max(1, Math.ceil(cv.clientHeight / CELL));
      cv.width = cols; cv.height = rows; img = ctx.createImageData(cols, rows);
    };
    const draw = () => {
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const v = field((x * CELL) / 240 + (seed % 17), (y * CELL) / 240, t, seed % 97) * 1.05 + 0.04 * (y / rows);
        const c = pal[Math.min(5, Math.max(0, Math.floor(v * 5 + BAYER[(y & 3) * 4 + (x & 3)])))];
        const i = (y * cols + x) * 4;
        img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < FRAME_MS) return;
      const dt = last ? Math.min(now - last, 200) / 1000 : 0;
      last = now;
      t += dt * 1.2;
      draw();
    };
    size(); draw();
    const theme = new MutationObserver(() => { if (still) { pal = mkPal(); draw(); } else fadeTo(mkPal()); });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const ro = new ResizeObserver(() => { size(); draw(); });
    ro.observe(cv);
    const card = cv.closest("a");
    const on = () => { if (!still && !raf) { last = 0; raf = requestAnimationFrame(loop); } };
    const off = () => { cancelAnimationFrame(raf); raf = 0; };
    card?.addEventListener("pointerenter", on); card?.addEventListener("pointerleave", off);
    return () => {
      cancelAnimationFrame(raf); cancelAnimationFrame(fade); ro.disconnect(); theme.disconnect();
      card?.removeEventListener("pointerenter", on); card?.removeEventListener("pointerleave", off);
    };
  }, [name]);

  return <canvas ref={ref} className={className} role="img" aria-label={`${name} cover`} />;
}
