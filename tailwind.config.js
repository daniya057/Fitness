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
        mute: "#B3BCA5",
        cream: "#EDE7D6",
        sage: "#B3BCA5",
      },
      borderRadius: {
        panel: "16px",
        pill: "10px",
      },
    },
  },
  plugins: [],
};
