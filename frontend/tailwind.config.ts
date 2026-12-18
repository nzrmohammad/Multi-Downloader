import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./admin.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--app-font, Vazirmatn)", "system-ui", "-apple-system", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "Consolas", "var(--app-font, Vazirmatn)", "sans-serif"],
      },
      colors: {
        surface: "var(--bg-surface)",
        card: "var(--bg-card)",
        elevated: "var(--bg-elevated)",
        inset: "var(--bg-inset)",
        accent: "var(--accent)",
        status: {
          success: "var(--status-success)",
          warning: "var(--status-warning)",
          danger: "var(--status-danger)",
          info: "var(--status-info)",
        },
        brand: {
          ig: "var(--brand-ig)",
          tg: "var(--brand-tg)",
          music: "var(--brand-music)",
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
