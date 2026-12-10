export const PAUSE_MS = 5000;
export const KEYS_TO_BLOOM = 2;
export const BLOOMS_PER_SHOOT = 3;
export const STEM_PORTION = 0.24;

const TYPING_GROWTH = [0.45, 0.61, 1];
const FOLDER_GROWTH = { bud: 10, stem: 7, branch: 13, bloom: 18, alternative: 9 };
const GROWTH_PER_BLOOM = 26;

export function isWorkSignal(value) {
  if (!Number.isSafeInteger(value?.at) || value.at < 0) return false;
  if (value.kind === "folder") return Object.hasOwn(FOLDER_GROWTH, value.growth);
  return value.kind === "typing" || value.kind === "activity";
}

export function rhythmAt(signals, now, legacyTyping = 0) {
  const shoots = [];
  const spirals = new Map();
  let lastSignal, lastActiveShoot;

  function addBud() {
    let shoot = shoots.at(-1);
    if (!shoot || shoot.buds.length === BLOOMS_PER_SHOOT) {
      shoot = { id: shoots.length, buds: [] };
      shoots.push(shoot);
    }
    const bud = { keys: 0, growth: 0 };
    shoot.buds.push(bud);
    return { bud, id: shoot.id };
  }

  function activeBud() {
    const shoot = shoots.at(-1);
    return shoot && { bud: shoot.buds.at(-1), id: shoot.id };
  }

  function growFolder(points) {
    while (points > 0) {
      const current = activeBud();
      const target = current?.bud.growth < 1 ? current : addBud();
      const room = (1 - target.bud.growth) * GROWTH_PER_BLOOM;
      const applied = Math.min(points, room);
      target.bud.growth = applied === room ? 1 : target.bud.growth + applied / GROWTH_PER_BLOOM;
      points -= applied;
    }
  }

  growFolder(legacyTyping * FOLDER_GROWTH.bud);
  for (const signal of signals) {
    if (!isWorkSignal(signal)) {
      const points = typeof signal === "string" && Object.hasOwn(FOLDER_GROWTH, signal) ? FOLDER_GROWTH[signal] : 0;
      growFolder(points);
      continue;
    }
    const at = Math.max(signal.at, lastSignal ?? signal.at);
    const pauseAt = lastSignal === undefined ? undefined : lastSignal + PAUSE_MS;
    const resumed = pauseAt !== undefined && at >= pauseAt;
    if (resumed && at > pauseAt) {
      const elapsed = (spirals.get(lastActiveShoot)?.elapsed ?? 0) + at - pauseAt;
      spirals.set(lastActiveShoot, { id: lastActiveShoot, elapsed });
    }

    if (signal.kind === "folder") {
      growFolder(FOLDER_GROWTH[signal.growth]);
      const current = shoots.at(-1);
      // A change can start a new stem with too little growth to reach the curl.
      lastActiveShoot = current.buds[0].growth >= STEM_PORTION ? current.id : Math.max(0, current.id - 1);
    } else {
      const current = activeBud();
      const typing = signal.kind === "typing";
      const newBud = !current || (typing ? current.bud.growth === 1 : resumed);
      const target = newBud ? addBud() : current;
      if (typing) target.bud.keys = Math.min(KEYS_TO_BLOOM, target.bud.keys + 1);
      target.bud.growth = Math.max(target.bud.growth, TYPING_GROWTH[target.bud.keys]);
      lastActiveShoot = target.id;
    }
    lastSignal = at;
  }

  const pauseAt = lastSignal === undefined ? undefined : lastSignal + PAUSE_MS;
  if (pauseAt !== undefined && now >= pauseAt) {
    const elapsed = spirals.get(lastActiveShoot)?.elapsed ?? 0;
    spirals.set(lastActiveShoot, { id: lastActiveShoot, elapsed, start: pauseAt });
  }
  return { shoots, spirals: [...spirals.values()], pauseAt: pauseAt > now ? pauseAt : undefined };
}
