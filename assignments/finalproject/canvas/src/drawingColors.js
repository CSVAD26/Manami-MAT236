// The Visible Canvas has its own palette. These colors never select or change
// a Covert Canvas color family; free drawing and garden art direction are separate.
export const DRAWING_COLORS = [
  { name: "Charcoal", value: "#343738" },
  { name: "Warm ivory", value: "#E6DFD1" },
  { name: "Ochre", value: "#BA8E4A" },
  { name: "Tangerine", value: "#EBA24C" },
  { name: "Coral", value: "#ED8B91" },
  { name: "Rose", value: "#C65E86" },
  { name: "Plum", value: "#784F78" },
  { name: "Lavender", value: "#A38BC2" },
  { name: "Cobalt", value: "#4268B0" },
  { name: "Sky blue", value: "#70BCE8" },
  { name: "Teal", value: "#397D80" },
  { name: "Forest green", value: "#344F42" }
];
export const DEFAULT_DRAWING_COLOR = "#344F42";
// Display this palette in the toolbar.

export function createColorPicker(presets, customInput, onSelect) {
  const buttons = DRAWING_COLORS.map(({ name, value }) => {
    const button = presets.ownerDocument.createElement("button");
    button.type = "button";
    button.className = "swatch";
    button.dataset.color = value;
    button.style.setProperty("--swatch", value);
    button.setAttribute("aria-label", `${name}, ${value}`);
    button.title = name;
    button.onclick = () => select(value);
    presets.appendChild(button);
    return button;
  });
  let selected = DEFAULT_DRAWING_COLOR;

  function select(value, notify = true) {
    selected = value.toUpperCase();
    let isPreset = false;
    for (const button of buttons) {
      const active = button.dataset.color === selected;
      isPreset ||= active;
      button.classList.toggle("selected", active);
      button.setAttribute("aria-pressed", String(active));
    }
    customInput.value = selected;
    customInput.setAttribute("aria-label", `Custom drawing color, ${selected}`);
    customInput.title = `Custom color: ${selected}`;
    customInput.parentElement.classList.toggle("selected", !isPreset);
    if (notify) onSelect(selected);
  }
  customInput.oninput = (event) => select(event.target.value);
  select(selected, false);
  return { get color() {
    return selected;
  } };
}
