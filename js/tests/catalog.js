// Minimal catalog of standalone cognitive tests.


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
    accent: '#15B87B',
    accentSoft: '#DFF9EE',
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
    accent: '#FF5C6C',
    accentSoft: '#FFE5E8',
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
    accent: '#3B82F6',
    accentSoft: '#E1EEFF',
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
    accent: '#9B5DE5',
    accentSoft: '#F1E6FF',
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
    accent: '#F59E0B',
    accentSoft: '#FFF3C7',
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
