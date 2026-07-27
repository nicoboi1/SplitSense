import { useEffect } from "react";

/**
 * Reveals elements carrying [data-reveal] as they enter the viewport.
 *
 * Adds the class rather than animating from JS so the motion stays in CSS and
 * can be switched off wholesale by prefers-reduced-motion. Elements are marked
 * revealed immediately when the user prefers reduced motion, so content is
 * never hidden behind an animation that will not run.
 */
export function useReveal() {
  useEffect(() => {
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>("[data-reveal]"),
    );
    if (!nodes.length) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Only now does the CSS start hiding [data-reveal] content: if this hook
    // never runs (JS error, old browser), everything simply stays visible.
    const root = document.documentElement;
    root.classList.add("reveal-ready");
    // Failsafe: if an element is still hidden shortly after mount — a stale
    // observer after hot reload, a layout that never intersects — show it.
    const failsafe = window.setTimeout(() => {
      nodes.forEach((n) => n.classList.add("is-revealed"));
    }, 2500);

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("is-revealed");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    nodes.forEach((n) => io.observe(n));
    return () => {
      window.clearTimeout(failsafe);
      io.disconnect();
    };
  }, []);
}
