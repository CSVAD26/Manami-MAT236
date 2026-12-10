import { isWorkSignal, rhythmAt } from "../shared/workRhythm.js";
import { newGardenArtSeed } from "./gardenComposition.js";

const STORAGE_KEY = "covert-garden-window-start";

function rememberSession(session) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage can be disabled. The current window can still grow live.
  }
}

function loadSession(seed, length) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
    if (saved?.seed === seed && Number.isSafeInteger(saved.offset) && saved.offset >= 0 && saved.offset <= length) {
      const typed = Number.isSafeInteger(saved.typed) && saved.typed >= 0 ? saved.typed : 0;
      const artSeed = saved.artSeed === (saved.artSeed >>> 0) ? saved.artSeed : null;
      const signals = Array.isArray(saved.signals) ? saved.signals.filter(isWorkSignal) : [];
      return { seed, offset: saved.offset, typed, artSeed, signals };
    }
  } catch {
    // Storage can be disabled. The current window can still grow live.
  }
  const session = { seed, offset: length, typed: 0, artSeed: newGardenArtSeed(), signals: [] };
  rememberSession(session);
  return session;
}

export function connectGardenActivity(view) {
  const url = new URL("../api/folder-garden/events", location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  let session;
  let journalOffset = 0;
  let journal = [];
  let socket, reconnectTimer, pauseTimer;

  // Interleave canvas input with the journal at the offsets recorded when it arrived.
  function mergeSignals() {
    const localByOffset = new Map();
    for (const signal of session.signals) {
      const index = Math.max(0, Math.min(journal.length, signal.offset - session.offset));
      if (!localByOffset.has(index)) localByOffset.set(index, []);
      localByOffset.get(index).push(signal);
    }
    const merged = [];
    for (const [index, event] of journal.entries()) {
      for (const signal of localByOffset.get(index) ?? []) merged.push(signal);
      merged.push(event);
    }
    for (const signal of localByOffset.get(journal.length) ?? []) merged.push(signal);
    return merged;
  }

  // Older sessions saved local timestamps without recording journal offsets.
  function restoreSignalOffsets() {
    let changed = false;
    for (const signal of session.signals) {
      if (Number.isSafeInteger(signal.offset)) continue;
      const next = journal.findIndex((event) => isWorkSignal(event) && event.at > signal.at);
      signal.offset = session.offset + (next < 0 ? journal.length : next);
      changed = true;
    }
    if (changed) rememberSession(session);
  }

  function syncRhythm(animate) {
    clearTimeout(pauseTimer);
    if (!session) return;
    const now = Date.now();
    const { shoots, pauseAt, spirals } = rhythmAt(mergeSignals(), now, session.typed);
    view.setRhythm(shoots, animate, spirals);
    if (pauseAt !== undefined) pauseTimer = setTimeout(() => syncRhythm(true), pauseAt - now);
  }

  function open() {
    const connection = new WebSocket(url);
    socket = connection;
    connection.addEventListener("message", ({ data }) => {
      if (socket !== connection) return;
      const message = JSON.parse(data);
      if (message.version === 1) {
        if (session?.seed !== message.seed || journalOffset > message.events.length) {
          session = loadSession(message.seed, message.events.length);
          journal = message.events.slice(session.offset);
          restoreSignalOffsets();
          view.restore(session.seed, session.artSeed);
          syncRhythm(false);
          journalOffset = message.events.length;
          return;
        }
        applyJournalEvents(message.events.slice(journalOffset));
      } else if (message.offset === journalOffset) {
        applyJournalEvents(message.events);
      } else {
        connection.close();
      }
    });
    connection.addEventListener("close", () => {
      if (socket !== connection) return;
      socket = undefined;
      reconnectTimer = setTimeout(open, 2000);
    });
  }

  function applyJournalEvents(events) {
    if (!events.length) return;
    for (const event of events) journal.push(event);
    journalOffset += events.length;
    syncRhythm(true);
  }

  open();
  window.addEventListener("pagehide", () => {
    clearTimeout(reconnectTimer);
    clearTimeout(pauseTimer);
    const connection = socket;
    socket = undefined;
    connection?.close();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && !socket) {
      syncRhythm(false);
      open();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) syncRhythm(true);
  });
  return {
    restart() {
      if (!session) return;
      session = {
        seed: session.seed,
        offset: journalOffset,
        typed: 0,
        artSeed: newGardenArtSeed(session.artSeed ?? session.seed),
        signals: []
      };
      rememberSession(session);
      journal = [];
      view.restore(session.seed, session.artSeed);
      syncRhythm(false);
    },
    signal(kind) {
      if (!session) return;
      session.signals.push({ kind, at: Date.now(), offset: journalOffset });
      rememberSession(session);
      syncRhythm(true);
    }
  };
}
