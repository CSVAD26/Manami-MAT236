# The Covert Garden · Visual Playground

Three single-bloom rendering studies share a seed, palette, projection and deep green backdrop (`#17231F`). The seed sets a common orientation and phase, then each renderer uses a deterministic random series of its own.

## Run locally

From this directory, serve the files over HTTP with Python 3.

```sh
python3 -m http.server 4175 --bind 127.0.0.1
```

Open [Visual Playground](http://127.0.0.1:4175/). A recent browser with Canvas 2D is sufficient. No dependency install or build is required.

## Studies

| Study | How the bloom is generated | Controls |
| --- | --- | --- |
| A. Parametric petals | Curved membranes roll back over themselves. Warm peach and cool blue light model the folds, depth compositing lets one layer show through another, and fine branching fibers trace the surfaces. | Whorls, tip curl, pleat depth, fiber detail |
| B. Flow-field filaments | A midpoint integrator traces individual streamlines through a polar vector field. The field combines outward movement, global swirl and spatially varying currents that gather paths into fans. | Filaments, swirl, local currents |
| B. Particle stippling | Invisible parent paths carry child particles through a moving spread. At each step the children follow with inertia, drift, and deposit dots with size and opacity that change over their lifetimes. The dot trails are layered back to front by carrier depth. | Petal spread, drift, particles per petal |
| C. Petals & filaments | A narrower sculptural petal structure carries surface-following fine veins. Spatial stamens arc out from the center and carry pollen particles at their tips. Both details are checked against the petal depth buffer. | Tip curl, veins per petal, pollen tips |

Start with seed 236 and change one control at a time. Set **Local currents** to zero in B to see the swirl alone. Set **Veins per petal** and **Pollen tips** to zero in C to see the underlying sculpture. **Reset studies** restores the shared seed and all initial settings.

Use the **Rendering** menu in B to compare flow-field filaments with particle stippling. The stippling study draws on the parent and child particle brushes described by Leonardo Solaas in *Delirium Blooms* (2023).

## Composition Study

Use the same local server to open [Composition Study](http://127.0.0.1:4175/composition/). It opens on the finished still for seed **236**. The [layout proof](http://127.0.0.1:4175/composition/?view=layout) shows the original placements and gestures before detailed folds, translucency, and fine fibers.

The six seed options bend the three connected growth paths and vary the openness, tilt, and color balance of the three forms. Seed 236 preserves the individually placed forms. A seed can also be entered in the URL, for example `/composition/?seed=811`.

**Play growth** reveals the same still along the stem curves and outward from each attachment over about six seconds. The reveal accepts normalized progress from 0 to 1, so a future input can drive it from either app. The study runs on its own page and draws independently of Drawing Mode and Folder Activity Mode.

Choose **Garden** in the Composition menu for a five-form variation with a blue-coral focal bloom, an ivory bud, a peach side bloom, and smaller hanging and turned forms. The [Garden view](http://127.0.0.1:4175/composition/?scene=garden) works with the same seeds and growth preview.
