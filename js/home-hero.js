// Starts the particle hero at the top of the homepage. Its settings are in
// chip/config.js. It loads after everything else, and if anything goes wrong
// the name simply stays on its dark background.

export let hero = null;

async function start() {
  const [{ CONFIG }, { createHero }] = await Promise.all([
    import("../chip/config.js"),
    import("../chip/hero.js")
  ]);
  hero = createHero(document.getElementById("hero"), CONFIG);
  await hero?.start();
}

const begin = () => start().catch((error) => console.error("The particle hero didn't start.", error));
if (document.readyState === "complete") begin();
else window.addEventListener("load", begin, { once: true });
