import { SETTINGS } from "./settings.js";

// An explicit clock makes pause detection independent of the rendering loop and
// testable. A pause emits once, then slow idle pulses keep the existing garden
// growing until the pointer moves again. Missed pulses never form a burst.

export function createDrawingEvents(onEvent, { now = () => performance.now(), settings = SETTINGS.tracking } = {}) {
  let session;
  let currentStroke;
  let lastStrokeEndTime;
  let hasReportedBetweenStrokePause;
  let isFinished;
  let nextIdleGrowthTime;

  function reset() {
    session = { startedAt: now(), endedAt: null, events: [], droppedEvents: 0, counts: {} };
    currentStroke = null;
    lastStrokeEndTime = null;
    hasReportedBetweenStrokePause = false;
    isFinished = false;
    nextIdleGrowthTime = null;
  }

  function emitEvent(type, detail = {}, time = now()) {
    if (isFinished) return;
    const event = { type, time: time - session.startedAt, ...detail };
    session.counts[type] = (session.counts[type] || 0) + 1;
    if (session.events.length < settings.maxRecordedEvents) session.events.push(event);
    else session.droppedEvents++;
    onEvent(event);
  }
  reset();
  return {
    reset,
    start(point, tool, time = now()) {
      if (isFinished) return;
      currentStroke = { point, tool, lastMotion: time, pauseSent: false };
      hasReportedBetweenStrokePause = false;
      nextIdleGrowthTime = null;
      emitEvent("strokeStart", { point, tool }, time);
      if (tool === "eraser") emitEvent("erase", { point, distance: 0 }, time);
    },
    move(point, time = now()) {
      if (!currentStroke || isFinished) return;
      const distance = Math.hypot(point.px - currentStroke.point.px, point.py - currentStroke.point.py);
      if (distance < settings.movementThreshold) return;
      const elapsedMilliseconds = Math.max(1, time - currentStroke.lastMotion);
      emitEvent(
        currentStroke.tool === "eraser" ? "erase" : "movement",
        {
          point,
          distance,
          dx: point.px - currentStroke.point.px,
          dy: point.py - currentStroke.point.py,
          speed: distance / elapsedMilliseconds * 1000
        },
        time
      );
      currentStroke.point = point;
      currentStroke.lastMotion = time;
      currentStroke.pauseSent = false;
      nextIdleGrowthTime = null;
    },
    end(time = now()) {
      if (!currentStroke || isFinished) return;
      emitEvent("strokeEnd", { point: currentStroke.point, tool: currentStroke.tool }, time);
      currentStroke = null;
      lastStrokeEndTime = time;
      hasReportedBetweenStrokePause = false;
      nextIdleGrowthTime = null;
    },
    tick(time = now()) {
      if (isFinished) return;
      if (currentStroke && !currentStroke.pauseSent && time - currentStroke.lastMotion >= settings.drawingPauseMs) {
        emitEvent("drawingPause", { point: currentStroke.point, duration: time - currentStroke.lastMotion }, time);
        currentStroke.pauseSent = true;
        nextIdleGrowthTime = time + settings.idleGrowthMs;
      } else if (!currentStroke && lastStrokeEndTime !== null && !hasReportedBetweenStrokePause && time - lastStrokeEndTime >= settings.betweenPauseMs) {
        emitEvent("betweenPause", { duration: time - lastStrokeEndTime }, time);
        hasReportedBetweenStrokePause = true;
        nextIdleGrowthTime = time + settings.idleGrowthMs;
      }
      if (nextIdleGrowthTime !== null && time >= nextIdleGrowthTime) {
        emitEvent(
          "idleGrowth",
          {
            duringStroke: Boolean(currentStroke),
            duration: time - (currentStroke ? currentStroke.lastMotion : lastStrokeEndTime)
          },
          time
        );
        nextIdleGrowthTime = time + settings.idleGrowthMs;
      }
    },
    undo() {
      emitEvent("undo");
    },
    finish() {
      if (!isFinished) {
        this.end();
        emitEvent("finish");
        session.endedAt = now();
        isFinished = true;
      }
      return structuredClone(session);
    },
    getSession() {
      return structuredClone(session);
    }
  };
}
