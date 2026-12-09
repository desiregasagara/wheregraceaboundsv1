// The homepage's city box, with suggestions that narrow as people type: the
// cities with a Circle first (marked), then UK places that start with what
// they've typed, then those containing it. It floats over the page, so
// nothing moves. Anyone can still type a place that isn't listed.
//
// The ARIA combobox pattern: arrow keys move, Enter picks, Escape closes.

export type Suggestion = { name: string; here: boolean };

const norm = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** The suggestions for what's typed so far, the cities with a Circle first. */
export function matchPlaces(
  query: string,
  places: readonly string[],
  circleCities: readonly string[],
  limit = 6,
): Suggestion[] {
  const q = norm(query);
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  const add = (name: string, here: boolean) => {
    const key = norm(name);
    if (seen.has(key) || out.length >= limit) return;
    seen.add(key);
    out.push({ name, here });
  };
  for (const city of circleCities) if (norm(city).includes(q)) add(city, true);
  if (!q) return out;
  for (const place of places) if (norm(place).startsWith(q)) add(place, false);
  for (const place of places) if (norm(place).includes(q)) add(place, false);
  // A full match isn't worth suggesting back to them, unless it has a Circle.
  return out.filter((s) => s.here || norm(s.name) !== q);
}

export function initCityCombobox(
  input: HTMLInputElement,
  list: HTMLElement,
  hereLabel: string,
) {
  let places: readonly string[] = [];
  let circleCities: string[] = [];
  let shown: Suggestion[] = [];
  let active = -1;

  let loading: Promise<void> | null = null;
  // Loaded once, on whichever comes first: focus, a tap, or typing.
  const ensureLoaded = () => (loading ??= load());
  const load = async () => {
    const [{ UK_PLACES }, cities] = await Promise.all([
      import("../data/uk-places"),
      fetch("/api/cities")
        .then((r) => r.json() as Promise<{ cities: string[] }>)
        .then((r) => r.cities)
        .catch(() => [] as string[]),
    ]);
    places = UK_PLACES;
    circleCities = cities;
    render();
  };

  const close = () => {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    active = -1;
  };

  const pick = (name: string) => {
    input.value = name;
    close();
    // Lets the evening choice update for the city picked.
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };

  const render = () => {
    if (document.activeElement !== input) return;
    shown = matchPlaces(input.value, places, circleCities);
    list.replaceChildren(
      ...shown.map((s, i) => {
        const option = document.createElement("li");
        option.id = `${list.id}-${i}`;
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", String(i === active));
        option.className =
          "flex cursor-pointer items-baseline justify-between gap-3 px-4 py-2 aria-selected:bg-primary aria-selected:text-primary-foreground";
        const name = document.createElement("span");
        name.textContent = s.name;
        option.appendChild(name);
        if (s.here) {
          const mark = document.createElement("span");
          mark.className = "text-xs opacity-80";
          mark.textContent = hereLabel;
          option.appendChild(mark);
        }
        // mousedown, not click: picking keeps focus in the box.
        option.addEventListener("mousedown", (event) => {
          event.preventDefault();
          pick(s.name);
        });
        return option;
      }),
    );
    const open = shown.length > 0;
    list.hidden = !open;
    input.setAttribute("aria-expanded", String(open));
    if (active >= 0 && open)
      input.setAttribute("aria-activedescendant", `${list.id}-${active}`);
    else input.removeAttribute("aria-activedescendant");
  };

  input.addEventListener("focus", () => {
    void ensureLoaded();
    render();
  });
  input.addEventListener("pointerdown", () => void ensureLoaded());
  input.addEventListener("input", () => {
    void ensureLoaded();
    active = -1;
    render();
  });
  // Already in the box when the page's script starts (e.g. a quick tap).
  if (document.activeElement === input) void ensureLoaded();
  input.addEventListener("blur", close);
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!shown.length) return;
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      active = (active + step + shown.length) % shown.length;
      render();
    } else if (event.key === "Enter" && !list.hidden && active >= 0) {
      // Picks the suggestion instead of sending the form.
      event.preventDefault();
      pick(shown[active]!.name);
    } else if (event.key === "Escape") {
      close();
    }
  });
}
