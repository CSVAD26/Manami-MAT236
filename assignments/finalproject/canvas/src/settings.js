// Adjust colors, sizes, and growth speed here.
// Garden distances use world units; drawing distances use CSS pixels; Ms means milliseconds.
const colors = {
  ivory: "#F6DCC7",
  gold: "#F4A33E",
  apricot: "#E88445",
  coral: "#F27BA2",
  rose: "#D94D85",
  turquoise: "#70BCE8",
  periwinkle: "#8B9DDA",
  midnight: "#26364D",
  teal: "#598F91",
  bronze: "#A96943",
  sage: "#769B97"
};
export const SETTINGS = {
  paper: "#FCFBF8",
  colors,
  palette: Object.values(colors),
  greens: [colors.sage, colors.turquoise, "#527d72"],
  // A composition chooses ONE family: two warm blossom colors, an occasional
  // cool flower, and an accent, with consistent supporting stems and tendril accents.
  colorFamilies: [
    {
      flowers: [colors.coral, colors.rose, colors.turquoise],
      accent: colors.apricot,
      stem: colors.teal,
      detail: colors.ivory
    },
    {
      flowers: [colors.rose, colors.coral, colors.turquoise],
      accent: colors.apricot,
      stem: colors.midnight,
      detail: colors.gold
    },
    {
      flowers: [colors.coral, colors.rose, colors.periwinkle],
      accent: colors.apricot,
      stem: colors.teal,
      detail: colors.apricot
    }
  ],
  background: "#0A1112",
  tracking: {
    movementThreshold: 3,
    drawingPauseMs: 650,
    betweenPauseMs: 1800,
    idleGrowthMs: 2400,
    maxRecordedEvents: 24000
  },
  mapping: {
    movement: "growFromDrawing",
    drawingPause: "growPauseTendril",
    betweenPause: "growBudBranch",
    idleGrowth: "growWhileIdle",
    strokeEnd: "finishDrawingStroke",
    undo: "growAlternativeBranch",
    erase: "growFromErasing"
  },
  growth: {
    seed: 236,
    distancePerStem: 95,
    maxStems: 100,
    maxFlowers: 18,
    maxSpirals: 32,
    maxLeaves: 60,
    stemDuration: 1.1,
    bloomDuration: 1.8,
    bloomTarget: 0.9,
    budBloomTarget: 0.72,
    finishDuration: 3.5,
    idleSegmentLength: 0.5,
    idleBloomStep: 0.14
  },
  composition: {
    secondaryBranches: 2,
    leavesPerStem: 1,
    focalEvery: 3,
    flowerSpacing: 0.85,
    flowerChance: 0.42,
    spread: 3.8,
    height: 2.6,
    depth: 1.25
  },
  stem: {
    length: 1.18,
    thickness: 0.018,
    curvature: 0.75,
    segments: 64,
    radialSegments: 7
  },
  flower: {
    petals: 5,
    layers: 1,
    size: 0.8,
    curvature: 0.25,
    width: 0.52,
    roughness: 0.56,
    clearcoat: 0.025,
    irregularity: 0.42,
    edgeCurl: 0.22,
    segments: 24,
    across: 12
  },
  leaf: {
    scale: 0.85
  },
  spiral: {
    radius: 0.34,
    turns: 1.45,
    length: 0.7,
    duration: 3
  },
  scene: {
    maxPixelRatio: 2,
    exposure: 0.95,
    margin: 1.16
  }
};
