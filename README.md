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
- The same script updates the `?v=` tags on the site's styles and scripts. The tag changes whenever those files do, so browsers don't mix old saved files with new ones.
- `.github/workflows/build-site.yml` runs the script on every push to `main` and once a day, and commits the result.
- In the browser, `js/catalog.js` then refreshes the list live, so a brand-new repo shows up straight away. `project.html` shows that repo until the next build gives it a page.
- The browser and the build share the code in `js/shared/`, so a card or project page looks the same whichever one made it.

A project is marked Archived if it's archived on GitHub or hasn't had a push in a year. Otherwise it's Active.

## Editing

| To change | Edit |
|---|---|
| Page title, intro text | `index.html` |
| Name on the first screen | `index.html` and `text` in `chip/config.js` |
| Particle chip: shape, colors, speed | `chip/config.js` |
| GitHub username, hidden repos, footer links | `js/config.js` |
| Project cards, project pages, footer layout | `js/shared/render.js` |
| Which repos show up, the Active/Archived rule | `js/shared/repos.js` |
| Titles and search details on project pages | `scripts/project-template.html` |
| Styling | `css/style.css` for the site, `chip/hero.css` for the first screen |

Don't edit these by hand, because the next build replaces them:

- anything between the `BUILD` markers in `index.html` and `project.html`
- anything under `projects/`
- `sitemap.xml`
- the `?v=` tags

To run the build yourself (needs Node 18 or newer, no packages):

```
node scripts/build.mjs
```

| File | What it does |
|---|---|
| `scripts/build.mjs` | Runs the steps and writes the files |
| `scripts/github.mjs` | Gets the repos from GitHub |
| `scripts/pages.mjs` | Makes the project pages and sitemap |
| `scripts/version.mjs` | Updates the `?v=` tags |

If you add a script that another script imports, list it in the `importmap` of each page that uses it, so it gets a `?v=` tag too.

## Particle chip

The chip also has its own page at [/chip/](https://adrianmagallon.com/chip/), with a Settings button for trying out changes live. To keep a change, click "Copy settings" and paste the result over the same lines in `chip/config.js`. That updates the homepage too.

It can build other shapes: a lotus, sphere, cube, tree, wave, your own text, an SVG or PNG, or a `.glb` 3D model.

| File | What it does |
|---|---|
| `chip/hero.js` | Connects the parts below and draws each frame |
| `chip/simulation.js` | Particle physics, run on the graphics card |
| `chip/shaders.js` | How each particle looks |
| `chip/view.js` | Camera distance, parallax and sway |
| `chip/pointer.js` | Mouse and touch |
| `chip/title.js` | Your name in front of the particles |
| `chip/motion.js` | Reduce Motion and the "Play motion" button |
| `chip/quality.js` | Fewer particles on slow devices |
| `chip/shapes.js` | The shapes; the notes at the top explain how to add one |
| `chip/panel.js` | The settings panel on `/chip/` |
| `js/home-hero.js` | Starts the chip on the homepage |

- **Slow devices** draw fewer particles automatically.
- **Reduce Motion:** if a visitor has this on in their device settings, the chip stays still and a "Play motion" button appears.
- **No WebGL 2:** the name still shows, without the particles.

## Credits

The 3D drawing uses [three.js](https://threejs.org/) (MIT license), included in `vendor/three/`.
