// Unhurried scrolling for links that jump to another part of the homepage
// (e.g. "Pull up a chair" → the sign-up form). Browsers' own smooth scrolling
// is quick and can't be slowed, so this eases in and out over about a second,
// a little longer for longer distances.

const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

/** Scrolls to `target` (respecting its scroll-margin), then calls `done`. */
export function scrollToElement(target: HTMLElement, done?: () => void) {
  const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  const end = Math.max(
    0,
    target.getBoundingClientRect().top + window.scrollY - margin,
  );
  const start = window.scrollY;
  const distance = end - start;

  if (reducedMotion() || Math.abs(distance) < 2) {
    window.scrollTo({ top: end, behavior: "instant" });
    done?.();
    return;
  }

  const duration = Math.min(1500, 900 + Math.abs(distance) * 0.15);
  const startedAt = performance.now();
  let cancelled = false;

  // Stop if the visitor starts scrolling themselves.
  const cancel = () => (cancelled = true);
  const events = ["wheel", "touchstart", "keydown"] as const;
  for (const e of events) window.addEventListener(e, cancel, { once: true });
  const cleanUp = () => {
    for (const e of events) window.removeEventListener(e, cancel);
  };

  const step = (now: number) => {
    if (cancelled) return cleanUp();
    const t = Math.min(1, (now - startedAt) / duration);
    window.scrollTo({
      top: start + distance * easeInOut(t),
      behavior: "instant",
    });
    if (t < 1) return requestAnimationFrame(step);
    cleanUp();
    done?.();
  };
  requestAnimationFrame(step);
}

/** Every link to a place on this page scrolls there gently. */
export function initSmoothLinks() {
  for (const link of document.querySelectorAll<HTMLAnchorElement>(
    'a[href^="#"]:not([data-focus-signup])',
  )) {
    link.addEventListener("click", (event) => {
      const id = link.hash.slice(1);
      const target = document.getElementById(id);
      if (!target) return;
      event.preventDefault();
      scrollToElement(target);
      history.replaceState(null, "", link.hash);
    });
  }
}
