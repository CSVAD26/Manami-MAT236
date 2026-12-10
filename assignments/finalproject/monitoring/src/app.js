import "./monitoring.css";
import "./folderControls.js";

const copy = document.getElementById("copy-code");
const status = document.getElementById("chrome-status");
const signal = document.getElementById("chrome-signal");
const signalLabels = { typing: "Keyboard", activity: "Click or scroll", presentation: "Slideshow" };
const gardenLink = document.getElementById("open-garden");
const origin = new URL(location.origin);
origin.hostname = "127.0.0.1";
let key;

async function refreshChromeStatus() {
  try {
    const response = await fetch("./api/browser-garden", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Open the local Monitoring app.");
    key = result.key;
    const text = result.active ? "Watching Chrome activity." : "Chrome monitoring is stopped.";
    if (status.textContent !== text) status.textContent = text;
    const label = signalLabels[result.lastSignal];
    signal.hidden = !label;
    if (label) signal.textContent = `Last received: ${label}`;
  } catch (error) {
    key = undefined;
    signal.hidden = true;
    status.textContent = error.message;
  }
  copy.disabled = !key;
}

copy.addEventListener("click", async () => {
  const code = `${origin.origin}|${key}`;
  try {
    await navigator.clipboard.writeText(code);
    copy.textContent = "Connection code copied";
    setTimeout(() => { copy.textContent = "Copy connection code"; }, 3000);
  } catch {
    window.prompt("Copy this connection code into the extension.", code);
  }
});

refreshChromeStatus();
setInterval(refreshChromeStatus, 1500);

gardenLink.addEventListener("click", (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const garden = window.open(gardenLink.href, "covert-garden-window", "popup,width=1040,height=800");
  if (garden) {
    event.preventDefault();
    garden.focus();
  }
});
