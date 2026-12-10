const form = document.getElementById("folder-controls");
const input = document.getElementById("project-folder");
const start = document.getElementById("start-monitoring");
const stop = document.getElementById("stop-monitoring");
const status = document.getElementById("folder-status");
const endpoint = new URL("./api/folder-garden", location.href);
let busy = false;
let folder = null;
let unavailable = false;
let requestVersion = 0;

function updateControls() {
  input.disabled = busy || Boolean(folder) || unavailable;
  start.disabled = input.disabled;
  stop.disabled = busy || !folder || unavailable;
}

async function request(action) {
  const version = ++requestVersion;
  if (action) {
    busy = true;
    updateControls();
    status.textContent = action === "start" ? "Opening folder…" : "Stopping…";
  }
  try {
    const response = await fetch(endpoint, action ? {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, path: input.value })
    } : { cache: "no-store" });
    const state = await response.json();
    if (version !== requestVersion) return;
    unavailable = false;
    if ("folder" in state) folder = state.folder;
    if (folder) input.value = folder;
    const text = state.message || (folder ? "Monitoring folder activity." : "Monitoring is stopped.");
    if (status.textContent !== text) status.textContent = text;
  } catch {
    if (version !== requestVersion) return;
    unavailable = true;
    status.textContent = "Start the Monitoring app with npm start.";
  } finally {
    if (version === requestVersion) {
      busy = false;
      updateControls();
    }
  }
}

request();
setInterval(() => {
  if (!busy) request();
}, 4000);

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!busy) request("start");
});
stop.addEventListener("click", () => {
  if (!busy) request("stop");
});
