const c = (n) => `rgb(var(--${n}) / <alpha-value>)`;
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: { extend: {
    colors: { bg: c("bg"), surface: c("surface"), ink: c("ink"), muted: c("muted"), line: c("line"), accent: c("accent") },
    fontFamily: {
      sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      display: ["Sora", "Inter", "system-ui", "sans-serif"],
    },
    boxShadow: {
      glow: "0 0 26px rgb(168 85 247 / 0.40)",
      "glow-lg": "0 0 48px rgb(217 70 239 / 0.45)",
      lift: "0 18px 46px rgb(8 2 24 / 0.18)",
    },
    keyframes: {
      float: {
        "0%, 100%": { transform: "translateY(0)" },
        "50%": { transform: "translateY(-10px)" },
      },
    },
    animation: {
      float: "float 7s ease-in-out infinite",
    },
  } },
};
