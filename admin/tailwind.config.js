/** @type {import('tailwindcss').Config} */

// ---------------------------------------------------------------------------
// LIVE THEME PALETTE
// The admin screens were written with slate / blue / indigo / purple / sky
// classes. Those scales are built here from CSS variables (index.css):
//   --a1 / --a1d  main accent and its deep step (text, solid buttons)
//   --a2 / --a2d  second accent
// Picking a theme (the colour dots in the top bar) changes the variables and
// every screen flows to the new colour. Status colours (emerald, green, amber,
// red, rose, orange, teal) stay fixed because they carry meaning.
// ---------------------------------------------------------------------------
const mix = (a, b, pct) => `color-mix(in oklab, ${a} ${pct}%, ${b})`;
const withAlpha = (c) => `color-mix(in oklab, ${c} calc(<alpha-value> * 100%), transparent)`;

// light steps mix the accent with white, deep steps darken the deep accent
const accentScale = (base, deep) => {
  const s = {
    50: mix(base, '#ffffff', 9),
    100: mix(base, '#ffffff', 17),
    200: mix(base, '#ffffff', 32),
    300: mix(base, '#ffffff', 52),
    400: mix(base, '#ffffff', 76),
    500: base,
    600: deep,
    700: mix(deep, '#000000', 82),
    800: mix(deep, '#000000', 66),
    900: mix(deep, '#000000', 52),
    950: mix(deep, '#000000', 30)
  };
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, withAlpha(v)]));
};

// neutrals: a stone grey lightly tinted by the main accent
const STONE = {
  50: '#fafaf9', 100: '#f4f3f1', 200: '#e9e6e3', 300: '#d8d3ce', 400: '#a29b95',
  500: '#7a736e', 600: '#5e5853', 700: '#4a4541', 800: '#33302d', 900: '#211e1c', 950: '#141210'
};
const TINT = { 50: 5, 100: 6, 200: 8, 300: 9, 400: 10, 500: 11, 600: 11, 700: 12, 800: 12, 900: 12, 950: 10 };
const neutral = Object.fromEntries(Object.entries(STONE).map(([k, v]) => [k, withAlpha(mix('var(--a1d)', v, TINT[k]))]));

const primary = accentScale('var(--a1)', 'var(--a1d)');
const deeper = accentScale(mix('var(--a1)', 'var(--a1d)', 40), mix('var(--a1d)', '#000000', 88));
const second = accentScale('var(--a2)', 'var(--a2d)');
const blend = accentScale(mix('var(--a1)', 'var(--a2)', 55), mix('var(--a1d)', 'var(--a2d)', 55));

export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        slate: neutral,
        gray: neutral,
        blue: primary,
        indigo: deeper,
        purple: blend,
        violet: blend,
        fuchsia: blend,
        sky: second,
        cyan: second,
        accent: { DEFAULT: withAlpha('var(--a1)'), deep: withAlpha('var(--a1d)'), 2: withAlpha('var(--a2)'), '2deep': withAlpha('var(--a2d)') },
        admin: {
          sidebar: '#ffffff',
          body: '#fbf7f4',
          card: '#ffffff',
          accent: 'var(--a1d)',
          brand: 'var(--a1)',
          darkText: '#211e1c',
          mutedText: '#7a736e'
        }
      },
      fontFamily: {
        sans: ['Inter', 'Roboto', 'sans-serif'],
        heading: ['Outfit', 'Inter', 'sans-serif'],
      },
      boxShadow: {
        'metoxi': '0 4px 20px -2px rgba(40, 24, 16, 0.08)',
        'metoxi-hover': '0 10px 25px -5px color-mix(in oklab, var(--a1) 22%, transparent)',
      }
    },
  },
  plugins: [],
}
