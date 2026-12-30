// Whether the animation may run. With "reduce motion" on, the shape stands
// still until the visitor presses the "Play motion" button. The choice lasts
// until the tab is closed.

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

export class Motion {
  constructor(button) {
    this.button = button;
    this.allowed = false;
  }

  get still() {
    return reducedMotion.matches && !this.allowed;
  }

  // Calls `onChange` whenever `still` may have changed.
  listen(onChange) {
    const update = () => {
      this.button.hidden = !reducedMotion.matches;
      this.button.textContent = this.allowed ? "Pause motion" : "Play motion";
      onChange();
    };
    try { this.allowed = sessionStorage.getItem("play-motion") === "yes"; } catch { /* storage is off */ }
    this.button.addEventListener("click", () => {
      this.allowed = !this.allowed;
      try { sessionStorage.setItem("play-motion", this.allowed ? "yes" : "no"); } catch { /* storage is off */ }
      update();
    });
    reducedMotion.addEventListener("change", update);
    update();
  }
}
