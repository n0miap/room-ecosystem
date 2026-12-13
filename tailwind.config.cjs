/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './index.html',
    './js/**/*.js'
  ],
  safelist: [
    'hidden',
    'block',
    'inline-flex',
    'flex',
    'grid',
    'cell-highlight',
    'ph-subtab',
    'ph-summary',
    'ph-table-wrap',
    'ph-wire-flow',
    'ph-sim-canvas',
    { pattern: /^(bg|text|border)-(slate|cyan|sky|emerald|amber|rose|indigo|violet)-(400|500|600|700|800)$/ }
  ],
  theme: {
    extend: {}
  },
  plugins: []
};
