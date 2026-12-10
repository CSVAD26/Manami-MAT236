import { drawPetalStudy, drawFlowStudy, drawParticleStudy, drawHybridStudy, palette } from "./blooms.js";

const studies = [
  {
    id: "petals",
    title: "A. Parametric petals",
    resolution: 1080,
    description: "Thin curled petals overlap, with fine fibers following the folds.",
    render: drawPetalStudy,
    parameters: [
      ["layers", "Whorls", 1, 4, 1, 3, "Adds smaller, raised tiers of petals."],
      ["curl", "Tip curl", 0, 1.35, 0.05, 0.80, "Rolls the tip back and lifts it out of the petal plane."],
      ["pleat", "Pleat depth", 0, 1.5, 0.05, 0.85, "Deepens the longitudinal fold across each petal."],
      ["detail", "Fiber detail", 0, 1, 0.05, 0.85, "Adds branching fibers, shallow ridges and fine ripples at the edges."]
    ]
  },
  {
    id: "flow",
    title: "B. Filaments & particles",
    description: "Hairline streamlines follow a field of shifting currents.",
    render: drawFlowStudy,
    parameters: [
      ["filaments", "Filaments", 200, 1800, 50, 1050, "Changes how densely the field is sampled."],
      ["twist", "Swirl", -1.25, 1.25, 0.05, 0.60, "Sets the direction and strength of the overall turn."],
      ["current", "Local currents", 0, 1.65, 0.05, 1.10, "Gathers adjacent paths into fans and opens gaps between them."]
    ],
    modes: {
      base: "Flow-field filaments",
      alternate: "Particle stippling"
    },
    alternate: {
      description: "Invisible parent paths guide particles that build each petal from dots.",
      render: drawParticleStudy,
      parameters: [
        ["spread", "Petal spread", 0.35, 1.5, 0.05, 0.95, "Sets how far the child particles fan out from each parent."],
        ["drift", "Drift", 0, 1.5, 0.05, 0.65, "Sets how strongly small currents deflect the children."],
        ["offspring", "Particles per petal", 30, 200, 10, 140, "Controls the density of the stippling."]
      ]
    }
  },
  {
    id: "hybrid",
    title: "C. Petals & filaments",
    description: "Veins follow the petal folds, and pollen-tipped threads arc from the center.",
    render: drawHybridStudy,
    parameters: [
      ["curl", "Tip curl", 0, 1.35, 0.05, 0.60, "Changes the fold silhouette and the paths of its veins."],
      ["veins", "Veins per petal", 0, 48, 2, 24, "Adds fine threads that follow each surface."],
      ["pollen", "Pollen tips", 0, 300, 10, 170, "Sets the number of particle-tipped stamens."]
    ]
  }
];

const host = document.querySelector("#studies");
const template = document.querySelector("#study-template");
const seedInput = document.querySelector("#seed");
const defaultSeed = Number(seedInput.defaultValue);
let seed = defaultSeed;
let frame = 0;
const pending = new Set();

const paletteSwatches = document.querySelector(".palette");
for (const [name, hex] of Object.entries(palette)) {
  const swatch = document.createElement("span");
  swatch.style.backgroundColor = hex;
  swatch.title = `${name} (${hex})`;
  swatch.setAttribute("role", "img");
  swatch.setAttribute("aria-label", swatch.title);
  paletteSwatches.append(swatch);
}

function schedule(study) {
  pending.add(study);
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    for (const { render, context, settings } of pending) render(context, seed, settings);
    pending.clear();
  });
}

function createParameters(container, study, id, parameters, settings) {
  for (const [key, name, min, max, step, value, help] of parameters) {
    const controlId = `${id}-${key}`;
    const group = document.createElement("div");
    group.className = "parameter";
    const label = document.createElement("label");
    label.htmlFor = controlId;
    label.textContent = name;
    const output = document.createElement("output");
    output.setAttribute("for", controlId);
    output.setAttribute("aria-live", "off");
    const input = document.createElement("input");
    Object.assign(input, { id: controlId, type: "range", min, max, step, defaultValue: value });
    const hint = document.createElement("small");
    hint.id = `${controlId}-help`;
    hint.textContent = help;
    input.setAttribute("aria-describedby", hint.id);
    const update = () => {
      settings[key] = input.valueAsNumber;
      output.value = settings[key].toFixed(step < 1 ? 2 : 0);
      schedule(study);
    };
    input.addEventListener("input", update);
    study.controls.push({ input, update });
    group.append(label, output, input, hint);
    container.append(group);
    update();
  }
}

const previews = studies.map(({ id, title, description, render, parameters, modes, alternate, resolution }) => {
  const card = template.content.firstElementChild.cloneNode(true);
  const canvas = card.querySelector("canvas");
  if (resolution) canvas.width = canvas.height = resolution;
  card.querySelector("h2").textContent = title;
  const study = { context: canvas.getContext("2d", { alpha: false }), controls: [] };
  const container = card.querySelector(".parameters");
  const options = [{ description, render, parameters }];
  if (alternate) options.push(alternate);
  for (const [index, option] of options.entries()) {
    option.settings = {};
    option.panel = document.createElement("div");
    container.append(option.panel);
    createParameters(option.panel, study, `${id}-${index}`, option.parameters, option.settings);
  }

  const activate = (index) => {
    const selected = options[index];
    study.render = selected.render;
    study.settings = selected.settings;
    for (const option of options) option.panel.hidden = option !== selected;
    card.querySelector(".description").textContent = selected.description;
    canvas.setAttribute("aria-label", `${title}. ${selected.description}`);
    schedule(study);
  };
  if (modes) {
    const label = document.createElement("label");
    label.className = "render-mode";
    label.textContent = "Rendering";
    const select = document.createElement("select");
    for (const name of [modes.base, modes.alternate]) {
      const option = document.createElement("option");
      option.textContent = name;
      select.append(option);
    }
    label.append(select);
    container.before(label);
    select.addEventListener("change", () => activate(select.selectedIndex));
    study.resetMode = () => {
      select.selectedIndex = 0;
      activate(0);
    };
  }
  activate(0);
  host.append(card);
  return study;
});

function updateSeed() {
  if (!seedInput.validity.valid) return;
  seed = seedInput.valueAsNumber;
  for (const preview of previews) schedule(preview);
}

seedInput.addEventListener("input", updateSeed);
seedInput.addEventListener("change", () => {
  if (!seedInput.validity.valid) seedInput.value = seed;
});
document.querySelector("#shared-controls").addEventListener("submit", (event) => {
  event.preventDefault();
  updateSeed();
});
document.querySelector("#reset").addEventListener("click", () => {
  seedInput.value = defaultSeed;
  updateSeed();
  for (const { controls, resetMode } of previews) {
    resetMode?.();
    for (const { input, update } of controls) {
      input.value = input.defaultValue;
      update();
    }
  }
});
