import { rowElement } from "./use-keyboard";

let departure: { id: string; box: DOMRect } | undefined;

export function prepareTitleFlight(id: string) {
  const name = rowElement(id)?.querySelector(".name");
  departure = name ? { id, box: name.getBoundingClientRect() } : undefined;
}

export function flyTitle(id: string | undefined, title: HTMLElement | null) {
  const from = departure;
  departure = undefined;
  if (!title || !from || from.id !== id) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const to = title.getBoundingClientRect();
  const flyer = document.createElement("span");
  flyer.className = "title-flight";
  flyer.setAttribute("aria-hidden", "true");
  flyer.textContent = title.textContent?.trim() ?? "";
  Object.assign(flyer.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px` });
  document.body.append(flyer);

  const options = { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" };
  const hidden = title.animate([{ opacity: 0 }, { opacity: 0 }], options);
  const flight = flyer.animate(
    [
      { translate: `${from.box.left - to.left}px ${from.box.top - to.top}px` },
      { translate: "0 0" },
    ],
    options,
  );
  const land = () => {
    hidden.cancel();
    flyer.remove();
  };
  flight.onfinish = land;
  return () => {
    flight.cancel();
    land();
  };
}
