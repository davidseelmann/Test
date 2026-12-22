// Statistical & circadian inference engine built on per-exercise z-scores.
// Each exercise's parametric distribution (Log-Normal, Normal, Logit-Normal) is
// fit independently from ALL attempts of that exercise, so every z-score updates
// retroactively on every new attempt, deletion, or import.

import { TEST_CATALOG, TEST_MAP, CONTEXT_TAGS } from './tests/catalog.js?v=4';
import { fitExerciseDistributions, formatZ, formatZShort } from './stats.js?v=4';

export const TIME_BLOCKS = [
  { id: 'early', label: 'Early', rangeLabel: '05:00–08:00', shortRange: '5–8h', match: (h) => h >= 5 && h < 8 },
  { id: 'morning', label: 'Morning', rangeLabel: '08:00–11:00', shortRange: '8–11h', match: (h) => h >= 8 && h < 11 },
  { id: 'midday', label: 'Midday', rangeLabel: '11:00–14:00', shortRange: '11–14h', match: (h) => h >= 11 && h < 14 },
  { id: 'afternoon', label: 'Afternoon', rangeLabel: '14:00–17:00', shortRange: '14–17h', match: (h) => h >= 14 && h < 17 },
  { id: 'evening', label: 'Evening', rangeLabel: '17:00–20:00', shortRange: '17–20h', match: (h) => h >= 17 && h < 20 },
  { id: 'night', label: 'Night', rangeLabel: '20:00–05:00', shortRange: '20–5h', match: (h) => h >= 20 || h < 5 },
];

export const WEEKDAYS_MON_FIRST = [
  { dow: 1, short: 'Mon', full: 'Monday' },
  { dow: 2, short: 'Tue', full: 'Tuesday' },
  { dow: 3, short: 'Wed', full: 'Wednesday' },
  { dow: 4, short: 'Thu', full: 'Thursday' },
  { dow: 5, short: 'Fri', full: 'Friday' },
  { dow: 6, short: 'Sat', full: 'Saturday' },
  { dow: 0, short: 'Sun', full: 'Sunday' },
];

export function timeBlockForHour(hour) {
  return TIME_BLOCKS.find((b) => b.match(hour)) || TIME_BLOCKS[5];
}

function summarizeZ(values) {
  const valid = values.filter((v) => v !== null && v !== undefined && Number.isFinite(v));
  const n = valid.length;
  if (n === 0) {
    return { n: 0, mean: null, median: null, min: null, max: null, sd: null };
  }
  const sorted = [...valid].sort((a, b) => a - b);
  const mean = valid.reduce((a, b) => a + b, 0) / n;
  const mid = Math.floor(n / 2);
  const median = n % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const variance = valid.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n;
  return {
    n,
    mean,
    median,
    min: sorted[0],
    max: sorted[n - 1],
    sd: Math.sqrt(variance),
  };
}

export function formatHour(hour) {
  return `${String(hour).padStart(2, '0')}:00`;
}

export function confidenceForCount(n) {
  if (n >= 25) return { level: 'reliable', label: 'Reliable' };
  if (n >= 10) return { level: 'emerging', label: 'Emerging' };
  return { level: 'early', label: 'Early' };
}

export function analyzeSessions(allSessions, { testFilter = 'all', rangeDays = 0 } = {}) {
  // Always fit each exercise's distribution on ALL recorded sessions for that exercise
  // so every attempt's z-score is retroactively up to date.
  const { distributions, enriched } = fitExerciseDistributions(allSessions);

  const now = Date.now();
  const cutoff = rangeDays > 0 ? now - rangeDays * 86400000 : 0;

  const filtered = enriched
    .filter((s) => (testFilter === 'all' || s.testId === testFilter))
    .filter((s) => (cutoff === 0 || s.timestamp >= cutoff))
    .sort((a, b) => a.timestamp - b.timestamp);

  // Only sessions with a defined z-score (i.e. exercise has n >= 2) participate in z aggregations
  const zScores = filtered.map((s) => s.z);
  const overall = summarizeZ(zScores);
  overall.totalRuns = filtered.length;
  const confidence = confidenceForCount(overall.n);

  const activeDistribution = testFilter !== 'all' ? distributions[testFilter] : null;

  // Per time-of-day block
  const blockStats = TIME_BLOCKS.map((block) => {
    const items = filtered.filter((s) => block.match(s.localHour));
    const stats = summarizeZ(items.map((s) => s.z));
    return {
      ...block,
      ...stats,
      rawCount: items.length,
    };
  });

  // Per hour (0..23)
  const hourStats = Array.from({ length: 24 }, (_, hour) => {
    const items = filtered.filter((s) => s.localHour === hour);
    const stats = summarizeZ(items.map((s) => s.z));
    return { hour, label: formatHour(hour), ...stats, rawCount: items.length };
  });

  // Per weekday (Mon -> Sun)
  const weekdayStats = WEEKDAYS_MON_FIRST.map((day) => {
    const items = filtered.filter((s) => s.dayOfWeek === day.dow);
    const stats = summarizeZ(items.map((s) => s.z));
    return {
      ...day,
      isWeekend: day.dow === 0 || day.dow === 6,
      ...stats,
      rawCount: items.length,
    };
  });

  // Weekday vs Weekend
  const weekdayItems = filtered.filter((s) => !s.isWeekend);
  const weekendItems = filtered.filter((s) => s.isWeekend);
  const weekdayVsWeekend = {
    weekday: summarizeZ(weekdayItems.map((s) => s.z)),
    weekend: summarizeZ(weekendItems.map((s) => s.z)),
  };

  // 7 × 6 Day × TimeBlock heatmap
  const heatmap = WEEKDAYS_MON_FIRST.map((day) => ({
    ...day,
    cells: TIME_BLOCKS.map((block) => {
      const items = filtered.filter((s) => s.dayOfWeek === day.dow && block.match(s.localHour));
      const stats = summarizeZ(items.map((s) => s.z));
      return {
        dayShort: day.short,
        dayFull: day.full,
        blockId: block.id,
        blockLabel: block.label,
        rangeLabel: block.rangeLabel,
        ...stats,
        rawCount: items.length,
      };
    }),
  }));

  // Longitudinal trend (points with defined z) with 5-session rolling mean
  const trendSource = filtered.filter((s) => Number.isFinite(s.z));
  const trendPoints = trendSource.map((s, idx) => {
    const start = Math.max(0, idx - 4);
    const win = trendSource.slice(start, idx + 1).map((x) => x.z);
    const rolling = win.reduce((a, b) => a + b, 0) / win.length;
    return {
      id: s.id,
      timestamp: s.timestamp,
      dateLabel: new Date(s.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      timeLabel: new Date(s.timestamp).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
      testId: s.testId,
      testName: TEST_MAP[s.testId]?.shortName || s.testId,
      primaryMetric: s.primaryMetric,
      primaryUnit: s.primaryUnit,
      z: s.z,
      rolling,
    };
  });

  // Per-exercise domain & distribution summary
  const rangeScoped = enriched.filter((s) => (cutoff === 0 || s.timestamp >= cutoff));
  const domainStats = TEST_CATALOG.map((test) => {
    const dist = distributions[test.id];
    const items = rangeScoped.filter((s) => s.testId === test.id);
    const stats = summarizeZ(items.map((s) => s.z));

    let bestBlock = null;
    for (const block of TIME_BLOCKS) {
      const bItems = items.filter((s) => block.match(s.localHour) && Number.isFinite(s.z));
      if (bItems.length >= 2) {
        const bMean = bItems.reduce((a, b) => a + b.z, 0) / bItems.length;
        if (!bestBlock || bMean > bestBlock.mean) {
          bestBlock = { label: block.label, rangeLabel: block.rangeLabel, mean: bMean, n: bItems.length };
        }
      }
    }

    return {
      test,
      dist,
      ...stats,
      rawCount: items.length,
      bestBlock,
    };
  });

  // Tag impact deltas in z units
  const tagImpacts = CONTEXT_TAGS.map((tag) => {
    const withTag = filtered.filter((s) => Number.isFinite(s.z) && Array.isArray(s.tags) && s.tags.includes(tag.id));
    const withoutTag = filtered.filter((s) => Number.isFinite(s.z) && (!Array.isArray(s.tags) || !s.tags.includes(tag.id)));
    if (withTag.length === 0 || withoutTag.length === 0) return null;
    const withMean = withTag.reduce((a, b) => a + b.z, 0) / withTag.length;
    const withoutMean = withoutTag.reduce((a, b) => a + b.z, 0) / withoutTag.length;
    return {
      id: tag.id,
      label: tag.label,
      n: withTag.length,
      withMean,
      withoutMean,
      delta: withMean - withoutMean,
    };
  }).filter(Boolean).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  // Peak / Trough blocks
  const populatedBlocks = blockStats.filter((b) => b.n > 0);
  const reliableBlocks = blockStats.filter((b) => b.n >= 2);
  const blockPool = reliableBlocks.length >= 2 ? reliableBlocks : populatedBlocks;
  const sortedBlocks = [...blockPool].sort((a, b) => b.mean - a.mean);
  const peakBlock = sortedBlocks[0] || null;
  const troughBlock = sortedBlocks.length >= 2 ? sortedBlocks[sortedBlocks.length - 1] : null;

  // Best / softest weekday
  const populatedDays = weekdayStats.filter((d) => d.n > 0);
  const reliableDays = weekdayStats.filter((d) => d.n >= 2);
  const dayPool = reliableDays.length >= 2 ? reliableDays : populatedDays;
  const sortedDays = [...dayPool].sort((a, b) => b.mean - a.mean);
  const bestDay = sortedDays[0] || null;
  const softestDay = sortedDays.length >= 2 ? sortedDays[sortedDays.length - 1] : null;

  // Concise z-based guidance bullets
  const guidance = [];
  if (peakBlock) {
    guidance.push({
      title: 'Peak',
      text: `${peakBlock.label} (${peakBlock.rangeLabel}) · ${formatZShort(peakBlock.mean)}`,
    });
  }
  if (troughBlock && peakBlock && peakBlock.id !== troughBlock.id) {
    guidance.push({
      title: 'Dip',
      text: `${troughBlock.label} (${troughBlock.rangeLabel}) · ${formatZShort(troughBlock.mean)}`,
    });
  }
  if (weekdayVsWeekend.weekday.n >= 2 && weekdayVsWeekend.weekend.n >= 2) {
    guidance.push({
      title: 'Week',
      text: `Wkday ${formatZShort(weekdayVsWeekend.weekday.mean)} vs Wkend ${formatZShort(weekdayVsWeekend.weekend.mean)}`,
    });
  }
  if (tagImpacts.length > 0) {
    const topTag = tagImpacts.find((t) => Math.abs(t.delta) >= 0.15 && t.n >= 2);
    if (topTag) {
      guidance.push({
        title: 'Tag',
        text: `${topTag.label} (${formatZShort(topTag.delta)})`,
      });
    }
  }
  if (guidance.length < 4 && bestDay && softestDay && bestDay.dow !== softestDay.dow) {
    guidance.push({
      title: 'Best day',
      text: `${bestDay.short} ${formatZShort(bestDay.mean)} · Low ${softestDay.short} ${formatZShort(softestDay.mean)}`,
    });
  }

  return {
    filtered,
    enriched,
    distributions,
    activeDistribution,
    overall,
    confidence,
    blockStats,
    hourStats,
    weekdayStats,
    weekdayVsWeekend,
    heatmap,
    trendPoints,
    domainStats,
    tagImpacts,
    peakBlock,
    troughBlock,
    bestDay,
    softestDay,
    guidance,
    formatZ,
    formatZShort,
  };
}
