// Design tokens (pure JS, no React): colours, spacing, type, radii.
// Every text/background pair used in the UI is listed in CONTRAST_PAIRS and
// checked by tests/contrast.test.js against WCAG AA (4.5:1 text, 3:1 borders
// and graphics), a lesson carried over from Projects 1–4.
export const colors = {
  bg: '#f3f5f8',
  surface: '#ffffff',
  column: '#e6e9ee',
  text: '#1f2933',
  textMuted: '#4b5563',
  border: '#7b8794',
  borderSubtle: '#d2d6dc',
  primary: '#1d4ed8',
  primaryHover: '#1e40af',
  primaryText: '#ffffff',
  primarySoft: '#dbeafe',
  danger: '#b91c1c',
  dangerSoft: '#fee2e2',
  success: '#166534',
  successSoft: '#dcfce7',
  warning: '#854d0e',
  warningSoft: '#fef3c7',
  focus: '#1d4ed8',
  overlay: 'rgba(17, 24, 39, 0.55)'
};

// Label colour names (shared with the server) → readable pairs.
export const labelColors = {
  gray: { bg: '#e5e7eb', fg: '#1f2933' },
  red: { bg: '#fee2e2', fg: '#991b1b' },
  orange: { bg: '#ffedd5', fg: '#9a3412' },
  yellow: { bg: '#fef3c7', fg: '#854d0e' },
  green: { bg: '#dcfce7', fg: '#166534' },
  teal: { bg: '#ccfbf1', fg: '#115e59' },
  blue: { bg: '#dbeafe', fg: '#1e40af' },
  purple: { bg: '#ede9fe', fg: '#5b21b6' },
  pink: { bg: '#fce7f3', fg: '#9d174d' }
};

// Board header colours, always with white text.
export const boardColors = {
  blue: '#1d4ed8',
  green: '#15803d',
  purple: '#6d28d9',
  orange: '#c2410c',
  teal: '#0f766e',
  gray: '#475569'
};

// Priorities are shown with a word and a colour, never colour alone.
export const priorityColors = {
  low: { bg: '#e5e7eb', fg: '#374151' },
  medium: { bg: '#dbeafe', fg: '#1e40af' },
  high: { bg: '#ffedd5', fg: '#9a3412' },
  urgent: { bg: '#fee2e2', fg: '#991b1b' }
};

export const theme = {
  colors,
  labelColors,
  boardColors,
  priorityColors,
  font: {
    body: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
    mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
  },
  space: function space(n) { return `${n * 4}px`; },
  radius: { sm: '4px', md: '8px', lg: '12px', pill: '999px' },
  shadow: { card: '0 1px 2px rgba(17, 24, 39, 0.12)', raised: '0 8px 24px rgba(17, 24, 39, 0.18)' },
  breakpoints: { sm: '480px', md: '768px', lg: '1024px', xl: '1440px' }
};

// [foreground, background, minimum ratio, where it's used]
export const CONTRAST_PAIRS = [
  [colors.text, colors.bg, 4.5, 'body text on page'],
  [colors.text, colors.surface, 4.5, 'text on cards and dialogs'],
  [colors.text, colors.column, 4.5, 'list titles on columns'],
  [colors.textMuted, colors.surface, 4.5, 'secondary text on cards'],
  [colors.textMuted, colors.column, 4.5, 'secondary text on columns'],
  [colors.textMuted, colors.bg, 4.5, 'secondary text on page'],
  [colors.primary, colors.surface, 4.5, 'links on white'],
  [colors.primary, colors.bg, 4.5, 'links on page'],
  [colors.primaryText, colors.primary, 4.5, 'primary button'],
  [colors.primaryText, colors.primaryHover, 4.5, 'primary button hover'],
  [colors.primaryHover, colors.primarySoft, 4.5, 'selected item text'],
  [colors.danger, colors.surface, 4.5, 'error text'],
  [colors.danger, colors.dangerSoft, 4.5, 'error banner'],
  [colors.primaryText, colors.danger, 4.5, 'danger button'],
  [colors.success, colors.successSoft, 4.5, 'success banner'],
  [colors.warning, colors.warningSoft, 4.5, 'warning banner (overdue)'],
  [colors.border, colors.surface, 3, 'input borders'],
  [colors.border, colors.column, 3, 'input borders on columns'],
  [colors.focus, colors.surface, 3, 'focus ring on white'],
  [colors.focus, colors.column, 3, 'focus ring on columns'],
  [colors.focus, colors.bg, 3, 'focus ring on page'],
  ...Object.entries(labelColors).map(function label([name, pair]) { return [pair.fg, pair.bg, 4.5, `label ${name}`]; }),
  ...Object.entries(priorityColors).map(function priority([name, pair]) { return [pair.fg, pair.bg, 4.5, `priority ${name}`]; }),
  ...Object.entries(boardColors).map(function board([name, color]) { return ['#ffffff', color, 4.5, `board header ${name}`]; })
];
