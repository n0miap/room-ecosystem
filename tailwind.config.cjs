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
    'bl-card',
    'bl-inset',
    'bl-tile',
    'bl-tile-amber-on',
    'bl-tile-sky-on',
    'bl-tile-cyan-on',
    'bl-fan-spin',
    'bl-switch',
    'bl-toggle-pill',
    'bl-toggle-pill-track',
    'bl-toggle-pill-knob',
    'bl-range',
    'bl-range-amber',
    'bl-range-cyan',
    'bl-range-violet',
    'bl-details',
    'bl-summary',
    'bl-dropdown',
    'bl-dropdown-menu',
    'bl-theme-tile',
    'bl-theme-active',
    'bl-nav-item',
    'bl-nav-active',
    { pattern: /^(bg|text|border)-(slate|cyan|sky|emerald|amber|rose|indigo|violet|purple|teal|yellow)-(300|400|500|600|700|800|900|950)$/ }
  ],
  theme: {
    extend: {}
  },
  plugins: []
};
