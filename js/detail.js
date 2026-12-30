// Fills in project.html, which shows a project live from GitHub until the
// build has made a page for it.

import { CONFIG } from "./config.js";
import { fetchRepoDetail } from "./github-api.js";
import { escapeHtml } from "./shared/format.js";
import { renderSheet } from "./shared/render.js";

// The Markdown library comes from another site, so it can be missing.
function readmeToHtml(readme) {
  if (!readme) return null;
  return window.marked ? window.marked.parse(readme) : `<pre>${escapeHtml(readme)}</pre>`;
}

async function showDetail() {
  const repoName = new URLSearchParams(window.location.search).get("repo");
  const root = document.getElementById("sheet-root");

  if (!repoName) {
    root.innerHTML = `<p class="state-msg error">No project specified.</p>`;
    return;
  }

  root.innerHTML = `<p class="state-msg">Pulling spec sheet…</p>`;

  try {
    const { repo, languages, contents, readme } = await fetchRepoDetail(
      CONFIG.githubUsername,
      repoName
    );
    document.title = `${repo.name} — Spec Sheet`;
    root.innerHTML = renderSheet(repo, { languages, contents, readmeHtml: readmeToHtml(readme) });
  } catch (err) {
    console.error(err);
    root.innerHTML = `<p class="state-msg error">Couldn't load this project (${escapeHtml(
      err.message
    )}).</p>`;
  }
}

showDetail();
