// index.html already contains the project cards (scripts/build.mjs writes
// them in), so the page is complete without this file. All this does is
// swap in a fresh list from GitHub, so a repo you made five minutes ago
// shows up before the next build runs.

import { CONFIG } from "./config.js";
import { fetchRepos } from "./github-api.js";
import { escapeHtml, projectPath } from "./shared/format.js";
import { renderCard } from "./shared/render.js";

async function showCatalog() {
  const grid = document.getElementById("catalog-grid");

  // Projects that already have a real page under projects/<name>/.
  const built = new Set(
    Array.from(grid.querySelectorAll("[data-repo]")).map((el) => el.dataset.repo)
  );
  const hasBuiltCards = built.size > 0;

  if (!hasBuiltCards) {
    grid.innerHTML = `<p class="state-msg">Loading portfolio from GitHub…</p>`;
  }

  // Link to the project's own page when the build has made one. A brand-new
  // repo doesn't have one yet, so it falls back to the page that loads its
  // details live.
  const pageFor = (repo) => built.has(repo.name)
    ? projectPath(repo.name)
    : `project.html?repo=${encodeURIComponent(repo.name)}`;

  try {
    const repos = await fetchRepos(CONFIG);

    if (repos.length === 0) {
      if (!hasBuiltCards) {
        grid.innerHTML = `<p class="state-msg">No repos found. Check the username in js/config.js.</p>`;
      }
      return;
    }

    grid.innerHTML = repos.map((repo, i) => renderCard(repo, i, pageFor(repo))).join("\n");
  } catch (err) {
    console.error(err);
    // The cards written into the page are still good — only show an
    // error if there was nothing there to begin with.
    if (!hasBuiltCards) {
      grid.innerHTML = `<p class="state-msg error">Couldn't load repos (${escapeHtml(
        err.message
      )}). Double-check your GitHub username in js/config.js, or you may have hit the API rate limit — try again in a bit.</p>`;
    }
  }
}

showCatalog();
