import {
  createGardenGround, createRhythmComposition
} from "./gardenComposition.js";
import { STEM_PORTION } from "../shared/workRhythm.js";

const FRAME_INTERVAL = 1000 / 30;
const STEM_DURATION = [1450, 1270, 1080];
const PETAL_DURATION = 720;
const SPIRAL_DURATION = 44000;
const SPIRAL_START_DURATION = 750;
const SPIRAL_START_PROGRESS = 0.115;

function sample(tween, now, softStart = 1) {
  const progress = Math.max(0, Math.min(1, (now - tween.start) / tween.duration));
  const eased = progress + softStart * (progress ** 2 * (3 - 2 * progress) - progress);
  return progress === 1 ? tween.to : tween.from + (tween.to - tween.from) * eased;
}

function retarget(previous, to, now, start, duration, softStart = 1) {
  if (previous?.to === to) return previous;
  if (to === 0) return stillTween(0, now);
  return { from: previous ? sample(previous, now, softStart) : 0, to, start, duration };
}

function stillTween(to, now) {
  return { from: to, to, start: now - 1, duration: 1 };
}

function growthTargets(growth) {
  return {
    stem: Math.min(1, growth / STEM_PORTION),
    open: Math.max(0, (growth - STEM_PORTION) / (1 - STEM_PORTION))
  };
}

function spiralElapsed(spiral, now) {
  return spiral.elapsed + (spiral.start === undefined ? 0 : Math.max(0, now - spiral.start));
}

function spiralProgress(elapsed) {
  if (elapsed <= SPIRAL_START_DURATION) {
    return SPIRAL_START_PROGRESS * elapsed / SPIRAL_START_DURATION;
  }
  const curlTime = SPIRAL_DURATION - SPIRAL_START_DURATION;
  const curlProgress = (elapsed - SPIRAL_START_DURATION) / curlTime;
  return Math.min(1, SPIRAL_START_PROGRESS + (1 - SPIRAL_START_PROGRESS) * curlProgress);
}

function captureImage(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((image) => {
      if (image) resolve(image);
      else reject(new Error("Could not capture the garden."));
    });
  });
}

function drawGarden(context, ground, composition, plant, spiralStages, mirror, reducedMotion, now) {
  const { width, height } = context.canvas;
  context.fillStyle = ground;
  context.fillRect(0, 0, width, height);
  if (!plant) return;

  const scale = Math.min(width / plant.width, height / plant.height);
  context.save();
  if (mirror) {
    context.translate(width, 0);
    context.scale(-1, 1);
  }
  context.translate((width - plant.width * scale) / 2, (height - plant.height * scale) / 2);
  context.scale(scale, scale);
  for (const { spiral, stage } of spiralStages) {
    const progress = reducedMotion ? 1 : spiralProgress(spiralElapsed(spiral, now));
    if (progress > 0) composition.drawSpiral(context, stage, progress);
  }
  context.drawImage(plant, 0, 0);
  context.restore();
}

function matchSpirals(spirals, stages) {
  return spirals.flatMap((spiral) => {
    const stage = stages[spiral.id];
    return stage ? [{ spiral, stage }] : [];
  });
}

export function createAmbientView(host) {
  const canvas = document.createElement("canvas");
  canvas.tabIndex = -1;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "A colorful garden that opens new flowers and extends branches in response to activity.");
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("Canvas 2D is unavailable");
  host.append(canvas);

  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let seed, artSeed, background;
  let composition, plant;
  let rhythm = [], rhythmEnd = 0;
  let spirals = [], spiralStages = [];
  let layoutWidth, layoutHeight, resizeTimer;
  let frame = 0, lastPaint = 0;

  function draw() {
    drawGarden(context, background, composition, plant, spiralStages, artSeed & 4, motion.matches, Date.now());
  }

  function paintGrowth(now = performance.now()) {
    const stages = rhythm.map(({ id, blooms }) => ({
      id,
      blooms: blooms.map(({ stem, petals }) => ({
        stem: sample(stem, now, 0.45),
        open: sample(petals, now),
        still: now >= petals.start + petals.duration
      }))
    }));
    plant = undefined;
    spiralStages = matchSpirals(spirals, stages);
    if (stages.length) {
      composition ??= createRhythmComposition(artSeed ?? seed, layoutWidth, layoutHeight);
      plant = composition.render(stages);
    }
    draw();
  }

  function tick(now) {
    frame = 0;
    const finishing = now >= rhythmEnd && !winding();
    if (now - lastPaint >= FRAME_INTERVAL || finishing) {
      lastPaint = now;
      paintGrowth(now);
    }
    schedule();
  }

  function winding() {
    const now = Date.now();
    return spiralStages.some(({ spiral }) => spiral.start !== undefined && spiralElapsed(spiral, now) < SPIRAL_DURATION);
  }

  function schedule() {
    if (!frame && (lastPaint < rhythmEnd || winding()) && !motion.matches && !document.hidden) {
      frame = requestAnimationFrame(tick);
    }
  }

  function settle() {
    cancelAnimationFrame(frame);
    frame = 0;
    const now = performance.now();
    for (const { blooms } of rhythm) {
      for (const { stem, petals } of blooms) {
        stem.start = now - stem.duration;
        petals.start = now - petals.duration;
      }
    }
    rhythmEnd = 0;
    lastPaint = now;
    paintGrowth(now);
  }

  function resize() {
    const { width, height } = host.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    if (background && pixelWidth === canvas.width && pixelHeight === canvas.height) return;
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
    const resolution = Math.min(1, 1320 / Math.max(pixelWidth, pixelHeight));
    const nextWidth = Math.max(1, Math.round(pixelWidth * resolution));
    const nextHeight = Math.max(1, Math.round(pixelHeight * resolution));
    if (nextWidth !== layoutWidth || nextHeight !== layoutHeight) {
      layoutWidth = nextWidth;
      layoutHeight = nextHeight;
      clearTimeout(resizeTimer);
      if (composition) resizeTimer = setTimeout(() => {
        composition = undefined;
        paintGrowth();
      }, 140);
    }
    background = createGardenGround(context, pixelWidth, pixelHeight);
    draw();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(host);
  window.addEventListener("resize", resize);
  motion.addEventListener("change", settle);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else {
      lastPaint = 0;
      if (motion.matches) settle();
      else schedule();
    }
  });
  resize();

  function updateRhythm(shoots, animate) {
    const now = performance.now();
    const previous = new Map(rhythm.map((shoot) => [shoot.id, shoot.blooms]));
    rhythm = [];
    rhythmEnd = 0;
    for (const { id, buds } of shoots) {
      const blooms = [];
      for (const [bloom, { growth }] of buds.entries()) {
        const { stem: extension, open: opening } = growthTargets(growth);
        if (!animate || motion.matches) {
          blooms.push({ stem: stillTween(extension, now), petals: stillTween(opening, now) });
          continue;
        }
        const prior = previous.get(id)?.[bloom];
        const earlierStem = (blooms.at(-1) ?? rhythm.at(-1)?.blooms.at(-1))?.stem;
        const stemStart = !prior && earlierStem ? Math.max(now, earlierStem.start + earlierStem.duration) : now;
        const remaining = extension - (prior ? sample(prior.stem, now, 0.45) : 0);
        const duration = Math.max(230, STEM_DURATION[bloom] * remaining);
        const stem = retarget(prior?.stem, extension, now, stemStart, duration, 0.45);
        const petals = retarget(prior?.petals, opening, now, Math.max(now, stem.start + stem.duration), PETAL_DURATION);
        rhythmEnd = Math.max(rhythmEnd, stem.start + stem.duration, petals.start + petals.duration);
        blooms.push({ stem, petals });
      }
      rhythm.push({ id, blooms });
    }
    paintGrowth(now);
    schedule();
  }

  return {
    capture() {
      return plant ? captureImage(canvas) : Promise.resolve(null);
    },
    restore(nextSeed, nextArtSeed) {
      clearTimeout(resizeTimer);
      seed = nextSeed;
      artSeed = nextArtSeed;
      composition = undefined;
      rhythm = [];
      spirals = [];
      settle();
    },
    setRhythm(nextShoots, animate, nextSpirals) {
      spirals = nextSpirals;
      updateRhythm(nextShoots, animate);
    }
  };
}
