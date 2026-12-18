/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: ["./app/**/*.{js,jsx}", "./src/**/*.{js,jsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        canvas: "#FFFFFF",
        card: "#1E261D",
        panel: "#1E261D",
        accent: "#D89B5C",
        "accent-soft": "#EBC9A6",
        mint: "#EBC9A6",
        ink: "#EDE7D6",
        mute: "#9AA38E",
        cream: "#EDE7D6",
        sage: "#9AA38E",
      },
      borderRadius: {
        panel: "12px",
        pill: "8px",
      },
    },
  },
  plugins: [],
};
