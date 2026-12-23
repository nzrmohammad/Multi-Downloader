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
        "accent-solid": "var(--accent-solid)",
        "accent-soft": "var(--accent-soft)",
        "accent-border": "var(--accent-border)",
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
      textColor: {
        primary: "var(--text-primary)",
        secondary: "var(--text-secondary)",
        "on-accent": "var(--text-on-accent)",
        "on-warning": "var(--text-on-warning)",
      },
      backgroundColor: {
        "gauge-track": "var(--gauge-track)",
        "overlay-chip": "var(--overlay-chip)",
        "muted-dot": "var(--text-secondary)",
        "on-accent": "var(--text-on-accent)",
      },
      borderColor: {
        subtle: "var(--border-subtle)",
        "accent-border": "var(--accent-border)",
        "glass-inset": "var(--glass-inset-border)",
      },
      ringColor: {
        subtle: "var(--border-subtle)",
        "accent-soft": "var(--accent-soft)",
      },
      divideColor: {
        subtle: "var(--border-subtle)",
      },
      zIndex: {
        overlay: "39",
        "modal-top": "70",
      },
      borderRadius: {
        card: "var(--radius-card)",
        control: "var(--radius-control)",
        outer: "var(--radius-outer)",
        inner: "var(--radius-inner)",
      },
    },
  },
  plugins: [],
} satisfies Config;
