// Statistical & circadian inference engine for Cadence.
import { TEST_CATALOG, TEST_MAP, CONTEXT_TAGS } from './tests/catalog.js';

export const TIME_BLOCKS = [
  { id: 'early', label: 'Early', rangeLabel: '05:00–08:00', shortRange: '5–8h', match: (h) => h >= 5 && h < 8 },
  { id: 'morning', label: 'Morning', rangeLabel: '08:00–11:00', shortRange: '8–11h', match: (h) => h >= 8 && h < 11 },
  { id: 'midday', label: 'Midday', rangeLabel: '11:00–14:00', shortRange: '11–14h', match: (h) => h >= 11 && h < 14 },
  { id: 'afternoon', label: 'Afternoon', rangeLabel: '14:00–17:00', shortRange: '14–17h', match: (h) => h >= 14 && h < 17 },
  { id: 'evening', label: 'Evening', rangeLabel: '17:00–20:00', shortRange: '17–20h', match: (h) => h >= 17 && h < 20 },
  { id: 'night', label: 'Night', rangeLabel: '20:00–05:00', shortRange: '20–5h', match: (h) => h >= 20 || h < 5 },
];

// Monday-first weekday ordering matching calendar work-week intuition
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

function summarize(scores) {
  const n = scores.length;
  if (n === 0) {
    return { n: 0, mean: null, median: null, min: null, max: null, sd: null };
  }
  const sorted = [...scores].sort((a, b) => a - b);
  const sum = scores.reduce((a, b) => a + b, 0);
  const mean = sum / n;
  const mid = Math.floor(n / 2);
  const median = n % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const variance = scores.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n;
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
  if (n >= 25) return { level: 'reliable', label: 'Reliable pattern' };
  if (n >= 10) return { level: 'emerging', label: 'Emerging pattern' };
  return { level: 'early', label: 'Early signal' };
}

export function analyzeSessions(allSessions, { testFilter = 'all', rangeDays = 0 } = {}) {
  const now = Date.now();
  const cutoff = rangeDays > 0 ? now - rangeDays * 86400000 : 0;

  const filtered = allSessions
    .filter((s) => (testFilter === 'all' || s.testId === testFilter))
    .filter((s) => (cutoff === 0 || s.timestamp >= cutoff))
    .sort((a, b) => a.timestamp - b.timestamp);

  const overallScores = filtered.map((s) => s.score);
  const overall = summarize(overallScores);
  const confidence = confidenceForCount(overall.n);

  // Per time-of-day block
  const blockStats = TIME_BLOCKS.map((block) => {
    const items = filtered.filter((s) => block.match(s.localHour));
    const stats = summarize(items.map((s) => s.score));
    return {
      ...block,
      ...stats,
      delta: overall.mean !== null && stats.mean !== null ? stats.mean - overall.mean : null,
    };
  });

  // Per hour (0..23) — only populate hours present or keep full list
  const hourStats = Array.from({ length: 24 }, (_, hour) => {
    const items = filtered.filter((s) => s.localHour === hour);
    const stats = summarize(items.map((s) => s.score));
    return { hour, label: formatHour(hour), ...stats };
  });

  // Per weekday (Monday -> Sunday)
  const weekdayStats = WEEKDAYS_MON_FIRST.map((day) => {
    const items = filtered.filter((s) => s.dayOfWeek === day.dow);
    const stats = summarize(items.map((s) => s.score));
    return {
      ...day,
      isWeekend: day.dow === 0 || day.dow === 6,
      ...stats,
      delta: overall.mean !== null && stats.mean !== null ? stats.mean - overall.mean : null,
    };
  });

  // Weekday vs Weekend comparison
  const weekdayItems = filtered.filter((s) => !s.isWeekend);
  const weekendItems = filtered.filter((s) => s.isWeekend);
  const weekdayVsWeekend = {
    weekday: summarize(weekdayItems.map((s) => s.score)),
    weekend: summarize(weekendItems.map((s) => s.score)),
  };

  // 7 × 6 Day × TimeBlock heatmap matrix
  const heatmap = WEEKDAYS_MON_FIRST.map((day) => ({
    ...day,
    cells: TIME_BLOCKS.map((block) => {
      const items = filtered.filter((s) => s.dayOfWeek === day.dow && block.match(s.localHour));
      const stats = summarize(items.map((s) => s.score));
      return {
        dayShort: day.short,
        dayFull: day.full,
        blockId: block.id,
        blockLabel: block.label,
        rangeLabel: block.rangeLabel,
        ...stats,
      };
    }),
  }));

  // Longitudinal trend with 5-session rolling average
  const trendPoints = filtered.map((s, idx) => {
    const start = Math.max(0, idx - 4);
    const win = filtered.slice(start, idx + 1).map((x) => x.score);
    const rolling = win.reduce((a, b) => a + b, 0) / win.length;
    return {
      id: s.id,
      timestamp: s.timestamp,
      dateLabel: new Date(s.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      timeLabel: new Date(s.timestamp).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
      testId: s.testId,
      testName: TEST_MAP[s.testId]?.shortName || s.testId,
      score: s.score,
      rolling,
    };
  });

  // Per-domain summary (always across rangeDays, independent of testFilter for context)
  const rangeScoped = allSessions.filter((s) => (cutoff === 0 || s.timestamp >= cutoff));
  const domainStats = TEST_CATALOG.map((test) => {
    const items = rangeScoped.filter((s) => s.testId === test.id);
    const stats = summarize(items.map((s) => s.score));
    const primaries = items.map((s) => s.primaryMetric).filter((v) => Number.isFinite(v));
    const avgPrimary = primaries.length ? primaries.reduce((a, b) => a + b, 0) / primaries.length : null;

    // Best block per domain
    let bestBlock = null;
    for (const block of TIME_BLOCKS) {
      const bItems = items.filter((s) => block.match(s.localHour));
      if (bItems.length >= 2) {
        const bMean = bItems.reduce((a, b) => a + b.score, 0) / bItems.length;
        if (!bestBlock || bMean > bestBlock.mean) {
          bestBlock = { label: block.label, rangeLabel: block.rangeLabel, mean: bMean, n: bItems.length };
        }
      }
    }

    return {
      test,
      ...stats,
      avgPrimary,
      bestBlock,
    };
  });

  // Tag impact deltas (sessions with tag vs sessions without tag)
  const tagImpacts = CONTEXT_TAGS.map((tag) => {
    const withTag = filtered.filter((s) => Array.isArray(s.tags) && s.tags.includes(tag.id));
    const withoutTag = filtered.filter((s) => !Array.isArray(s.tags) || !s.tags.includes(tag.id));
    if (withTag.length === 0 || withoutTag.length === 0) return null;
    const withMean = withTag.reduce((a, b) => a + b.score, 0) / withTag.length;
    const withoutMean = withoutTag.reduce((a, b) => a + b.score, 0) / withoutTag.length;
    return {
      id: tag.id,
      label: tag.label,
      n: withTag.length,
      withMean,
      withoutMean,
      delta: withMean - withoutMean,
    };
  }).filter(Boolean).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  // Identify Peak and Trough blocks (prefer blocks with n >= 2 when available)
  const populatedBlocks = blockStats.filter((b) => b.n > 0);
  const reliableBlocks = blockStats.filter((b) => b.n >= 2);
  const blockPool = reliableBlocks.length >= 2 ? reliableBlocks : populatedBlocks;
  const sortedBlocks = [...blockPool].sort((a, b) => b.mean - a.mean);
  const peakBlock = sortedBlocks[0] || null;
  const troughBlock = sortedBlocks.length >= 2 ? sortedBlocks[sortedBlocks.length - 1] : null;

  // Peak hour (prefer n >= 2)
  const populatedHours = hourStats.filter((h) => h.n > 0);
  const reliableHours = hourStats.filter((h) => h.n >= 2);
  const hourPool = reliableHours.length >= 2 ? reliableHours : populatedHours;
  const peakHour = [...hourPool].sort((a, b) => b.mean - a.mean)[0] || null;

  // Best weekday (prefer n >= 2)
  const populatedDays = weekdayStats.filter((d) => d.n > 0);
  const reliableDays = weekdayStats.filter((d) => d.n >= 2);
  const dayPool = reliableDays.length >= 2 ? reliableDays : populatedDays;
  const sortedDays = [...dayPool].sort((a, b) => b.mean - a.mean);
  const bestDay = sortedDays[0] || null;
  const softestDay = sortedDays.length >= 2 ? sortedDays[sortedDays.length - 1] : null;

  // Chronotype label based on peak block
  let chronotype = null;
  if (peakBlock && overall.n >= 6) {
    if (peakBlock.id === 'early' || peakBlock.id === 'morning') chronotype = 'Morning-leaning rhythm';
    else if (peakBlock.id === 'midday') chronotype = 'Midday-peak rhythm';
    else if (peakBlock.id === 'afternoon') chronotype = 'Afternoon-peak rhythm';
    else chronotype = 'Evening-leaning rhythm';
  }

  // Plain-English scheduling & cognitive guidance
  const guidance = [];
  if (peakBlock) {
    const gapText = troughBlock
      ? ` — averaging ${Math.round(peakBlock.mean - troughBlock.mean)} points ahead of ${troughBlock.label} (${troughBlock.rangeLabel}).`
      : ` with a mean index of ${Math.round(peakBlock.mean)}.`;
    guidance.push({
      title: 'High-stakes meetings & presentations',
      text: `Aim for ${peakBlock.label} (${peakBlock.rangeLabel})${gapText}`,
    });
  }
  if (troughBlock && peakBlock && peakBlock.id !== troughBlock.id) {
    guidance.push({
      title: 'Protect your low-energy window',
      text: `Scores dip during ${troughBlock.label} (${troughBlock.rangeLabel}, avg ${Math.round(troughBlock.mean)}). Good window for routine admin, light reading, or a short reset.`,
    });
  }
  if (weekdayVsWeekend.weekday.n >= 2 && weekdayVsWeekend.weekend.n >= 2) {
    const diff = Math.round(weekdayVsWeekend.weekday.mean - weekdayVsWeekend.weekend.mean);
    if (Math.abs(diff) >= 2) {
      const winner = diff > 0 ? 'Weekdays' : 'Weekends';
      guidance.push({
        title: 'Weekday vs. weekend balance',
        text: `${winner} currently score ${Math.abs(diff)} points higher on average (${Math.round(weekdayVsWeekend.weekday.mean)} vs. ${Math.round(weekdayVsWeekend.weekend.mean)}).`,
      });
    } else {
      guidance.push({
        title: 'Weekday vs. weekend balance',
        text: `Your focus holds steady across the week — weekdays (${Math.round(weekdayVsWeekend.weekday.mean)}) and weekends (${Math.round(weekdayVsWeekend.weekend.mean)}) are nearly matched.`,
      });
    }
  }
  if (tagImpacts.length > 0) {
    const topPos = tagImpacts.find((t) => t.delta >= 2 && t.n >= 2);
    const topNeg = tagImpacts.find((t) => t.delta <= -2 && t.n >= 2);
    if (topPos) {
      guidance.push({
        title: `Positive signal: ${topPos.label}`,
        text: `Sessions tagged "${topPos.label}" average +${Math.round(topPos.delta)} points higher (n=${topPos.n}).`,
      });
    } else if (topNeg) {
      guidance.push({
        title: `Drag signal: ${topNeg.label}`,
        text: `Sessions tagged "${topNeg.label}" average ${Math.round(topNeg.delta)} points lower (n=${topNeg.n}).`,
      });
    }
  }
  if (guidance.length < 4 && bestDay && softestDay && bestDay.dow !== softestDay.dow) {
    guidance.push({
      title: 'Best days for deep work',
      text: `${bestDay.full} leads your weekly rhythm (${Math.round(bestDay.mean)}), while ${softestDay.full} tends to be softer (${Math.round(softestDay.mean)}).`,
    });
  }

  // Domain-specific peak split note if two domains peak at different times
  const domainsWithPeak = domainStats.filter((d) => d.bestBlock);
  if (domainsWithPeak.length >= 2) {
    const distinct = [...new Set(domainsWithPeak.map((d) => d.bestBlock.label))];
    if (distinct.length >= 2 && guidance.length < 4) {
      const a = domainsWithPeak[0];
      const b = domainsWithPeak.find((d) => d.bestBlock.label !== a.bestBlock.label);
      guidance.push({
        title: 'Task-specific windows',
        text: `${a.test.shortName} peaks in the ${a.bestBlock.label} (${a.bestBlock.rangeLabel}), whereas ${b.test.shortName} peaks in the ${b.bestBlock.label} (${b.bestBlock.rangeLabel}).`,
      });
    }
  }

  return {
    filtered,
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
    peakHour,
    bestDay,
    softestDay,
    chronotype,
    guidance,
  };
}
