(() => {
  if (globalThis.covertGardenActivity) return;

  const runtime = globalThis.chrome?.runtime;
  if (!runtime?.id) return;
  const controller = new AbortController();
  const events = { capture: true, passive: true, signal: controller.signal };
  const observedDocuments = new WeakSet();
  // Leave a small margin above the server's 3 s and 1.1 s throttles.
  const gestureIntervalMs = 3100;
  const typingIntervalMs = 1150;
  let lastGesture = -Infinity;
  let lastTyping = -Infinity;

  function detach() {
    controller.abort();
    delete globalThis.covertGardenActivity;
  }

  async function send(action) {
    try {
      if (!runtime.id) {
        detach();
        return;
      }
      await runtime.sendMessage({ action });
    } catch (error) {
      // The extension APIs may already be invalid. Cleanup only the DOM
      // listeners here, including when sendMessage throws synchronously.
      if (/extension context invalidated/i.test(String(error))) detach();
    }
  }

  function gesture(event) {
    if (!event.isTrusted || document.visibilityState !== "visible" || !document.hasFocus()) return;
    if (event.composedPath().some((target) => target.matches?.('input[type="password"]'))) return;
    const now = performance.now();
    if (event.type === "keydown") {
      // Report only the presence of a keyboard gesture, including IME input.
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey ||
          ["Shift", "Control", "Alt", "Meta"].includes(event.key) ||
          now - lastTyping < typingIntervalMs) return;
      lastTyping = now;
      send("typing");
      return;
    }
    if (now - lastGesture < gestureIntervalMs) return;
    lastGesture = now;
    send("activity");
  }

  function observe(doc) {
    if (!doc?.defaultView || observedDocuments.has(doc)) return;
    observedDocuments.add(doc);
    for (const type of ["pointerdown", "wheel", "keydown"]) {
      doc.defaultView.addEventListener(type, gesture, events);
    }
    // Editors can send keyboard events to an embedded same-origin frame.
    // A cross-origin iframe exposes a null contentDocument.
    doc.addEventListener("load", (event) => {
      if (event.target.localName === "iframe") observe(event.target.contentDocument);
    }, events);
    for (const frame of doc.querySelectorAll("iframe")) observe(frame.contentDocument);
  }

  function message(request, _sender, reply) {
    if (request.action === "presentation-state") reply(Boolean(document.fullscreenElement));
    if (request.action === "detach") {
      detach();
      try {
        runtime.onMessage.removeListener(message);
      } catch {
        // The old context can disappear during a reload.
      }
    }
  }

  globalThis.covertGardenActivity = true;
  observe(document);
  document.addEventListener("fullscreenchange", () => {
    if (document.fullscreenElement) send("presentation");
  }, { signal: controller.signal });
  runtime.onMessage.addListener(message);
})();
