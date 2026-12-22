// Catalog of standalone cognitive tests covering complementary neuropsychological domains.

export function clampScore(value, min = 10, max = 100) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export const CONTEXT_TAGS = [
  { id: 'well-rested', label: 'Well-rested' },
  { id: 'tired', label: 'Tired' },
  { id: 'caffeinated', label: 'Caffeinated' },
  { id: 'focused', label: 'Focused' },
  { id: 'post-meal', label: 'Post-meal' },
  { id: 'stressed', label: 'Stressed' },
];

export const TEST_CATALOG = [
  {
    id: 'pvt',
    name: 'Psychomotor Vigilance',
    shortName: 'Vigilance',
    domain: 'Alertness & Reaction',
    durationLabel: '~30s',
    description: 'Respond the instant the calm terracotta field turns emerald green. Measures raw processing speed and momentary attention lapses.',
    instructions: 'Wait until the surface shifts from terracotta to green, then click, tap, or press Space immediately. Responding before green counts as a false start and retries the trial.',
    scienceBrief: 'Modeled on the Psychomotor Vigilance Task (PVT) — the chronobiology gold standard for tracking circadian alertness and sleep-wake fatigue.',
    primaryLabel: 'Median RT',
    primaryUnit: 'ms',
    higherIsBetter: false,
    accent: '#1E7E5C',
    accentSoft: '#E5F3ED',
    shortcutHint: 'Space or tap',
  },
  {
    id: 'stroop',
    name: 'Chromatic Interference',
    shortName: 'Stroop',
    domain: 'Executive Control',
    durationLabel: '~35s',
    description: 'Select the ink color of the displayed word while ignoring what the word reads. Reveals inhibitory focus and resistance to distraction.',
    instructions: 'Identify the ink color — never the written word — as quickly and accurately as you can across 16 trials. Mixes matching and conflicting color words.',
    scienceBrief: 'Adapted from the Stroop Color-Word Task, probing selective attention, impulse inhibition, and frontal executive control.',
    primaryLabel: 'Incongruent RT',
    primaryUnit: 'ms',
    higherIsBetter: false,
    accent: '#B8503A',
    accentSoft: '#F8E9E6',
    shortcutHint: 'Keys 1–4 or R/B/G/A',
  },
  {
    id: 'spatial',
    name: 'Spatial Sequence',
    shortName: 'Spatial',
    domain: 'Visuospatial Memory',
    durationLabel: '~60s',
    description: 'Observe a quiet sequence of illuminated tiles and replay the exact path. Expands adaptively from a 3×3 grid up to 5×5.',
    instructions: 'Watch the tiles illuminate one by one, then tap them back in the same order. You have two lives; each completed sequence adds one more step.',
    scienceBrief: 'Based on the Corsi Block-Tapping Task, assessing visuospatial sketchpad capacity and short-term sequence encoding.',
    primaryLabel: 'Max Span',
    primaryUnit: 'tiles',
    higherIsBetter: true,
    accent: '#2B5EA8',
    accentSoft: '#E8EFF8',
    shortcutHint: 'Tap or click tiles',
  },
  {
    id: 'nback',
    name: 'Working Memory Stream',
    shortName: '2-Back',
    domain: 'Working Memory',
    durationLabel: '~50s',
    description: 'Track a steady rhythm of single letters and flag every time the current letter matches the one shown two steps earlier.',
    instructions: 'Focus on the stream of 20 letters. Press Match (or Space) only when the letter on screen equals the letter from 2 steps ago. Stay quiet on non-matches.',
    scienceBrief: 'A classic 2-Back continuous updating task sensitive to sustained concentration, mental bandwidth, and complex meeting readiness.',
    primaryLabel: 'Accuracy',
    primaryUnit: '%',
    higherIsBetter: true,
    accent: '#7A4B63',
    accentSoft: '#F2EAEE',
    shortcutHint: 'Space or tap Match',
  },
  {
    id: 'trail',
    name: 'Trail Switch',
    shortName: 'Trail B',
    domain: 'Mental Flexibility',
    durationLabel: '~35s',
    description: 'Connect numbered and lettered nodes in alternating order from 1 through H as swiftly as accuracy permits.',
    instructions: 'Tap 1 to begin the timer, then alternate between numbers and letters in order: 1 → A → 2 → B → 3 → C … up to 8 → H.',
    scienceBrief: 'Digitized from the Trail Making Test Part B, measuring visual scanning, set-shifting, and agile executive switching.',
    primaryLabel: 'Completion',
    primaryUnit: 's',
    higherIsBetter: false,
    accent: '#C98218',
    accentSoft: '#FAF0E0',
    shortcutHint: 'Tap nodes in order',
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
