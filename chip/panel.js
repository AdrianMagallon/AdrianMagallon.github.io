// The settings panel. It changes the running page; to keep a change, copy
// the settings into config.js.

import { SHAPE_NAMES } from "./shapes.js";

const LABELS = {
  chip: "Microchip", lotus: "Lotus", sphere: "Sphere", cube: "Cube", tree: "Tree",
  wave: "Wave", text: "Your text", image: "SVG or PNG", model: "3D model (GLB)"
};

export function createPanel(hero) {
  const form = document.getElementById("panel");
  const toggle = document.getElementById("panel-toggle");
  const original = { ...hero.settings };

  form.innerHTML = `
    <label>Shape
      <select name="shape">${SHAPE_NAMES.map((name) => `<option value="${name}">${LABELS[name]}</option>`).join("")}</select>
    </label>
    <label data-file hidden>File
      <input type="file" name="file" />
    </label>
    <label>Text <input type="text" name="text" maxlength="40" autocomplete="off" /></label>
    <label><span class="row">Particles <output data-for="particleCount"></output></span>
      <input type="range" name="particleCount" min="10000" max="${hero.capacity}" step="1000" />
    </label>
    <label><span class="row">Scatter <output data-for="scatterIntensity"></output></span>
      <input type="range" name="scatterIntensity" min="0" max="3" step="0.05" />
    </label>
    <label><span class="row">Reform time <output data-for="reformSeconds"></output></span>
      <input type="range" name="reformSeconds" min="0.5" max="5" step="0.1" />
    </label>
    <label><span class="row">Signals <output data-for="signalBrightness"></output></span>
      <input type="range" name="signalBrightness" min="0" max="2" step="0.05" />
    </label>
    <div class="pair colors">
      <label>Color <input type="color" name="color" /></label>
      <label>Background <input type="color" name="background" /></label>
      <label>Grid <input type="color" name="grid" /></label>
    </div>
    <div class="pair">
      <button type="button" data-action="reset">Reset</button>
      <button type="button" data-action="copy">Copy settings</button>
    </div>
    <p class="status" role="status"></p>`;

  const field = (name) => form.elements[name];
  const status = form.querySelector(".status");
  const fileRow = form.querySelector("[data-file]");
  const format = {
    particleCount: (v) => Math.round(v).toLocaleString("en-US"),
    scatterIntensity: (v) => `${Number(v).toFixed(2)}×`,
    signalBrightness: (v) => `${Number(v).toFixed(2)}×`,
    reformSeconds: (v) => `${Number(v).toFixed(1)} s`
  };

  function showValue(name, value) {
    form.querySelector(`[data-for="${name}"]`).textContent = format[name](value);
  }
  function fill() {
    for (const name of ["shape", "text", "particleCount", "scatterIntensity", "reformSeconds", "signalBrightness", "color", "background", "grid"]) {
      field(name).value = hero.settings[name];
      if (format[name]) showValue(name, hero.settings[name]);
    }
    showFileRow();
  }
  function showFileRow() {
    const kind = field("shape").value;
    fileRow.hidden = kind !== "image" && kind !== "model";
    field("file").accept = kind === "model" ? ".glb" : ".svg,.png,.jpg,.jpeg,.webp";
    field("file").value = "";
  }
  function report(error) {
    status.textContent = error ? error.message : "";
  }
  async function change(name, value) {
    report(null);
    try {
      await hero.set(name, value);
    } catch (error) {
      report(error);
    }
  }

  form.addEventListener("submit", (e) => e.preventDefault());
  form.addEventListener("input", (e) => {
    const { name, type, value } = e.target;
    if (name === "file") return;
    if (name === "shape") {
      showFileRow();
      // Nothing to build until a file is chosen.
      if (!fileRow.hidden && !hero.settings[value]) return report({ message: "Choose a file to build from." });
    }
    if (format[name]) showValue(name, value);
    change(name, type === "range" ? Number(value) : value);
  });
  field("file").addEventListener("change", () => {
    const file = field("file").files[0];
    if (!file) return;
    const kind = field("shape").value;
    if (hero.settings[kind].startsWith("blob:")) URL.revokeObjectURL(hero.settings[kind]);
    hero.settings[kind] = URL.createObjectURL(file);
    change("shape", kind);
  });

  form.addEventListener("click", async (e) => {
    const action = e.target.dataset.action;
    if (action === "reset") {
      report(null);
      Object.assign(hero.settings, original);
      for (const name of ["text", "particleCount", "color", "background", "grid", "shape"]) await change(name, original[name]);
      fill();
    } else if (action === "copy") {
      const { image, model, ...rest } = hero.settings;
      const lines = Object.entries(rest).map(([key, value]) => `  ${key}: ${JSON.stringify(value)}`);
      try {
        await navigator.clipboard.writeText(lines.join(",\n") + ",\n");
        status.textContent = "Copied. Paste over the same lines in chip/config.js.";
      } catch {
        status.textContent = "Your browser blocked copying.";
      }
    }
  });

  const open = (show) => {
    form.hidden = !show;
    toggle.setAttribute("aria-expanded", String(show));
    toggle.textContent = show ? "Close" : "Settings";
  };
  toggle.addEventListener("click", () => open(form.hidden));
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || form.hidden) return;
    open(false);
    toggle.focus();
  });

  hero.onCountChange = (count) => {
    field("particleCount").value = count;
    showValue("particleCount", count);
  };

  fill();
  toggle.hidden = false;
  return { report };
}
