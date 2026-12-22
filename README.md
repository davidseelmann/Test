# Cadence — Personal Cognitive Rhythm Lab

A calm, scientifically grounded web app for measuring your reaction speed, attention, executive control, working memory, and mental flexibility — mapped over time of day and days of the week so you can schedule demanding work, meetings, and presentations when your focus naturally peaks.

**Live app:** [https://davidseelmann.github.io/Test/](https://davidseelmann.github.io/Test/)

## Included Tests

Each test stands alone and takes roughly 30–60 seconds so you can drop in whenever you like:

- **Psychomotor Vigilance (PVT)** — *Alertness & Reaction* (~30s): High-precision response speed and lapse tracking modeled on the chronobiology gold standard.
- **Chromatic Interference (Stroop)** — *Executive Control* (~35s): Measures selective attention and impulse inhibition via congruent vs. incongruent color-word trials.
- **Spatial Sequence (Corsi Matrix)** — *Visuospatial Memory* (~60s): Adaptive 3×3 to 5×5 pattern recall with gentle pentatonic audio cues.
- **Working Memory Stream (2-Back)** — *Working Memory* (~50s): Continuous updating task tracking hit rate, false alarms, and balanced accuracy.
- **Trail Switch (Trail Making B)** — *Mental Flexibility* (~35s): Visual scanning and set-shifting (`1 → A → 2 → B … 8 → H`).

## Analysis & Insights

The **Analysis** tab evaluates your saved sessions across:

- **Time-of-day blocks** (Early, Morning, Midday, Afternoon, Evening, Night) and hourly curves
- **Weekday vs. weekend** rhythms
- **Optimal meeting heatmap** (7 days × 6 circadian windows)
- **Longitudinal trend** with a 5-session rolling average
- **Per-domain peaks** and optional **context tag correlations** (`well-rested`, `tired`, `caffeinated`, `focused`, `post-meal`, `stressed`)

You can also toggle **Sample preview** inside Analysis to explore the full charts and scheduling insights before logging weeks of personal data.

## Privacy & Browser Storage

All data stays strictly inside your browser — nothing is sent to a server:

1. **localStorage** holds your complete session history.
2. **IndexedDB** mirrors saves asynchronously as a secondary recovery store.
3. **Persistent browser cookies** (`Max-Age` 400 days, `SameSite=Lax`) store preferences and a compact backup of your most recent sessions within the 4 KB browser cookie limit.

Export to **JSON** or **CSV** (and re-import JSON anytime) from the Analysis page.

## Tech Stack

Pure static HTML5, CSS3, and ES Modules JavaScript — zero build step, instant loading, and custom responsive SVG charts.
