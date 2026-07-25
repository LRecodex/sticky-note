'use strict';

// Shared colour palette for notes. Exposed on window for the note & settings
// renderers (loaded via a plain <script> tag, no bundler required).
window.STICKY = {
  colors: {
    yellow:   { name: 'Yellow',   paper: '#FFF7C4', header: '#FFE873', ink: '#4a3f00', accent: '#e0b400' },
    green:    { name: 'Mint',     paper: '#D9F5E0', header: '#9BE7AE', ink: '#0f3d1e', accent: '#3aa564' },
    pink:     { name: 'Pink',     paper: '#FCD9E7', header: '#F5A9C7', ink: '#4d1030', accent: '#d14a86' },
    blue:     { name: 'Sky',      paper: '#D6EBFB', header: '#9CCDF5', ink: '#0b3350', accent: '#3a8fd6' },
    purple:   { name: 'Lavender', paper: '#E9DEFB', header: '#C4A9F5', ink: '#2e1550', accent: '#8a5fd6' },
    orange:   { name: 'Peach',    paper: '#FFE6D2', header: '#FFB877', ink: '#5a2600', accent: '#e07a2e' },
    gray:     { name: 'Slate',    paper: '#E6E9EF', header: '#C2C8D2', ink: '#20242b', accent: '#6b7280' },
    charcoal: { name: 'Charcoal', paper: '#2b2f36', header: '#3a3f48', ink: '#e8eaed', accent: '#8ab4f8', dark: true },
  },
  order: ['yellow', 'green', 'pink', 'blue', 'purple', 'orange', 'gray', 'charcoal'],

  get(key) {
    return this.colors[key] || this.colors.yellow;
  },
};
