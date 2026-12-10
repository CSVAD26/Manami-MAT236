import { isSlideshow, parseConnection, siteFor, sites } from "./sites.js";

const pulseAlarm = "covert-garden-pulse";
const getSession = async () => (await chrome.storage.session.get("gardenSession")).gardenSession;
let queue = Promise.resolve();

chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }).catch(() => {});
chrome.action.onClicked.addListener(() => {
  enqueue(async () => {
    const { controlsWindow } = await chrome.storage.session.get("controlsWindow");
    if (controlsWindow) {
      const existing = await chrome.windows.update(controlsWindow, { focused: true }).catch(() => null);
      if (existing) return;
    }
    const window = await chrome.windows.create({
      url: chrome.runtime.getURL("popup.html"),
      type: "popup",
      width: 380,
      height: 560,
      focused: true
    });
    await chrome.storage.session.set({ controlsWindow: window.id });
  }).catch(() => {});
});

function enqueue(task) {
  const next = queue.then(task);
  queue = next.catch(() => {});
  return next;
}

async function post(session, action) {
  const response = await fetch(`${session.origin}/api/browser-garden`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.key}`
    },
    body: JSON.stringify({ action, id: session.id }),
    redirect: "error",
    signal: AbortSignal.timeout(5000)
  }).catch(() => {
    throw new Error("Open the Monitoring app, then try again.");
  });
  if (response.status === 409) return false;
  if (!response.ok) {
    const result = await response.json();
    throw new Error(result.message || "The Monitoring app could not receive activity.");
  }
  return true;
}

async function sendSignal(session, action) {
  if (!await post(session, action)) {
    await post(session, "start");
    await post(session, action);
  }
}

async function tabsFor(selected, active) {
  const url = selected.map((site) => sites[site].pattern);
  if (!url.length) return [];
  const tabs = await chrome.tabs.query({ url, active });
  return tabs.filter((tab) => selected.includes(siteFor(tab.url)));
}

async function attach(tab) {
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["activity.js"] });
  } catch {
    // A tab may have closed, moved to another site, or withheld host permission.
  }
}

async function isPresenting(tab) {
  if ((await chrome.windows.get(tab.windowId).catch(() => null))?.state === "minimized") return false;
  if (isSlideshow(tab.url)) return true;
  return Boolean(await chrome.tabs.sendMessage(tab.id, { action: "presentation-state" }).catch(() => false));
}

async function pulse(session) {
  const { selected } = session;
  const slides = selected.includes("slides") ? await tabsFor(["slides"], true) : [];
  const presenting = (await Promise.all(slides.map(isPresenting))).some(Boolean);
  await sendSignal(session, presenting ? "presentation" : "heartbeat");
}

async function start(message) {
  const { code, selected } = message;
  const connection = parseConnection(code);
  const selection = Object.keys(sites).filter((site) => selected.includes(site));
  if (!selection.length) throw new Error("Turn on at least one site.");
  const session = { ...connection, id: crypto.randomUUID(), selected: selection };
  await post(session, "start");
  await chrome.storage.session.set({ gardenSession: session });
  await chrome.alarms.create(pulseAlarm, { periodInMinutes: 0.5 });
  await Promise.all((await tabsFor(selection)).map(attach));
  await pulse(session).catch(() => {});
}

async function stop(session) {
  await chrome.storage.session.remove("gardenSession");
  await chrome.alarms.clear(pulseAlarm);
  if (!session) return;
  const tabs = await tabsFor(session.selected);
  await Promise.all(tabs.map((tab) => chrome.tabs.sendMessage(tab.id, { action: "detach" }).catch(() => {})));
  await post(session, "stop").catch(() => {});
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const fromPopup = sender.url === chrome.runtime.getURL("popup.html");
  const site = sender.frameId === 0 && siteFor(sender.url);
  if (!fromPopup && !site) return false;
  enqueue(async () => {
    const session = await getSession();
    if (fromPopup) {
      if (message.action === "start" && !session) await start(message);
      if (message.action === "stop") await stop(session);
      return { running: Boolean(await getSession()) };
    }
    if (session?.selected.includes(site) &&
        (message.action === "activity" || message.action === "typing" ||
         (message.action === "presentation" && site === "slides" && sender.tab?.active))) {
      await sendSignal(session, message.action);
    }
    return {};
  }).then(reply, (error) => reply({ error: error.message }));
  return true;
});

chrome.tabs.onUpdated.addListener(async (_tabId, change, tab) => {
  if (change.status !== "complete") return;
  const session = await getSession();
  const site = siteFor(tab.url);
  if (!session?.selected.includes(site)) return;
  await attach(tab);
  if (tab.active && site === "slides" && isSlideshow(tab.url)) {
    enqueue(async () => {
      if ((await getSession())?.id === session.id) await sendSignal(session, "presentation");
    }).catch(() => {});
  }
});

chrome.alarms.onAlarm.addListener(({ name }) => {
  if (name !== pulseAlarm) return;
  enqueue(async () => {
    const session = await getSession();
    if (session) await pulse(session);
    else await chrome.alarms.clear(pulseAlarm);
  }).catch(() => {});
});
