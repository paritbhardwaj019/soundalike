import { ImageResponse } from "next/og";

export const alt = "Soundalike: find sounds by describing them";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BARS = Array.from({ length: 64 }, (_, index) => ({
  key: index,
  height: Math.round(
    24 + 200 * Math.exp(-index / 22) * (0.55 + 0.45 * Math.abs(Math.sin(index * 1.7))),
  ),
}));

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 80,
        background: "#161412",
        color: "#ece7df",
      }}
    >
      <div style={{ display: "flex", fontSize: 96, letterSpacing: -3 }}>
        sound<span style={{ color: "#ff5a24" }}>alike</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, height: 240 }}>
        {BARS.map((bar) => (
          <div
            key={bar.key}
            style={{
              width: 10,
              height: bar.height,
              background: bar.key < 26 ? "#ff5a24" : "#5a534b",
            }}
          />
        ))}
      </div>
      <div style={{ display: "flex", fontSize: 34, color: "#b4ada3" }}>
        Describe a sound, or drop one in.
      </div>
    </div>,
    size,
  );
}
