# Kai-Shiang (Tomy) Fan — Personal Website

Source for [tomy-ksfan.github.io](https://tomy-ksfan.github.io/), a responsive academic portfolio hosted with GitHub Pages.

## Structure

- `index.html` — page content and metadata
- `styles.css` — minimal responsive layout
- `files/` — optimized portrait and social sharing image
- `lab/matrix-completion/` — research case, teaching simulation, aggregate results and their offline generators
- `lab/digital-twin/` — simulated forging trajectory, innovation diagnostics, plan comparison and Kalman teaching example
- `work/forgenet/` — illustrated comparison of step and trajectory splits, recorded partition counts and links to the evaluation code
- `notes/linear-regression/` — introductory note and its example figures

## Local preview

Run a static web server from the repository root and open the provided local URL in a browser.

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Open [the homepage](http://127.0.0.1:4173/), [matrix completion](http://127.0.0.1:4173/lab/matrix-completion/), [the interactive example](http://127.0.0.1:4173/lab/matrix-completion/#experiment) or [the study results](http://127.0.0.1:4173/lab/matrix-completion/#results). GitHub Pages serves the repository directly from `main`. No framework, build step or remote service is required. The research cases use local JavaScript for interaction. Without it the methods, worked examples, matrix study table and downloads are still available.

For the [digital twin case](http://127.0.0.1:4173/lab/digital-twin/), jump to [the recorded run](http://127.0.0.1:4173/lab/digital-twin/#experiment), [uncertainty diagnostics](http://127.0.0.1:4173/lab/digital-twin/#diagnostics), [the four plans](http://127.0.0.1:4173/lab/digital-twin/#plans) or [the Kalman example](http://127.0.0.1:4173/lab/digital-twin/#update). The [ForgeNet case](http://127.0.0.1:4173/work/forgenet/) covers a separate evaluation design.

## Matrix completion

The case separates a teaching simulation with known probabilities from a study that estimates the probabilities.

- **Teaching simulation.** `generate_demo.py` builds `demo-data.js`, `uniform.svg` and `block.svg`. The 40 × 40 rank-two signal is synthetic. Each of 20 paired repetitions reuses its random ordering and noise across 12 combinations of sampling pattern, missing fraction and noise level. Seed 20261212. The two estimators share the same observations. Normalized known inverse weights and a fixed nuclear norm penalty of 0.5 make the uniform fits identical. The maps show the first run, rounded to five decimals. Errors on missing entries and the two off-diagonal blocks use all runs at full precision. The reported Monte Carlo standard error of a paired difference uses the differences within runs.
- **Square-matrix study.** `study.csv` contains the mean missing-entry RMSE and its Monte Carlo standard error for two of the four research estimators, Unweighted_ADMM and IPW_ADMM with estimated labels. Both use the same mask and noise within each test run. Each of 18 settings has 50 runs, with seeds 20001–20050, following separate tuning on seeds 10001–10010. Reduction equals 100 × (1 − mean IPW RMSE / mean unweighted RMSE). The two November 12 analyses are `simulation/n_size_comparison_20261112/analysis/combined_summary.csv` (SHA-256 prefix `fac655eb5142`) and `simulation/fixed_missing_n_comparison_20261112/analysis/combined_summary.csv` (`9266ed3e2512`). Shared settings are checked and counted once. Values across matrix sizes describe separate experiments.

To check the teaching assets, run the following from the website root. The reference environment uses Python 3.12 and NumPy 1.26.4. Different numerical libraries can affect the final digits. The second check requires the original research summaries and only reads them.

```sh
python3 lab/matrix-completion/generate_demo.py --check
python3 lab/matrix-completion/export_results.py "/path/to/research-checkout" --check
```

Omit `--check` to regenerate the corresponding assets. The export updates the CSV and the body of the study table in HTML. If the experiments change, review the written examples, the static fallback and the plot scales as well. Do not copy raw data, fitted models, research drafts or personal paths to the site.

## Bayesian digital twins

The case uses the November 2, 2026 re-export of the 30-round rectangular-target simulation. Its fixed basis has 52 modes for a state with 492,480 coordinates. The recorded version reconstructed six planning members after each update. It used six possible die orientations, a four-hit planning horizon and one simulated hit per round. The initial ensemble, simulated truth and observation seeds were 2026, 2027 and 2028. The nominal observation noise SD was 1 mm. The record does not evaluate the later persistent-member implementation or performance on a physical press.

- **Recorded trajectory.** `rounds.csv` and `rounds.js` contain the same aggregate data. The surface error is the square root of the mean squared Euclidean distance to 1,024 corresponding simulated true points in mm. The target error is the six-member average coordinate MSE after matching the predicted surface to the target in mm². The full and projected innovation statistics use 492,480 and 52 dimensions respectively. The charts show individual rounds of a single trajectory.
- **Uncertainty diagnostics.** Before each update, normalized innovation squared (NIS) measures the gap between the simulated observation and the forecast relative to the predicted observation covariance. The two panels read `projected_nis_per_mode` and `full_nis_per_dof` from the same 30 rounds. Their arithmetic means round to 2.338 and 1.003. The projected statistic peaks in round 6 at 7.334, when the full statistic is 1.00197. Both panels start on one scale. Zoom changes only the vertical scale of the full series. Each reference line marks the expected value of 1 given the correct predictive mean and covariance. The 52 modes are directions in the full space, so their weight in the full average is 52/492,480. The rounds are successive observations in one run. Independent runs would be needed to assess how reliably this pattern recurs.
- **Plan comparison.** The four shortlisted plans in each round are numbered by fourth-hit MSE. The original policy scores them with 30% first-hit MSE and 70% fourth-hit MSE. Changing the weight compares these same plans at full numerical precision. The recorded shapes and subsequent decisions stay fixed.
- **Surface plots.** `plot_surfaces.py` reads the numeric traces from verified HTML exports without executing their scripts. It recomputes all 60 surface errors, validates the meshes and draws the updated surfaces with one fixed orthographic camera. `target.svg` is the bounding box of the rectangular target point set. WebP frames contain no raw 3D arrays. Only recorded rounds are shown.
- **Teaching example.** `update.js` uses a scalar Gaussian model with an illustrative initial radius of 20 mm and variance of 0.09 mm². Each step adds 0.04 mm². The measurement and model errors are independent. This example is separate from the simulator and does not alter the results.

The offline checks below take the archived result directory containing `export_checksums.json`, `summary.json`, `top4_reranking.json`, the configuration, diagnostic summaries and the 30 uncertainty figures. The exporter verifies the SHA-256 of the archive index and its input files. The plotter uses NumPy 1.26.4, Numba 0.68.0 and Pillow 10.2.0 in the reference environment. Encoder differences can affect exact image bytes.

```sh
python3 -B lab/digital-twin/export_study.py "/path/to/recovered-run" --check
python3 -B lab/digital-twin/plot_surfaces.py "/path/to/recovered-run" --check
```

Omit `--check` to rebuild the files from this archive. Recheck the static example and captions before changing the source run. Keep research inputs, models, action vectors, raw coordinates and internal paths outside the website.

## ForgeNet evaluation design

The case uses the [recorded split](https://github.com/tomy-ksfan/Toy-Agility-Forge-DT/blob/16b8da4249675e7e3cb808729018c6a0b67d26ff/README.md#trajectory-safe-split) for 1,847 JAX-FEM trajectories and 132,300 transitions. The training pipeline uses split seed 7 and reserves a test slot for the longest trajectory. The counts describe data partitions. They do not measure prediction accuracy. The 30-hit digital twin study uses a separate slab model.

The homepage previews (`by-step.svg`, `by-run.svg`) mirror the two illustrative HTML tables. Both use 20 training steps and five test steps. For the first table, hold out A2, B4, C1, D5 and E3. For the second, hold out row E. Check that five and zero runs respectively span both sets. The illustration omits validation. Keep all four evidence links pinned to the same research revision when updating the counts. The page runs without JavaScript.

## Adding a research case

Use the matrix completion article as a starting point. Preserve the existing heading hierarchy, keyboard navigation and relative links. Add a homepage link and a canonical URL in `sitemap.xml`. Include a static explanation and a readable alternative to any interactive result.

Use these questions to plan the case. Combine related answers into short paragraphs.

- **Decision.** What will someone choose, and what would a mistake cost?
- **Baseline.** What is the simplest alternative and what does it assume?
- **Contribution.** Which parts are yours, and which belong to collaborators or tools?
- **Check.** What data, comparison or counterexample tests the assumption?
- **Trade-off.** Where could the approach do worse?
- **Result.** What changed, by how much, on which observations and with what uncertainty?
- **Limits.** What new evidence would change the recommendation?
- **Evidence.** Where can a reader verify the definitions, data version, comparisons and results?

## Adding a note

Use `notes/linear-regression/index.html` as a starting point. Each note has a stable directory URL, its own title and description, and shares `styles.css`. Add a short entry to the homepage Notes section and the article URL to `sitemap.xml`.

Equations use native MathML with the original LaTeX expressions kept in `annotation` elements. This keeps formulas selectable and avoids a client-side rendering dependency. LaTeX notes can serve as source material. Edit them into a short introduction and worked example before publishing. The linear regression article adapts the basic-model and least-squares sections of STAT 7410 notes. The full course notes are not part of this repository.

The regression figure uses the five illustrative observations in the article. Its fitted line is `score = 45.1 + 6.3 * hours`, with residual sum of squares `9.1`. Three SVG sizes keep axis labels readable across desktop, tablet, and mobile widths.

## Design notes

The layout uses the original white, charcoal, and teal palette. The desktop frame is capped at 1120px, homepage text at 670px, and note articles at 760px to reduce side whitespace. Body text is 16px on the homepage and 17px in notes, with 1.8 line spacing for paragraphs. Smaller screens use responsive gutters and retain the larger body text. Copy and spacing refinements were guided by [unslop](https://github.com/heydamir/unslop), created by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
