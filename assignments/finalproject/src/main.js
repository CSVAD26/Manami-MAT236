import "./style.css";
import { createDrawingCanvas } from "./drawingCanvas.js";
import { createDrawingEvents } from "./drawingEvents.js";
import { createGardenGrowth } from "./gardenGrowth.js";
import { createGardenView } from "./gardenView.js";
import { createColorPicker } from "./drawingColors.js";
import { SETTINGS } from "./settings.js";

const getElement = (id) => document.getElementById(id);
let gardenView;
let gardenGrowth;
let drawingCanvas;
let finishedSession = null;
let sessionVersion = 0;
const urlParameters = new URLSearchParams(location.search);
const isPreview = urlParameters.get("preview") === "1";
const previewStrokeCount = Math.max(1, Math.min(12, Number(urlParameters.get("strokes")) || 7));
const growthMessages = {
  movement: "A line becomes a stem.",
  drawingPause: "A quiet moment, a curling tendril.",
  betweenPause: "In the space between, a bud.",
  strokeEnd: "Something new is opening.",
  undo: "The line is gone. Its growth remains.",
  erase: "Even what disappears takes root.",
  idleGrowth: "Growing in the quiet intervals."
};
const drawingEvents = createDrawingEvents((event) => {
  if (event.type === "strokeStart") {
    getElement("invitation").hidden = true;
    getElement("garden-caption").hidden = true;
    getElement("garden-state").textContent = "GROWING WITH YOU";
  }
  gardenGrowth?.handle(event);
});
try {
  gardenView = createGardenView(getElement("garden-host"));
  gardenGrowth = createGardenGrowth(gardenView, (type) => {
    getElement("growth-status").textContent = growthMessages[type] || "Every mark leaves something behind.";
  }, { visualSeed: isPreview ? SETTINGS.growth.seed : void 0 });
  gardenView.onFrame = () => drawingEvents.tick();
} catch (error) {
  console.error("Could not start the garden renderer:", error);
  gardenView?.dispose();
  gardenView = null;
  gardenGrowth = null;
  getElement("render-error").hidden = false;
  getElement("render-error").textContent = "The garden needs WebGL. Please enable graphics acceleration or try a browser with WebGL support, then reload.";
  getElement("garden-caption").hidden = true;
  getElement("garden-state").textContent = "GRAPHICS UNAVAILABLE";
  // Retain a usable drawing canvas, while clearly reporting the missing garden.
}
drawingCanvas = createDrawingCanvas(getElement("drawing-host"), drawingEvents, (strokeCount) => {
  getElement("stroke-count").textContent = `${strokeCount} ${strokeCount === 1 ? "stroke" : "strokes"}`;
  getElement("undo").disabled = strokeCount === 0 || drawingCanvas?.locked;
});
await drawingCanvas.ready;
let selectedTool = "brush";

function selectDrawingTool(nextTool) {
  if (drawingCanvas.locked) return;
  selectedTool = nextTool;
  drawingCanvas.setTool(selectedTool);
  for (const name of ["brush", "eraser"]) {
    getElement(name).classList.toggle("active", name === selectedTool);
    getElement(name).setAttribute("aria-pressed", String(name === selectedTool));
  }
  updateToolStatus();
}

function updateToolStatus() {
  getElement("tool-status").textContent = `${selectedTool === "brush" ? "Brush" : "Eraser"} \xB7 ${Number(getElement("brush-size").value) * (selectedTool === "eraser" ? 3 : 1)} px`;
}
getElement("brush").onclick = () => selectDrawingTool("brush");
getElement("eraser").onclick = () => selectDrawingTool("eraser");
createColorPicker(getElement("preset-colors"), getElement("custom-color"), (color) => drawingCanvas.setColor(color));
getElement("brush-size").oninput = (event) => {
  drawingCanvas.setSize(Number(event.target.value));
  getElement("size-value").textContent = event.target.value;
  updateToolStatus();
};
getElement("undo").onclick = () => drawingCanvas.undo();
getElement("reframe").onclick = () => gardenView?.reframe();

function startNewSession() {
  if (isPreview) {
    location.href = "./";
    return;
  }
  sessionVersion++;
  drawingCanvas.reset();
  drawingEvents.reset();
  gardenGrowth?.reset();
  finishedSession = null;
  getElement("invitation").hidden = false;
  getElement("garden-caption").hidden = !gardenView;
  getElement("completion").hidden = true;
  getElement("completion-message").textContent = "Blooming\u2026";
  document.querySelector(".controls").hidden = false;
  getElement("garden-state").textContent = gardenView ? "WAITING TO GROW" : "GRAPHICS UNAVAILABLE";
  getElement("growth-status").textContent = "Every mark leaves something behind.";
  getElement("finish").disabled = false;
  getElement("save-garden").disabled = true;
  selectDrawingTool("brush");
}
getElement("clear").onclick = startNewSession;
getElement("new-session").onclick = startNewSession;
getElement("finish").onclick = async () => {
  if (drawingCanvas.locked) return;
  const finishingSessionVersion = sessionVersion;
  drawingCanvas.finish();
  finishedSession = drawingEvents.finish();
  getElement("finish").disabled = true;
  getElement("undo").disabled = true;
  getElement("garden-state").textContent = gardenView ? "COMING INTO BLOOM" : "GRAPHICS UNAVAILABLE";
  getElement("completion").hidden = false;
  document.querySelector(".controls").hidden = true;
  getElement("invitation").hidden = true;
  getElement("garden-caption").hidden = true;
  getElement("growth-status").textContent = "Every part of the process belongs.";
  if (gardenView) {
    gardenGrowth.finish();
    await gardenView.whenFinished();
    if (finishingSessionVersion !== sessionVersion) return;
    getElement("garden-state").textContent = "A GARDEN OF YOUR OWN";
    getElement("save-garden").disabled = false;
    getElement("completion-message").textContent = "In bloom.";
  } else {
    getElement("completion-message").textContent = "Your drawing is ready to save. Garden export is unavailable because WebGL could not start.";
  }
  getElement("save-drawing").focus();
};
getElement("save-drawing").onclick = () => drawingCanvas.exportPNG();
getElement("save-garden").onclick = () => gardenView?.exportPNG();
document.addEventListener("keydown", (event) => {
  if (["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName) || event.target.isContentEditable || drawingCanvas.locked) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    if (!event.shiftKey) drawingCanvas.undo();
  } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
    if (event.key.toLowerCase() === "b") selectDrawingTool("brush");
    if (event.key.toLowerCase() === "e") selectDrawingTool("eraser");
  }
});
// Preview is deliberately separate from a real session and never substitutes
// for a finished garden. Change settings.js, reload this view, and compare.
if (isPreview && gardenGrowth) {
  getElement("preview-banner").hidden = false;
  getElement("invitation").hidden = true;
  getElement("garden-caption").hidden = true;
  drawingCanvas.finish();
  document.querySelector(".controls").hidden = true;
  getElement("garden-state").textContent = "BOTANICAL STUDY";
  for (let stroke = 0; stroke < previewStrokeCount; stroke++) {
    gardenGrowth.handle({ type: "strokeStart" });
    for (let move = 0; move < 3 + stroke % 3; move++) {
      gardenGrowth.handle({ type: "movement", distance: 70, dx: Math.sin(stroke * 2.4) * 15, dy: -8 });
    }
    gardenGrowth.handle({ type: "strokeEnd", tool: "brush" });
    if (stroke % 2 === 0) gardenGrowth.handle({ type: "drawingPause" });
    if (stroke % 3 === 0) gardenGrowth.handle({ type: "undo" });
  }
  gardenGrowth.finish();
  gardenView.reframe();
  if (urlParameters.get("still") === "1") gardenView.completeStudy();
  getElement("growth-status").textContent = "A study of petals, stems, and quiet intervals.";
}
// Read-only snapshots help study the mapping from interaction to structure.
// No points, images, or interaction data leave the browser.
window.covertGarden = Object.freeze({
  getSession: () => finishedSession ? structuredClone(finishedSession) : drawingEvents.getSession(),
  getGrowthCounts: () => gardenGrowth?.getCounts() || null
});
