import { ImageResponse } from "next/og";

// apple-icon.png de 180 × 180 generado en el build (sección 9).
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0f5e63",
        }}
      >
        <svg viewBox="0 0 32 32" width="120" height="120">
          <path d="M16 7 6.5 15H9v9.5h5.5v-6h3v6H23V15h2.5Z" fill="#ffffff" />
        </svg>
      </div>
    ),
    size,
  );
}
