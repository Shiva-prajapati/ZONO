import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["selector", "html.theme-dark"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        zono: {
          midnight: "rgb(var(--zono-midnight) / <alpha-value>)",
          deepPurple: "rgb(var(--zono-deepPurple) / <alpha-value>)",
          royalViolet: "rgb(var(--zono-royalViolet) / <alpha-value>)",
          neonPink: "rgb(var(--zono-neonPink) / <alpha-value>)",
          softWhite: "rgb(var(--zono-softWhite) / <alpha-value>)",
          ink: "rgb(var(--zono-ink) / <alpha-value>)",
          surface: "rgb(var(--zono-surface) / <alpha-value>)",
          surfaceLight: "rgb(var(--zono-surfaceLight) / <alpha-value>)",
          card: "rgb(var(--zono-card) / <alpha-value>)",
          cardHover: "rgb(var(--zono-cardHover) / <alpha-value>)",
          border: "rgb(var(--zono-border) / <alpha-value>)",
          borderGlow: "var(--zono-border-glow)",
          muted: "rgb(var(--zono-muted) / <alpha-value>)",
          chatCanvas: "rgb(var(--zono-chatCanvas) / <alpha-value>)",
          headerBg: "var(--zono-header-bg)",
          activeNav: "var(--zono-active-nav-bg)",
          readReceipt: "var(--zono-read-blue)",
          green: "#743B50",
          forest: "#743B50",
          darkGreen: "#30242B",
          offWhite: "#FDF7F2",
          mint: "#F4E4E7",
          rosewood: "#743B50",
          rose: "#B76E79",
          ivory: "#FDF7F2",
          champagne: "#EACFC2",
          blush: "#F4E4E7",
          plum: "#30242B",
          readBlue: "#34B7F1",
        },
      },
      backgroundImage: {
        "gradient-zono": "var(--zono-btn-gradient)",
        "gradient-zono-hover": "var(--zono-btn-gradient-hover)",
        "gradient-dark": "linear-gradient(180deg, rgb(var(--zono-midnight)) 0%, rgb(var(--zono-deepPurple)) 100%)",
        "gradient-radial": "radial-gradient(var(--tw-gradient-stops))",
      },
      boxShadow: {
        "glow-pink": "var(--zono-shadow-pink)",
        "glow-violet": "var(--zono-shadow-violet)",
        "glow-card": "var(--zono-shadow-card)",
      },
      keyframes: {
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-6px)" },
        },
        pulseGlow: {
          "0%, 100%": { opacity: "0.6" },
          "50%": { opacity: "1" },
        },
        heartBurst: {
          "0%": { transform: "translateY(0) scale(0.6)", opacity: "0" },
          "20%": { transform: "translateY(-18px) scale(1.15)", opacity: "1" },
          "100%": { transform: "translateY(-140px) scale(0.95)", opacity: "0" },
        },
      },
      animation: {
        float: "float 4s ease-in-out infinite",
        "pulse-glow": "pulseGlow 2.5s ease-in-out infinite",
        "heart-burst": "heartBurst 2.4s ease-out forwards",
      },
    },
  },
  plugins: [],
};
export default config;
