// Per-exercise parametric distribution fitting & retroactive z-score engine.
// Every exercise is modeled independently on its natural statistical scale:
//   - pvt (ms)     : Log-Normal  (Y = ln(ms),     lower raw = better => z = (μ - Y) / σ)
//   - stroop (ms)  : Log-Normal  (Y = ln(ms),     lower raw = better => z = (μ - Y) / σ)
//   - trail (s)    : Log-Normal  (Y = ln(s),      lower raw = better => z = (μ - Y) / σ)
//   - spatial (t)  : Normal      (Y = tiles,      higher raw = better => z = (Y - μ) / σ)
//   - nback (%)    : Logit-Normal(Y = logit(p),   higher raw = better => z = (Y - μ) / σ)

import { TEST_CATALOG } from './tests/catalog.js?v=4';

const LOGIT_EPS = 0.01;
const MIN_SIGMA = 1e-4;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function logit(p) {
  const pc = clamp(p, LOGIT_EPS, 1 - LOGIT_EPS);
  return Math.log(pc / (1 - pc));
}

function sigmoid(y) {
  return 1 / (1 + Math.exp(-y));
}

export const DISTRIBUTION_MODELS = {
  pvt: {
    id: 'log-normal',
    label: 'Log-Normal',
    unit: 'ms',
    higherIsBetter: false,
    toLatent: (x) => Math.log(Math.max(1, Number(x))),
    fromLatent: (y) => Math.exp(y),
    formatCenter: (v) => `${Math.round(v)} ms`,
    formatValue: (v) => `${Math.round(v)} ms`,
  },
  stroop: {
    id: 'log-normal',
    label: 'Log-Normal',
    unit: 'ms',
    higherIsBetter: false,
    toLatent: (x) => Math.log(Math.max(1, Number(x))),
    fromLatent: (y) => Math.exp(y),
    formatCenter: (v) => `${Math.round(v)} ms`,
    formatValue: (v) => `${Math.round(v)} ms`,
  },
  trail: {
    id: 'log-normal',
    label: 'Log-Normal',
    unit: 's',
    higherIsBetter: false,
    toLatent: (x) => Math.log(Math.max(0.1, Number(x))),
    fromLatent: (y) => Math.exp(y),
    formatCenter: (v) => `${Number(v).toFixed(1)}s`,
    formatValue: (v) => `${Number(v).toFixed(1)}s`,
  },
  spatial: {
    id: 'normal',
    label: 'Normal',
    unit: 'tiles',
    higherIsBetter: true,
    toLatent: (x) => Number(x),
    fromLatent: (y) => y,
    formatCenter: (v) => `${Number(v).toFixed(1)} tiles`,
    formatValue: (v) => `${Math.round(v)} tiles`,
  },
  nback: {
    id: 'logit-normal',
    label: 'Logit-Normal',
    unit: '%',
    higherIsBetter: true,
    toLatent: (x) => logit(Number(x) / 100),
    fromLatent: (y) => sigmoid(y) * 100,
    formatCenter: (v) => `${Math.round(v)}%`,
    formatValue: (v) => `${Math.round(v)}%`,
  },
};

export function getDistributionModel(testId) {
  return DISTRIBUTION_MODELS[testId] || DISTRIBUTION_MODELS.spatial;
}

export function formatZ(z, { showUnit = true } = {}) {
  if (z === null || z === undefined || !Number.isFinite(z)) return '—';
  const rounded = Math.abs(z) < 0.005 ? 0 : z;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(2)}${showUnit ? 'σ' : ''}`;
}

export function formatZShort(z) {
  if (z === null || z === undefined || !Number.isFinite(z)) return '—';
  const rounded = Math.abs(z) < 0.05 ? 0 : z;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(1)}σ`;
}

export function zClass(z) {
  if (z === null || z === undefined || !Number.isFinite(z)) return 'is-flat';
  if (z >= 0.15) return 'is-up';
  if (z <= -0.15) return 'is-down';
  return 'is-flat';
}

// Compute unbiased sample mean & standard deviation in latent space
function fitLatent(values) {
  const n = values.length;
  if (n === 0) return { n: 0, mu: null, sigma: null };
  const mu = values.reduce((a, b) => a + b, 0) / n;
  if (n === 1) return { n: 1, mu, sigma: null };
  const variance = values.reduce((acc, v) => acc + (v - mu) ** 2, 0) / (n - 1);
  return { n, mu, sigma: Math.sqrt(variance) };
}

/**
 * Fits each exercise's parametric distribution separately from ALL sessions
 * of that exercise and computes the signed performance z-score for every attempt.
 * Higher z ALWAYS means better performance (faster ms/s, higher tiles/%).
 */
export function fitExerciseDistributions(sessions) {
  const distributions = {};
  const zBySessionId = new Map();

  for (const test of TEST_CATALOG) {
    const model = getDistributionModel(test.id);
    const items = sessions.filter(
      (s) => s && s.testId === test.id && Number.isFinite(Number(s.primaryMetric))
    );
    const raws = items.map((s) => Number(s.primaryMetric));
    const latents = raws.map((x) => model.toLatent(x));
    const { n, mu, sigma } = fitLatent(latents);

    const center = mu !== null ? model.fromLatent(mu) : null;
    const rawMin = raws.length ? Math.min(...raws) : null;
    const rawMax = raws.length ? Math.max(...raws) : null;

    // 1σ natural band around the fitted center (ordered low -> high performance)
    let bandLow = null;
    let bandHigh = null;
    if (mu !== null && sigma !== null && sigma > MIN_SIGMA) {
      bandLow = model.fromLatent(mu - sigma);
      bandHigh = model.fromLatent(mu + sigma);
    }

    // Assign retroactive z-scores to every attempt of this exercise
    for (const s of items) {
      let z = null;
      if (n >= 2) {
        if (sigma === null || sigma <= MIN_SIGMA) {
          z = 0;
        } else {
          const y = model.toLatent(Number(s.primaryMetric));
          z = model.higherIsBetter ? (y - mu) / sigma : (mu - y) / sigma;
        }
      }
      zBySessionId.set(s.id, z);
    }

    distributions[test.id] = {
      testId: test.id,
      modelId: model.id,
      modelLabel: model.label,
      unit: model.unit,
      higherIsBetter: model.higherIsBetter,
      n,
      mu,
      sigma,
      center,
      centerFormatted: center !== null ? model.formatCenter(center) : '—',
      bandLow,
      bandHigh,
      rawMin,
      rawMax,
      latents,
      raws,
      model,
    };
  }

  const enriched = sessions.map((s) => {
    const z = zBySessionId.has(s.id) ? zBySessionId.get(s.id) : null;
    return {
      ...s,
      z,
      distModel: getDistributionModel(s.testId).label,
    };
  });

  return { distributions, enriched };
}

/**
 * Normal PDF helper for plotting the fitted bell curve in latent space.
 */
export function normalPdf(y, mu, sigma) {
  if (!Number.isFinite(sigma) || sigma <= MIN_SIGMA) return 0;
  const z = (y - mu) / sigma;
  return (1 / (sigma * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * z * z);
}
