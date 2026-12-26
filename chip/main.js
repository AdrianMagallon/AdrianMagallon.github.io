// Starts the hero and its settings panel on /chip/.

import { CONFIG } from "./config.js";
import { createHero } from "./hero.js";
import { createPanel } from "./panel.js";

export const hero = createHero(document.getElementById("hero"), CONFIG);
if (hero) {
  const panel = createPanel(hero);
  hero.start().catch((error) => {
    console.error(error);
    panel.report(error);
  });
}
