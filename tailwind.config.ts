import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        zono: {
          midnight: "#100D1D",
          deepPurple: "#25143F",
          royalViolet: "#8B2BE2",
          neonPink: "#F02C9B",
          softWhite: "#F4EAF5",
          surface: "#17122B",
          surfaceLight: "#20173D",
          card: "#1C1438",
          cardHover: "#231A47",
          border: "#33225A",
          borderGlow: "rgba(240, 44, 155, 0.35)",
          muted: "#A596B8",
        },
      },
      backgroundImage: {
        "gradient-zono": "linear-gradient(135deg, #8B2BE2 0%, #F02C9B 100%)",
        "gradient-zono-hover": "linear-gradient(135deg, #9C3CF3 0%, #FF3DAB 100%)",
        "gradient-dark": "linear-gradient(180deg, #100D1D 0%, #25143F 100%)",
        "gradient-radial": "radial-gradient(var(--tw-gradient-stops))",
      },
      boxShadow: {
        "glow-pink": "0 0 25px -5px rgba(240, 44, 155, 0.5)",
        "glow-violet": "0 0 25px -5px rgba(139, 43, 226, 0.5)",
        "glow-card": "0 8px 32px 0 rgba(16, 13, 29, 0.6)",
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
      },
      animation: {
        float: "float 4s ease-in-out infinite",
        "pulse-glow": "pulseGlow 2.5s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
export default config;
