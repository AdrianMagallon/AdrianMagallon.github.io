# adrianmagallon.com

Source for [adrianmagallon.com](https://adrianmagallon.com/), Adrian Magallon's project portfolio. It's a plain HTML/CSS/JS site hosted on GitHub Pages.

The homepage opens on a microchip made of 250,000 particles that scatter when you move, drag or tap, then snap back into shape. Below it are a short intro and a card for each project.

## Preview it on your computer

```
python3 -m http.server
```

Run that in this folder and open `http://localhost:8000`. Opening the HTML files directly won't work, because browsers block script modules there.

## How it works

The project list comes from the public repos on [github.com/AdrianMagallon](https://github.com/AdrianMagallon).

- `scripts/build.mjs` asks GitHub for those repos and writes them into the site as real HTML: the cards in `index.html`, one page per project under `projects/`, and `sitemap.xml`. That's what lets search engines read the site without running any JavaScript.
- The same script updates the `?v=` tags on the styles and scripts in `index.html` and `chip/index.html`. The tag changes whenever those files do, so browsers don't mix old saved files with new ones.
- `.github/workflows/build-site.yml` runs the script on every push to `main` and once a day, and commits the result.
- In the browser, `js/catalog.js` then refreshes the list live, so a brand-new repo shows up straight away.

## Editing

| To change | Edit |
|---|---|
| Page title, intro text | `index.html` |
| Name on the first screen | `index.html` and `text` in `chip/config.js` |
| Particle chip: shape, colors, speed | `chip/config.js` |
| GitHub username, hidden repos, footer links | `js/config.js` |
| Layout of the project pages | `scripts/project-template.html` |
| Styling | `css/style.css` for the site, `chip/hero.css` for the first screen |

Don't edit these by hand, because the next build replaces them:

- the cards and footer between the `BUILD` markers in `index.html`
- anything under `projects/`
- `sitemap.xml`
- the `?v=` tags

To run the build yourself (needs Node 18 or newer, no packages):

```
node scripts/build.mjs
```

## Particle chip

The chip also has its own page at [/chip/](https://adrianmagallon.com/chip/), with a Settings button for trying out changes live. To keep a change, click "Copy settings" and paste the result over the same lines in `chip/config.js`. That updates the homepage too.

It can build other shapes: a lotus, sphere, cube, tree, wave, your own text, an SVG or PNG, or a `.glb` 3D model.

| File | What it does |
|---|---|
| `chip/hero.js` | Camera, mouse and touch input, drawing |
| `chip/simulation.js` | Particle physics, run on the graphics card |
| `chip/shapes.js` | The shapes; the notes at the top explain how to add one |
| `chip/panel.js` | The settings panel on `/chip/` |
| `js/home-hero.js` | Starts the chip on the homepage |

- **Slow devices** draw fewer particles automatically.
- **Reduce Motion:** if a visitor has this on in their device settings, the chip stays still and a "Play motion" button appears.
- **No WebGL 2:** the name still shows, without the particles.

## Credits

The 3D drawing uses [three.js](https://threejs.org/) (MIT license), included in `vendor/three/`.
