const c = (n) => `rgb(var(--${n}) / <alpha-value>)`;
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: { extend: {
    colors: { bg: c("bg"), surface: c("surface"), ink: c("ink"), muted: c("muted"), line: c("line"), accent: c("accent"), accent2: c("accent2") },
    fontFamily: {
      sans: ["Inter", "system-ui", "sans-serif"],
      display: ["Sora", "Inter", "system-ui", "sans-serif"],
    },
    boxShadow: {
      glow: "0 8px 24px -8px rgb(var(--accent) / 0.55)",
      "glow-lg": "0 18px 48px -16px rgb(var(--accent) / 0.6)",
      glass: "inset 0 1px 0 rgb(255 255 255 / 0.10), 0 24px 60px -24px rgb(0 0 0 / 0.7)",
    },
    keyframes: {
      float: { "0%, 100%": { transform: "translateY(0)" }, "50%": { transform: "translateY(-14px)" } },
      twinkle: { from: { opacity: "0.45" }, to: { opacity: "1" } },
      "glow-pulse": { "0%, 100%": { boxShadow: "0 0 0 0 rgb(var(--accent) / 0.45)" }, "50%": { boxShadow: "0 0 0 8px rgb(var(--accent) / 0)" } },
    },
    animation: {
      float: "float 9s ease-in-out infinite",
      twinkle: "twinkle 5s ease-in-out infinite alternate",
      "glow-pulse": "glow-pulse 2.4s ease-in-out infinite",
    },
    borderRadius: { "4xl": "2rem" },
  } },
};
