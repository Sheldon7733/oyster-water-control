import { useEffect, useRef } from "react";
import daylight from "@/assets/tide-light.webp";
import midnight from "@/assets/tide-dark.webp";

// Move narrow strips along smooth travelling waves. Only the artwork moves.
export function TideWater() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const surface = canvas.current!;
    const ctx = surface.getContext("2d");
    if (!ctx) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const source = new Image();
    const { width, height } = surface;
    let visible = false;
    let frame = 0;
    let previous = 0;

    function draw(time: number) {
      if (time - previous >= 40) {
        previous = time;
        const t = time / 1000;
        for (let y = 0; y < height; y += 2) {
          const v = y / height;
          const pool = Math.max(0, (v - 0.78) / 0.22);
          const swell = 4 * Math.sin(v * 8 - t * 0.85) + 2 * Math.sin(v * 16 + t * 1.1);
          const ripple = pool * 7 * Math.sin(v * 82 - t * 1.6);
          const lift = 3 * Math.sin(v * 10 + t * 0.95) + pool * 1.5 * Math.sin(v * 65 + t * 1.4);
          ctx!.drawImage(source, 16 + swell + ripple, 10 + y + lift, width, 2, 0, y, width, 2);
        }
      }
      frame = requestAnimationFrame(draw);
    }
    function sync() {
      cancelAnimationFrame(frame);
      surface.hidden = motion.matches || !source.naturalWidth;
      if (!surface.hidden && visible && !document.hidden) frame = requestAnimationFrame(draw);
    }
    function loadArt() {
      surface.hidden = true;
      cancelAnimationFrame(frame);
      source.src = document.documentElement.classList.contains("dark") ? midnight : daylight;
    }
    source.onload = sync;
    loadArt();
    const theme = new MutationObserver(loadArt);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const viewport = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      sync();
    });
    viewport.observe(surface.parentElement!);
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelAnimationFrame(frame);
      source.onload = null;
      theme.disconnect();
      viewport.disconnect();
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return <div className="tide-water" aria-hidden="true">
    <canvas hidden ref={canvas} width="868" height="654" />
  </div>;
}
