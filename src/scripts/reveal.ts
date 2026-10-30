// Fades parts of the page up as they scroll into view.
//
// Mark an element with data-reveal; give items in a list a --delay (e.g.
// style="--delay: 120ms") so they arrive one after another. The hiding only
// starts once this script runs, so if it never loads everything stays visible.
// People who prefer reduced motion see everything in place (see styles.css).
export function initReveal() {
  if (!("IntersectionObserver" in window)) return;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-revealed");
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: "0px 0px -10% 0px" },
  );

  document.documentElement.classList.add("reveal-ready");
  for (const el of document.querySelectorAll("[data-reveal]")) {
    observer.observe(el);
  }
}
