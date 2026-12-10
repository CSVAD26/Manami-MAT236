import {
  createCompositionReveal, drawComposition, REVEAL_MS, SEED_SAMPLES, STUDY_SEED
} from "./artwork.js";

const canvas = document.querySelector("canvas");
const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
const locationParams = new URLSearchParams(location.search);
const composition = document.querySelector("#composition");
composition.value = locationParams.get("scene") === "garden" ? "garden" : "study";
const isGarden = () => composition.value === "garden";
const layoutProof = locationParams.get("view") === "layout";
const requestedSeed = Number(locationParams.get("seed") ?? STUDY_SEED);
let seed = Number.isSafeInteger(requestedSeed) && requestedSeed >= 0 && requestedSeed <= 0xffffffff ? requestedSeed : STUDY_SEED;
const selector = document.querySelector("#seed");
for (const sample of new Set([...SEED_SAMPLES, seed])) selector.add(new Option(String(sample), sample));
selector.value = seed;
const caption = document.querySelector("#caption-seed");
const playback = document.querySelector("#playback");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
playback.hidden = layoutProof || reducedMotion.matches;
let reveal;
let frame = 0;

function showStill() {
  cancelAnimationFrame(frame);
  frame = 0;
  playback.textContent = "Play growth";
  if (reveal) reveal(1);
  else drawComposition(context, { seed, layoutProof, garden: isGarden() });
  caption.textContent = seed;
  canvas.setAttribute("aria-label", isGarden()
    ? "A dark forest garden with a dominant blue and coral bloom, ivory and peach buds, and five connected growth paths."
    : "An asymmetrical botanical composition with one sculptural bloom and two smaller forms on a dark forest ground.");
}

selector.addEventListener("change", () => {
  seed = Number(selector.value);
  reveal = undefined;
  showStill();
  locationParams.set("seed", seed);
  history.replaceState(null, "", `?${locationParams}`);
});

composition.addEventListener("change", () => {
  reveal = undefined;
  showStill();
  if (isGarden()) locationParams.set("scene", "garden");
  else locationParams.delete("scene");
  history.replaceState(null, "", `?${locationParams}`);
});

playback.addEventListener("click", () => {
  if (frame) {
    showStill();
    return;
  }
  reveal ??= createCompositionReveal(context, seed, isGarden());
  reveal(0);
  let start;
  playback.textContent = "Show still";
  function tick(now) {
    start ??= now;
    const progress = Math.min(1, (now - start) / REVEAL_MS);
    reveal(progress);
    if (progress < 1) frame = requestAnimationFrame(tick);
    else {
      frame = 0;
      playback.textContent = "Play growth";
    }
  }
  frame = requestAnimationFrame(tick);
});

reducedMotion.addEventListener("change", () => {
  playback.hidden = layoutProof || reducedMotion.matches;
  if (frame && reducedMotion.matches) showStill();
});

showStill();
