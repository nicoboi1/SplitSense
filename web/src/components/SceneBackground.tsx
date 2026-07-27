import { useEffect, useRef } from "react";

/**
 * Ambient 3D backdrop: an allocation ring — the same object the product is
 * about — turning slowly in space, with a fainter counter-rotating outer ring
 * and depth-sorted dust.
 *
 * Hand-rolled perspective projection on a 2D canvas rather than a 3D engine:
 * the scene is a few dozen polygons, so pulling in three.js would cost ~600 KB
 * to draw something this small. No dependencies, ~6 KB.
 *
 * Behaviour: pauses when the tab is hidden or the canvas scrolls out of view,
 * caps device pixel ratio, and renders a single static frame under
 * prefers-reduced-motion.
 */

type Vec3 = { x: number; y: number; z: number };

const TAU = Math.PI * 2;

/** Uneven wedges — an allocation, not a clock face. */
const SHARES = [0.31, 0.24, 0.18, 0.14, 0.08, 0.05];

const GOLD = [223, 185, 89] as const;
const LIME = [198, 245, 62] as const;

/** cx/cy are 0..1 fractions of the canvas — the ring is offset toward the
 *  right-hand column so it frames content rather than sitting on the headline. */
function project(
  p: Vec3, w: number, h: number, camZ: number, fov: number,
  cx: number, cy: number,
) {
  const z = p.z + camZ;
  const s = fov / Math.max(z, 0.15);
  return { x: w * cx + p.x * s, y: h * cy + p.y * s, s, z };
}

function rotY(p: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: p.x * c - p.z * s, y: p.y, z: p.x * s + p.z * c };
}

function rotX(p: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: p.x, y: p.y * c - p.z * s, z: p.y * s + p.z * c };
}

export function SceneBackground({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let w = 0;
    let h = 0;
    let dpr = 1;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(rect.width, 1);
      h = Math.max(rect.height, 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    // Depth-sorted dust, seeded so it does not reshuffle between frames.
    const dust = Array.from({ length: 46 }, (_, i) => {
      const a = (i * 2.39996) % TAU; // golden angle, avoids visible banding
      const r = 1.25 + ((i * 37) % 100) / 100 * 1.7;
      return {
        base: { x: Math.cos(a) * r, y: (((i * 61) % 100) / 100 - 0.5) * 1.5, z: Math.sin(a) * r },
        tw: ((i * 17) % 100) / 100,
      };
    });

    const TILT = -1.02; // radians: viewed from slightly above
    const CAM_Z = 5.6; // further back: the ring is atmosphere, not the subject

    function draw(t: number) {
      ctx!.clearRect(0, 0, w, h);
      // Narrow viewports have no side column to hide behind, so centre it there.
      const cx = w > 900 ? 0.68 : 0.5;
      const cy = 0.46;
      const fov = Math.min(w, h) * 0.92;
      const spin = t * 0.000064;

      type Face = { pts: { x: number; y: number }[]; depth: number; fill: string; stroke?: string };
      const faces: Face[] = [];

      const addRing = (
        radius: number,
        thickness: number,
        lift: number,
        spinOffset: number,
        alphaScale: number,
        limeIndex: number,
      ) => {
        let acc = -Math.PI / 2;
        SHARES.forEach((share, i) => {
          const a0 = acc + spinOffset;
          const a1 = a0 + share * TAU - 0.035; // hairline gap between wedges
          acc += share * TAU;

          const steps = Math.max(3, Math.round(share * 26));
          const outer: Vec3[] = [];
          const inner: Vec3[] = [];
          for (let s = 0; s <= steps; s++) {
            const a = a0 + ((a1 - a0) * s) / steps;
            outer.push({ x: Math.cos(a) * radius, y: lift, z: Math.sin(a) * radius });
            inner.push({
              x: Math.cos(a) * (radius - thickness),
              y: lift,
              z: Math.sin(a) * (radius - thickness),
            });
          }
          const ring3d = [...outer, ...inner.reverse()].map((p) =>
            rotX(rotY(p, spin), TILT),
          );
          const projected = ring3d.map((p) => project(p, w, h, CAM_Z, fov, cx, cy));
          const depth = ring3d.reduce((s2, p) => s2 + p.z, 0) / ring3d.length;

          // Far side of the ring recedes: dimmer and cooler.
          const near = 1 - Math.min(Math.max((depth + 1.6) / 3.2, 0), 1);
          const isLime = i === limeIndex;
          const [r, g, b] = isLime ? LIME : GOLD;
          const alpha = (0.055 + near * 0.17) * alphaScale;
          faces.push({
            pts: projected,
            depth,
            fill: `rgba(${r},${g},${b},${alpha.toFixed(3)})`,
            stroke: `rgba(${r},${g},${b},${Math.min(alpha * 3.4, 0.5).toFixed(3)})`,
          });
        });
      };

      addRing(1.02, 0.30, 0, 0, 1, 0);
      addRing(1.62, 0.055, 0.16, -spin * 2.1 - 0.4, 0.62, 2);

      // Warm bloom beneath the ring so it sits in light rather than floating
      // on a flat background.
      const glow = ctx!.createRadialGradient(
        w * cx, h * cy, 0,
        w * cx, h * cy, Math.min(w, h) * 0.72,
      );
      glow.addColorStop(0, "rgba(223,185,89,0.055)");
      glow.addColorStop(0.55, "rgba(198,245,62,0.022)");
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx!.fillStyle = glow;
      ctx!.fillRect(0, 0, w, h);

      // Painter's algorithm: far faces first.
      faces.sort((a, b) => b.depth - a.depth);
      for (const f of faces) {
        ctx!.beginPath();
        f.pts.forEach((p, i) => (i ? ctx!.lineTo(p.x, p.y) : ctx!.moveTo(p.x, p.y)));
        ctx!.closePath();
        ctx!.fillStyle = f.fill;
        ctx!.fill();
        if (f.stroke) {
          ctx!.strokeStyle = f.stroke;
          ctx!.lineWidth = 1;
          ctx!.stroke();
        }
      }

      for (const d of dust) {
        const p = rotX(rotY(d.base, spin * 0.55), TILT);
        const q = project(p, w, h, CAM_Z, fov, cx, cy);
        const near = 1 - Math.min(Math.max((p.z + 1.8) / 3.6, 0), 1);
        const tw = 0.55 + 0.45 * Math.sin(t * 0.0007 + d.tw * TAU);
        ctx!.beginPath();
        ctx!.arc(q.x, q.y, Math.max(0.5, near * 1.5), 0, TAU);
        ctx!.fillStyle = `rgba(223,185,89,${(0.05 + near * 0.2) * tw})`;
        ctx!.fill();
      }
    }

    let raf = 0;
    let running = true;
    const loop = (t: number) => {
      if (!running) return;
      draw(t);
      raf = requestAnimationFrame(loop);
    };

    const start = () => {
      if (running || reduced) return;
      running = true;
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    if (reduced) {
      running = false;
      draw(0); // one representative static frame
    } else {
      raf = requestAnimationFrame(loop);
    }

    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVisibility);

    // Stop burning frames once the hero has scrolled away.
    const io = new IntersectionObserver(
      ([entry]) => (entry.isIntersecting ? start() : stop()),
      { threshold: 0 },
    );
    io.observe(canvas);

    const ro = new ResizeObserver(() => {
      resize();
      if (reduced) draw(0);
    });
    ro.observe(canvas);

    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      io.disconnect();
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={`pointer-events-none select-none ${className}`}
    />
  );
}
