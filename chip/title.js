// The words in front of the particles: what they say, how large they are,
// and where they sit, so the particles behind them can be dimmed.

export class Title {
  constructor(heading, container) {
    this.heading = heading;
    this.container = container;
  }

  setText(text) {
    const words = text.split(/\s+/).filter(Boolean);
    this.heading.replaceChildren(...words.flatMap((word, i) => {
      const span = document.createElement("span");
      span.textContent = word;
      return i ? [" ", span] : [span];
    }));
  }

  // Fits the words to the screen, then writes their centre and half size, in
  // real pixels from the bottom left, into `box` (a Vector4).
  layout(box, pixelRatio) {
    const words = [...this.heading.children];
    // One line on wide screens, one word per line on narrow ones.
    const { width, height, left, top } = this.container.getBoundingClientRect();
    const stacked = width < height;
    for (const word of words) word.style.display = stacked ? "block" : "";
    const longest = stacked
      ? Math.max(1, ...words.map((word) => word.textContent.length))
      : this.heading.textContent.length;
    this.heading.style.setProperty("--chars", Math.max(longest, 4));

    const text = this.heading.getBoundingClientRect();
    box.set(
      (text.left - left + text.width / 2) * pixelRatio,
      (height - (text.top - top) - text.height / 2) * pixelRatio,
      words.length ? (text.width / 2) * pixelRatio : -1e6,
      words.length ? (text.height / 2) * 0.8 * pixelRatio : -1e6
    );
  }
}
