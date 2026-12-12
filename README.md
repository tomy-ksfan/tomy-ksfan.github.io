# Kai-Shiang (Tomy) Fan — Personal Website

Source for [tomy-ksfan.github.io](https://tomy-ksfan.github.io/), a responsive academic portfolio hosted with GitHub Pages.

## Structure

- `index.html` — page content and metadata
- `styles.css` — minimal responsive layout
- `research.css` and `research.js` — shared research navigation, section tracking, and links between the three studies
- `files/` — optimized portrait and social sharing image
- `lab/matrix-completion/` — research case, teaching simulation, aggregate results and their offline generators
- `lab/digital-twin/` — interactive 3D forging simulation, innovation diagnostics, plan comparison and Kalman teaching example
- `lab/toy-car/` — friction and position estimates, uncertainty intervals and controller comparisons for a simulated car
- `notes/linear-regression/` — introductory note and its example figures

## Local preview

Run a static web server from the repository root and open the provided local URL in a browser.

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Open [the homepage](http://127.0.0.1:4173/), [matrix completion](http://127.0.0.1:4173/lab/matrix-completion/), [the interactive example](http://127.0.0.1:4173/lab/matrix-completion/#experiment) or [the study results](http://127.0.0.1:4173/lab/matrix-completion/#results). GitHub Pages serves the repository directly from `main`. No framework, build step or remote service is required. The research cases use local JavaScript for interaction. Without it the methods, worked examples, matrix study table and downloads are still available.

For the [digital twin case](http://127.0.0.1:4173/lab/digital-twin/), jump to [the 3D viewer](http://127.0.0.1:4173/lab/digital-twin/#experiment), [uncertainty diagnostics](http://127.0.0.1:4173/lab/digital-twin/#diagnostics), [the four plans](http://127.0.0.1:4173/lab/digital-twin/#plans) or [the Kalman example](http://127.0.0.1:4173/lab/digital-twin/#update).

The homepage preview and “Explore in 3D” open [round 15](http://127.0.0.1:4173/lab/digital-twin/?round=15#experiment), matching the picture. The case study still starts at round 3. The matrix chart and “View study results” open the four-size study. “Try the teaching demo” opens the separate ratings example.

### Research navigation and sharing

The homepage bars show the relative reduction in mean missing-entry RMSE on a common 0–20% scale, calculated from the four rows in `study.csv` with an 80% target missing rate. Each row uses 50 paired runs. The range 6.53%–17.09% spans four matrix sizes. The 4.5% result belongs to the teaching demo’s less frequently rated genre.

The three cases link directly to related sections of the other two cases. On small screens, “Sections” opens a menu and Escape closes it. Without JavaScript, the section links stay visible in the page. The forging viewer keeps incoming links aligned after its geometry arrives unless the visitor has started navigating. “Projects” retains the original `#work` anchor.

Each case has a 1200 × 630 PNG for Open Graph and Twitter cards. The figures are drawn offline from the public round-15 mesh and round summaries, the four matrix-size comparisons, and steps 55–70 of the rule-controlled Toy Car runs. No social platform scripts run on the site. Run the following from the site root. The PNG check uses NumPy 1.26.4 and Matplotlib 3.8.3 with the Agg backend. Fonts or renderer versions may change the encoded bytes. Omit `--check` to regenerate the three figures, then review the plots and their text alternatives.

```sh
node --experimental-default-type=module --test scripts/*.test.js
python3 -B scripts/share_figures.py --check
```

### Comparing sensor updates

Choose round 1, 3 or 15 to compare the error maps from the same camera position. The examples reset the camera and divider. For any of the 30 hits, select Estimate or Error map and choose Compare. Drag either surface to turn both. At 665 CSS pixels or less, drag the divider to reveal the two surfaces. With the divider focused, use the arrow keys, Page Up, Page Down, Home or End. Both maps use the same fixed color scale. The displayed change in RMSE uses the unrounded round summaries.

“Copy view link” pauses playback and saves the round, layer, applicable update stage, outline, comparison split and camera in the URL. If clipboard access is unavailable, the viewer selects the link for manual copying. The link opens on the host where it was created. Use a public page when sharing outside the local preview. Try [round 3 before and after](http://127.0.0.1:4173/lab/digital-twin/?round=3&layer=error&stage=compare#experiment). The three charts share the selected round. Plan weights and the teaching example remain independent of the view link.

Run the display and URL checks from the site root with Node.js 21.7 or later. These checks cover the view parameters and round selection. Verify rotation, clipping, clipboard behavior and keyboard controls in the browser as well.

```sh
node --experimental-default-type=module --test scripts/portfolio-view-state.test.js
python3 -B lab/digital-twin/check_rounds.py
```

## Matrix completion

The case separates a teaching simulation with known probabilities from a study that estimates the probabilities. In [the scoring comparison](http://127.0.0.1:4173/lab/matrix-completion/#priority), changing the goal keeps the data, the fitted values and the selected cell fixed. It switches between all missing ratings and the two off-diagonal blocks. For this example the simpler fit is preferred when the absolute gap is smaller than one paired Monte Carlo standard error. Otherwise the example favors lower mean RMSE. Under uniform sampling the predictions coincide.

- **Teaching simulation.** `generate_demo.py` builds `demo-data.js`, `uniform.svg` and `block.svg`. The 40 × 40 rank-two signal is synthetic. Each of 20 paired repetitions reuses its random ordering and noise across 12 combinations of sampling pattern, missing fraction and noise level. Seed 20261212. The two estimators share the same observations. Normalized known inverse weights and a fixed nuclear norm penalty of 0.5 make the uniform fits identical. The maps show the first run, rounded to five decimals. Errors on missing entries and the two off-diagonal blocks use all runs at full precision. The reported Monte Carlo standard error of a paired difference uses the differences within runs.
- **Square-matrix study.** `study.csv` contains the mean missing-entry RMSE and its Monte Carlo standard error for two of the four research estimators, Unweighted_ADMM and IPW_ADMM with estimated labels. Both use the same mask and noise within each test run. Each of 18 settings has 50 runs, with seeds 20001–20050, following separate tuning on seeds 10001–10010. Reduction equals 100 × (1 − mean IPW RMSE / mean unweighted RMSE). The two November 12 analyses are `simulation/n_size_comparison_20261112/analysis/combined_summary.csv` (SHA-256 prefix `fac655eb5142`) and `simulation/fixed_missing_n_comparison_20261112/analysis/combined_summary.csv` (`9266ed3e2512`). Shared settings are checked and counted once. Values across matrix sizes describe separate experiments.

The last two columns in `study.csv` report the mean of 50 within-run differences (IPW RMSE minus unweighted RMSE) and their sample standard deviation divided by √50. The exporter checks matched test seeds, observation diagnostics, convergence and agreement with the separate summaries. The four per-run sources are listed in `TEST_FILES` in [export_results.py](lab/matrix-completion/export_results.py). Their SHA-256 prefixes for sizes 80, 100, 200 and 400 are `12c19d346470`, `b7df0e87857e`, `c086d7731337` and `a43539ec1af0`. The CSV contains aggregates only.

To check the teaching assets, run the following from the website root. The reference environment uses Python 3.12 and NumPy 1.26.4. Different numerical libraries can affect the final digits. The second check reads the original research summaries and matched test results from the research checkout.

```sh
python3 lab/matrix-completion/generate_demo.py --check
python3 lab/matrix-completion/export_results.py "/path/to/research-checkout" --check
```

Omit `--check` to regenerate the corresponding assets. The export updates the CSV and the body of the study table in HTML. If the experiments change, review the written examples, the static fallback and the plot scales as well. Do not copy raw data, fitted models, research drafts or personal paths to the site.

## Bayesian digital twins

The case uses the November 2, 2026 re-export of the 30-round rectangular-target simulation. Its fixed basis has 52 modes for a state with 492,480 coordinates. The recorded version reconstructed six planning members after each update. It used six possible die orientations, a four-hit planning horizon and one simulated hit per round. The initial ensemble, simulated truth and observation seeds were 2026, 2027 and 2028. The nominal observation noise SD was 1 mm. The record does not evaluate the later persistent-member implementation or performance on a physical press.

- **Recorded trajectory.** `rounds.csv` and `rounds.js` contain the same aggregate data. Surface estimation RMSE is the square root of the mean squared Euclidean distance to 1,024 corresponding simulated true points in mm. Target MSE is the six-member average coordinate MSE after matching the predicted surface to the target in mm². The full and projected innovation statistics use 492,480 and 52 dimensions respectively. The charts show individual rounds of a single trajectory.
- **Uncertainty diagnostics.** Before each update, normalized innovation squared (NIS) measures the gap between the simulated observation and the forecast relative to the predicted observation covariance. The two panels read `projected_nis_per_mode` and `full_nis_per_dof` from the same 30 rounds. Their arithmetic means round to 2.338 and 1.003. The projected statistic peaks in round 6 at 7.334, when the full statistic is 1.00197. Both panels start on one scale. Zoom changes only the vertical scale of the full series. Each reference line marks the expected value of 1 given the correct predictive mean and covariance. The 52 modes are directions in the full space, so their weight in the full average is 52/492,480. The rounds are successive observations in one run. Independent runs would be needed to assess how reliably this pattern recurs.
- **Plan comparison.** The four shortlisted plans in each round are numbered by fourth-hit MSE. The original policy scores them with 30% first-hit MSE and 70% fourth-hit MSE. Changing the weight compares these same plans at full numerical precision. The recorded shapes and subsequent decisions stay fixed.
- **Interactive surfaces.** Drag to rotate, pinch or use the zoom buttons, and choose Reset view to restore the camera. With keyboard focus on the canvas, use the arrow keys, +, − and Home. The view follows the selected round across the error chart, diagnostics and plan comparison. The target is the rectangular envelope of the fixed goal. True shape shows the simulated surface. Estimate and Error map let readers switch between the forecast and the update at the same hit.
- **Pointwise errors.** For each of 1,024 corresponding points, the color encodes the 3D Euclidean distance between the estimate and the simulated truth. The viewer interpolates distances across triangles and uses one fixed color scale. The final color covers distances of 0.20 mm or more. The viewer reports the maximum and count in that range, including points hidden from the current view. The reported RMSE uses the original distances.
- **Display data.** `export_viewer.py` verifies the original plot checksums, triangle connectivity, truth and target correspondence, and all 60 RMSE values. It creates `surfaces/viewer.bin` (TFV1, 1,411,704 bytes). The browser receives reconstructable 3D geometry rounded to 0.01 mm and distances calculated before coordinate rounding, stored to 0.0001 mm. `mesh.js` uses orthographic projection and a depth buffer on a local canvas. The viewer requires no external libraries. If the data or canvas cannot load, the interactive round selector still works with the fixed views.
- **Surface plots.** `plot_surfaces.py` reads the numeric traces from verified HTML exports without executing their scripts. It recomputes all 60 surface errors, validates the meshes and draws the updated surfaces with one fixed orthographic camera. `target.svg` is the bounding box of the rectangular target point set. WebP frames contain no raw 3D arrays. Only recorded rounds are shown.
- **Teaching example.** `update.js` uses a scalar Gaussian model with an illustrative initial radius of 20 mm and variance of 0.09 mm². Each step adds 0.04 mm². The measurement and model errors are independent. This example is separate from the simulator and does not alter the results.

To check the reported means, counts, peak and plan rankings with Python 3.8 or later, download [check_rounds.py](lab/digital-twin/check_rounds.py) and [rounds.csv](lab/digital-twin/rounds.csv) into the same directory and run `python3 check_rounds.py` there. This uses only the standard library and the published round summaries.

The offline checks below take the archived result directory containing `export_checksums.json`, `summary.json`, `top4_reranking.json`, the configuration, diagnostic summaries and the 30 uncertainty figures. The exporter verifies the SHA-256 of the archive index and its input files. The plotter uses NumPy 1.26.4, Numba 0.68.0 and Pillow 10.2.0 in the reference environment. Encoder differences can affect exact image bytes.

```sh
python3 -B lab/digital-twin/export_study.py "/path/to/recovered-run" --check
python3 -B lab/digital-twin/plot_surfaces.py "/path/to/recovered-run" --check
python3 -B lab/digital-twin/export_viewer.py "/path/to/recovered-run" --check
```

Omit `--check` to rebuild the files from this archive. Recheck the static example and captions before changing the source run. Keep research inputs, models, action vectors, full-precision coordinates and internal paths outside the website.

## Toy Car Digital Twin

The [interactive chart](http://127.0.0.1:4173/lab/toy-car/#experiment) replays three rule-controlled runs from the modular Toy Car Digital Twin simulation. Each has 120 updates, 0.05 seconds apart. The simulator switches the friction coefficient from 0.85 to 0.30 at step 60. The slip observation at that step reflects the new friction. The car motion up to that step used the previous friction.

- Select EKF + grid, EnKF or Direct + grid and choose road friction or lateral position. The slider, arrow keys, step buttons and plot select a step. The initial window shows steps 55–70. Expand the plot to see all 120 steps. The table follows the displayed range. “Copy view link” saves the method, signal, step and range. Try [the EnKF at step 62](http://127.0.0.1:4173/lab/toy-car/?method=enkf&signal=mu&step=62&range=drop#experiment).
- The extended Kalman filter estimates position, heading error and speed. A separate Bayesian grid estimates friction in both the EKF and direct-measurement runs. The ensemble Kalman filter estimates all four quantities jointly with 100 members. The same rule can produce different actions as estimates change. The chart replays recorded runs with matching random seeds, each with its own simulated path.
- The source is the main friction-drop comparison in `01_toy_car_digital_twin.ipynb` (simulation seed 123, estimator seed 321). Each array in `runs.js` contains the simulated value, updated estimate and two nominal 95% interval endpoints. Each entry is rounded to five decimals. The two signals are lateral position in meters and the dimensionless friction coefficient. No initialization, raw sensor streams, control inputs, filter histories or ensemble members are included.
- `comparison.csv` has six rows. The keys `direct`, `ekf` and `enkf` refer to the rule controller. The key `grid` is EKF with grid MPC. The keys `mpc0` and `mpc1` use EnKF with ensemble MPC and cost spread penalties of 0 and 1. RMSE and inclusive interval counts use steps 1–120 at original precision. Mean cost is the average realized cost per step. The final column counts steps more than one meter from the lane center. One simulation per pairing cannot establish a general ranking.

The Node checks run on the public files. The Python exporter requires the original results directory and the standard library. It verifies input hashes and the six summaries, recomputes the three rule-controlled trajectories’ metrics, checks interval membership after rounding and compares both outputs byte for byte. Omit `--check` to regenerate them. Recheck the static tables and the 16 points in `drop.svg` if the simulation changes.

```sh
node --experimental-default-type=module --test scripts/toy-car.test.js
python3 -B lab/toy-car/export_runs.py "/path/to/toy_car_digital_twin/results" --check
```

## Adding a research case

Use the matrix completion article as a starting point. Specify which results readers can check with public inputs. Link to a related case at the end. Preserve the existing heading hierarchy, keyboard navigation and relative links. Add a homepage link and a canonical URL in `sitemap.xml`. Include a static explanation and a readable alternative to any interactive result.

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

The research figures and link previews were reviewed using the scientific visualization guidance and palette checks from Kassis, T., Agarwal, V., He, Y., Patel, D., & Brueckner, A. M. (2026). [Scientific Agent Skills: A Library of Procedural Knowledge for Research Agents](https://doi.org/10.48550/arXiv.2609.00065).
