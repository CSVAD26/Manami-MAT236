import "./ambientGarden.css";
import { createAmbientView } from "./ambientView.js";
import { connectGardenActivity } from "./gardenActivity.js";
import { saveGarden } from "./gardenGallery.js";

const typingInterval = 780;
const pointerInterval = 3100;

const host = document.getElementById("ambient-garden");
let activity;
try {
  const view = createAmbientView(host);
  activity = connectGardenActivity(view);
  wireGardenControls(view, activity.restart);
} catch (error) {
  console.error("Could not start the garden renderer:", error);
  const status = document.getElementById("garden-error");
  status.hidden = false;
  status.textContent = "The garden needs Canvas 2D to display.";
}

function wireGardenControls(view, restart) {
  const reset = document.getElementById("garden-reset");
  const save = document.getElementById("garden-save");
  const gallery = document.getElementById("garden-gallery-link");
  const status = document.getElementById("garden-controls-status");
  let hideStatus, saving;
  let lastManualSave = -Infinity;

  async function storeCurrent(resetAfterSave) {
    status.hidden = true;
    clearTimeout(hideStatus);
    try {
      const image = await view.capture();
      const saved = image && await saveGarden(image);
      if (resetAfterSave) restart();
      else if (image) showStatus(saved ? "Saved to Gallery." : "This garden is already in Gallery.");
      else showStatus("Grow a garden before saving it.");
      return true;
    } catch {
      showStatus(resetAfterSave ? "Could not save. Your garden is still here." : "Could not save this garden.");
      return false;
    }
  }

  async function saveOnce(resetAfterSave) {
    if (saving) return;
    reset.disabled = true;
    save.disabled = true;
    saving = storeCurrent(resetAfterSave);
    try {
      await saving;
    } finally {
      saving = undefined;
      reset.disabled = false;
      save.disabled = false;
    }
  }

  function showStatus(message) {
    status.textContent = message;
    status.hidden = false;
    hideStatus = setTimeout(() => { status.hidden = true; }, 3600);
  }

  reset.addEventListener("click", () => saveOnce(true));
  save.addEventListener("click", (event) => {
    const now = performance.now();
    if (event.detail > 1 || now - lastManualSave < 650) return;
    lastManualSave = now;
    saveOnce(false);
  });
  gallery.addEventListener("click", async (event) => {
    if (!saving || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (await saving) location.assign(gallery.href);
  });
  reset.parentElement.hidden = false;
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(console.error);
  else document.documentElement.requestFullscreen?.().catch(console.error);
}

host.addEventListener("dblclick", toggleFullscreen);
let lastPointer = -Infinity;
function canvasActivity(event) {
  const now = performance.now();
  if (!event.isTrusted || now - lastPointer < pointerInterval) return;
  lastPointer = now;
  activity?.signal("activity");
}
host.addEventListener("pointerdown", canvasActivity);
host.addEventListener("wheel", canvasActivity, { passive: true });
let lastTyping = -Infinity;
document.addEventListener("keydown", (event) => {
  if (!event.isTrusted || event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key.toLowerCase() === "f" && !event.isComposing) {
    toggleFullscreen();
    return;
  }
  if (event.target !== document.body && event.target !== document.documentElement && !host.contains(event.target)) return;
  if (event.key.length !== 1 && event.key !== "Process" && event.key !== "Dead") return;
  const now = performance.now();
  if (now - lastTyping < typingInterval) return;
  lastTyping = now;
  activity?.signal("typing");
});
