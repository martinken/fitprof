export const ROUTINE_TYPES = ['yoga', 'pilates', 'strength', 'hiit'];
export const UI_SIZES = ['small', 'medium', 'large'];
export const THEMES = ['granite', 'mocha', 'sage', 'slate', 'dusk', 'aurora'];
export const FONTS = ['system-sans', 'humanist-sans', 'geometric-sans', 'system-serif', 'book-serif', 'slab-serif', 'monospace'];

export const FONT_LABELS = Object.freeze({
  'system-sans': 'System sans',
  'humanist-sans': 'Humanist sans',
  'geometric-sans': 'Geometric sans',
  'system-serif': 'System serif',
  'book-serif': 'Book serif',
  'slab-serif': 'Slab serif',
  monospace: 'Monospace'
});

export const THEME_LABELS = Object.freeze({
  granite: 'Granite',
  mocha: 'Mocha',
  sage: 'Sage',
  slate: 'Slate',
  dusk: 'Dusk',
  aurora: 'Aurora'
});

export const DEFAULT_EXERCISE = Object.freeze({
  name: '',
  activeSeconds: 30,
  restSeconds: 10,
  cues: '',
  type: ''
});

export const DEFAULT_SETTINGS = Object.freeze({
  uiSize: 'medium',
  theme: 'granite',
  font: 'system-sans'
});

export const ROUTINE_TYPE_LABELS = Object.freeze({
  yoga: 'Yoga',
  pilates: 'Pilates',
  strength: 'Strength',
  hiit: 'HIIT'
});
