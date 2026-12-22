// Minimal catalog of standalone cognitive tests.

export function clampScore(value, min = 10, max = 100) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export const CONTEXT_TAGS = [
  { id: 'well-rested', label: 'Rested' },
  { id: 'tired', label: 'Tired' },
  { id: 'caffeinated', label: 'Coffee' },
  { id: 'focused', label: 'Focused' },
  { id: 'post-meal', label: 'Post-meal' },
  { id: 'stressed', label: 'Stressed' },
];

export const TEST_CATALOG = [
  {
    id: 'pvt',
    name: 'Reaction',
    shortName: 'Reaction',
    domain: 'Reaction',
    hint: 'Tap on green',
    durationLabel: '30s',
    primaryLabel: 'Median',
    primaryUnit: 'ms',
    higherIsBetter: false,
    accent: '#1E7E5C',
    accentSoft: '#E5F3ED',
  },
  {
    id: 'stroop',
    name: 'Colors',
    shortName: 'Colors',
    domain: 'Focus',
    hint: 'Ink color',
    durationLabel: '35s',
    primaryLabel: 'RT',
    primaryUnit: 'ms',
    higherIsBetter: false,
    accent: '#B8503A',
    accentSoft: '#F8E9E6',
  },
  {
    id: 'spatial',
    name: 'Memory',
    shortName: 'Memory',
    domain: 'Spatial',
    hint: 'Tile pattern',
    durationLabel: '60s',
    primaryLabel: 'Span',
    primaryUnit: 'tiles',
    higherIsBetter: true,
    accent: '#2B5EA8',
    accentSoft: '#E8EFF8',
  },
  {
    id: 'nback',
    name: '2-Back',
    shortName: '2-Back',
    domain: 'Working',
    hint: '2 steps ago',
    durationLabel: '50s',
    primaryLabel: 'Acc',
    primaryUnit: '%',
    higherIsBetter: true,
    accent: '#7A4B63',
    accentSoft: '#F2EAEE',
  },
  {
    id: 'trail',
    name: 'Trail',
    shortName: 'Trail',
    domain: 'Speed',
    hint: '1→A→2→B',
    durationLabel: '35s',
    primaryLabel: 'Time',
    primaryUnit: 's',
    higherIsBetter: false,
    accent: '#C98218',
    accentSoft: '#FAF0E0',
  },
];

export const TEST_MAP = Object.fromEntries(TEST_CATALOG.map((t) => [t.id, t]));

export function formatPrimaryValue(testId, value) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const test = TEST_MAP[testId];
  if (!test) return String(value);
  if (testId === 'trail') return `${Number(value).toFixed(1)}s`;
  if (testId === 'nback') return `${Math.round(value)}%`;
  if (testId === 'spatial') return `${Math.round(value)} tiles`;
  return `${Math.round(value)} ms`;
}
