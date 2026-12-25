import { describe, expect, it } from "vitest";
import { type KeyZone, resolveKey } from "./keyboard";

const press = (key: string, zone: KeyZone) => resolveKey({ key }, zone);

describe("keyboard rules", () => {
  it("never takes typing keys from the search box or another field", () => {
    for (const key of ["s", "d", " ", "/", "?", "ArrowUp", "ArrowLeft", "Enter", "Home"]) {
      expect(press(key, "search")).toBeNull();
      expect(press(key, "field")).toBeNull();
    }
    expect(press("Escape", "field")).toBeNull();
  });

  it("lets the search box clear itself and step into the results", () => {
    expect(press("Escape", "search")).toBe("clear");
    expect(press("ArrowDown", "search")).toBe("next");
  });

  it("leaves space, enter and arrows to focused controls", () => {
    for (const key of [" ", "Enter", "ArrowDown", "ArrowLeft"])
      expect(press(key, "control")).toBeNull();
    expect(press(" ", "rowControl")).toBeNull();
    expect(press("Enter", "rowControl")).toBeNull();
  });

  it("drives the list from a row or the page", () => {
    expect(press(" ", "row")).toBe("toggle");
    expect(press(" ", "page")).toBe("toggle");
    expect(press("S", "row")).toBe("similar");
    expect(press("d", "rowControl")).toBe("download");
    expect(press("ArrowRight", "row")).toBe("cellNext");
    expect(press("ArrowRight", "page")).toBeNull();
    expect(press("/", "page")).toBe("focusSearch");
    expect(press("?", "control")).toBe("help");
  });

  it("ignores browser shortcuts", () => {
    expect(resolveKey({ key: "s", metaKey: true }, "row")).toBeNull();
    expect(resolveKey({ key: "d", ctrlKey: true }, "page")).toBeNull();
  });
});
