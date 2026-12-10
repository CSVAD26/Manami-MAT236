import { parseConnection, sites } from "./sites.js";

const form = document.querySelector("form");
const fieldset = form.querySelector("fieldset");
const switches = [...fieldset.querySelectorAll("input")];
const connection = document.getElementById("connection");
const code = document.getElementById("code");
const toggle = document.getElementById("toggle");
const status = document.getElementById("status");
let running = false;
let busy = true;

function selectedSites() {
  return switches.filter((control) => control.checked).map((control) => control.name);
}

function update() {
  fieldset.disabled = busy || running;
  code.disabled = busy || running;
  toggle.disabled = busy || (!running && !selectedSites().length);
  toggle.textContent = running ? "Stop" : "Start";
}

async function send(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (response.error) throw new Error(response.error);
  return response;
}

for (const control of switches) {
  control.addEventListener("change", async () => {
    busy = true;
    update();
    status.textContent = "";
    try {
      if (control.checked) {
        const granted = await chrome.permissions.request({ origins: [sites[control.name].origin] });
        if (!granted) throw new Error("Chrome permission is needed for this site.");
      }
      const selected = selectedSites();
      if (!control.checked && !selected.some((site) => sites[site].origin === sites[control.name].origin)) {
        await chrome.permissions.remove({ origins: [sites[control.name].origin] });
      }
      await chrome.storage.local.set({ selected });
    } catch (error) {
      control.checked = false;
      status.textContent = error.message;
    } finally {
      busy = false;
      update();
    }
  });
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  busy = true;
  update();
  status.textContent = "";
  try {
    if (!running) {
      const value = code.value.trim();
      parseConnection(value);
      const selected = selectedSites();
      ({ running } = await send({ action: "start", code: value, selected }));
      await chrome.storage.local.set({ code: value });
      connection.open = false;
    } else {
      ({ running } = await send({ action: "stop" }));
    }
    status.textContent = running ? "Watching selected sites." : "Monitoring stopped.";
  } catch (error) {
    if (!running) connection.open = true;
    status.textContent = error.message;
  } finally {
    busy = false;
    update();
  }
});

async function restore() {
  try {
    const saved = await chrome.storage.local.get(["code", "selected"]);
    const granted = await chrome.permissions.getAll();
    for (const control of switches) {
      control.checked = Boolean(saved.selected?.includes(control.name) &&
        granted.origins?.includes(sites[control.name].origin));
    }
    code.value = saved.code ?? "";
    connection.open = !code.value;
    ({ running } = await send({ action: "status" }));
    if (running) status.textContent = "Watching selected sites.";
  } catch (error) {
    status.textContent = error.message;
  } finally {
    busy = false;
    update();
  }
}

restore();
