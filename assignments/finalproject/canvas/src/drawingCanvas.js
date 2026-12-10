import p5 from "p5";
import { SETTINGS } from "./settings.js";
import { DEFAULT_DRAWING_COLOR } from "./drawingColors.js";

export function createDrawingCanvas(canvasContainer, drawingEvents, onChange) {
  let p5Canvas;
  let drawingLayer;
  let canvas;
  let currentStroke = null;
  let activePointerId = null;
  let strokeHistory = [];
  let isLocked = false;
  let tool = "brush";
  let color = DEFAULT_DRAWING_COLOR;
  let size = 4;
  const getCanvasPoint = (event) => {
    const canvasBounds = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - canvasBounds.left) / canvasBounds.width));
    const y = Math.max(0, Math.min(1, (event.clientY - canvasBounds.top) / canvasBounds.height));
    return { x, y, px: x * canvasBounds.width, py: y * canvasBounds.height };
  };

  function drawStrokeSegment(stroke, startPoint, endPoint) {
    drawingLayer.strokeWeight(stroke.size);
    drawingLayer.stroke(stroke.color);
    if (stroke.tool === "eraser") drawingLayer.erase();
    if (startPoint === endPoint) drawingLayer.point(startPoint.x * p5Canvas.width, startPoint.y * p5Canvas.height);
    else drawingLayer.line(
      startPoint.x * p5Canvas.width,
      startPoint.y * p5Canvas.height,
      endPoint.x * p5Canvas.width,
      endPoint.y * p5Canvas.height
    );
    drawingLayer.noErase();
  }

  function redrawStrokes() {
    drawingLayer.clear();
    for (const stroke of strokeHistory) {
      drawStrokeSegment(stroke, stroke.points[0], stroke.points[0]);
      for (let i = 1; i < stroke.points.length; i++) drawStrokeSegment(stroke, stroke.points[i - 1], stroke.points[i]);
    }
    p5Canvas.redraw();
  }

  function endStroke(event) {
    if (!currentStroke || event && event.pointerId !== activePointerId) return;
    drawingEvents.end();
    currentStroke = null;
    if (canvas.hasPointerCapture(activePointerId)) canvas.releasePointerCapture(activePointerId);
    activePointerId = null;
    onChange(strokeHistory.length);
  }
  const ready = new Promise((resolve) => {
    new p5((sketch) => {
      p5Canvas = sketch;
      sketch.setup = () => {
        const bounds = canvasContainer.getBoundingClientRect();
        const renderer = sketch.createCanvas(Math.floor(bounds.width), Math.floor(bounds.height));
        canvas = renderer.elt;
        canvas.setAttribute(
          "aria-label",
          "Freehand drawing canvas. Choose a brush or eraser, then draw using a mouse, pen, or touch."
        );
        drawingLayer = sketch.createGraphics(sketch.width, sketch.height);
        drawingLayer.strokeCap(sketch.ROUND);
        sketch.noLoop();
        canvas.addEventListener("pointerdown", (event) => {
          if (isLocked || currentStroke || event.button !== 0) return;
          event.preventDefault();
          const point = getCanvasPoint(event);
          activePointerId = event.pointerId;
          canvas.setPointerCapture(activePointerId);
          // Copy the selected style at stroke start. Later color/tool changes
          // never recolor history, including when Undo or resize replays it.
          currentStroke = { tool, color, size: tool === "eraser" ? size * 3 : size, points: [point] };
          strokeHistory.push(currentStroke);
          drawingEvents.start(point, tool);
          drawStrokeSegment(currentStroke, point, point);
          sketch.redraw();
          onChange(strokeHistory.length);
        });
        canvas.addEventListener("pointermove", (event) => {
          if (!currentStroke || event.pointerId !== activePointerId || isLocked) return;
          event.preventDefault();
          const point = getCanvasPoint(event), previousPoint = currentStroke.points.at(-1);
          if (Math.hypot(point.px - previousPoint.px, point.py - previousPoint.py) < 0.5) return;
          currentStroke.points.push(point);
          drawStrokeSegment(currentStroke, previousPoint, point);
          drawingEvents.move(point);
          sketch.redraw();
        });
        for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(name, endStroke);
        resolve();
      };
      sketch.draw = () => {
        sketch.background(SETTINGS.paper);
        if (drawingLayer) sketch.image(drawingLayer, 0, 0);
      };
    }, canvasContainer);
  });
  const observer = new ResizeObserver(() => {
    if (!canvas) return;
    endStroke();
    const canvasBounds = canvasContainer.getBoundingClientRect();
    p5Canvas.resizeCanvas(Math.max(1, Math.floor(canvasBounds.width)), Math.max(1, Math.floor(canvasBounds.height)));
    drawingLayer.remove();
    drawingLayer = p5Canvas.createGraphics(p5Canvas.width, p5Canvas.height);
    drawingLayer.strokeCap(p5Canvas.ROUND);
    redrawStrokes();
  });
  observer.observe(canvasContainer);
  return {
    ready,
    setTool(next) {
      endStroke();
      tool = next;
      canvasContainer.classList.toggle("erasing", tool === "eraser");
    },
    setColor(next) {
      color = next;
    },
    setSize(next) {
      size = next;
    },
    undo() {
      if (isLocked || !strokeHistory.length) return false;
      endStroke();
      strokeHistory.pop();
      redrawStrokes();
      drawingEvents.undo();
      onChange(strokeHistory.length);
      return true;
    },
    finish() {
      endStroke();
      isLocked = true;
      canvasContainer.classList.add("locked");
    },
    reset() {
      endStroke();
      strokeHistory = [];
      isLocked = false;
      canvasContainer.classList.remove("locked");
      redrawStrokes();
      onChange(0);
    },
    exportPNG() {
      p5Canvas.redraw();
      const link = document.createElement("a");
      link.download = "the-covert-garden-drawing.png";
      link.href = canvas.toDataURL("image/png");
      link.click();
    },
    get locked() {
      return isLocked;
    },
    get strokeCount() {
      return strokeHistory.length;
    }
  };
}
