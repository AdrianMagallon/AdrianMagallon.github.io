// The HTML for project cards, project spec sheets and the footer.

import { escapeHtml, formatDate, catalogNumber } from "./format.js";
import { repoStatus } from "./repos.js";

function renderStamp(repo) {
  const status = repoStatus(repo);
  return `<span class="stamp${status === "Archived" ? " archived" : ""}">${status}</span>`;
}

export function renderCard(repo, index, href) {
  const tags = [
    repo.language ? `<span class="tag">${escapeHtml(repo.language)}</span>` : "",
    repo.stargazers_count > 0 ? `<span class="tag">★ ${repo.stargazers_count}</span>` : ""
  ].filter(Boolean).join("\n        ");

  return `    <a class="card" href="${escapeHtml(href)}" data-repo="${escapeHtml(repo.name)}">
      <div class="card-top">
        <span class="card-num mono">${catalogNumber(index)}</span>
        ${renderStamp(repo)}
      </div>
      <h2>${escapeHtml(repo.name)}</h2>
      <p class="desc">${escapeHtml(repo.description || "No description provided.")}</p>
      <div class="tags">
        ${tags}
      </div>
      <div class="card-foot">
        <span>Updated ${formatDate(repo.pushed_at)}</span>
        <span>View spec →</span>
      </div>
    </a>`;
}

function renderFileRow(file) {
  return `
          <div class="file-row">
            <span>${escapeHtml(file.name)}</span>
            <span>
              <span class="file-type">${(file.size / 1024).toFixed(1)} KB</span>
              &nbsp;·&nbsp;
              <a href="${escapeHtml(file.download_url)}" download>Download</a>
            </span>
          </div>`;
}

// `readmeHtml` is written in as it is; empty means the repo has no README.
export function renderSheet(repo, { languages, contents, readmeHtml }) {
  const stack = Object.keys(languages).join(", ") || "Not detected";
  const files = (contents || []).filter((file) => file.type === "file").map(renderFileRow).join("");
  const repoUrl = escapeHtml(repo.html_url);
  const zipUrl = escapeHtml(`${repo.html_url}/archive/refs/heads/${repo.default_branch}.zip`);
  const demo = repo.homepage
    ? `<a class="btn" href="${escapeHtml(repo.homepage)}" target="_blank" rel="noopener">Live demo</a>`
    : "";

  return `    <div class="sheet">
      <div class="sheet-head">
        <div>
          <span class="card-num mono">SPEC SHEET</span>
          <h1>${escapeHtml(repo.name)}</h1>
        </div>
        ${renderStamp(repo)}
      </div>

      <table class="facts">
        <tr><td>Description</td><td>${escapeHtml(repo.description || "—")}</td></tr>
        <tr><td>Primary language</td><td>${escapeHtml(repo.language || "—")}</td></tr>
        <tr><td>Full stack</td><td>${escapeHtml(stack)}</td></tr>
        <tr><td>Created</td><td>${formatDate(repo.created_at)}</td></tr>
        <tr><td>Last updated</td><td>${formatDate(repo.pushed_at)}</td></tr>
        <tr><td>Stars</td><td>${repo.stargazers_count}</td></tr>
        <tr><td>License</td><td>${repo.license ? escapeHtml(repo.license.name) : "None specified"}</td></tr>
      </table>

      <div class="cta-row">
        <a class="btn primary" href="${repoUrl}" target="_blank" rel="noopener">View on GitHub</a>
        <a class="btn" href="${zipUrl}">Download ZIP</a>
        ${demo}
      </div>

      <div class="readme">${readmeHtml || "<p><em>No README found in this repo.</em></p>"}</div>

      <div class="manifest">
        <h3>File manifest (repo root)</h3>${files || "<p>No files found at repo root.</p>"}
      </div>
    </div>`;
}

// The email link isn't included: js/footer.js adds it in the browser.
export function renderFooter(config) {
  const link = (url, label) => url
    ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`
    : "";
  return `<span>© ${new Date().getUTCFullYear()} ${escapeHtml(config.ownerName)}</span>${link(config.links?.github, "GitHub")}${link(config.links?.linkedin, "LinkedIn")}`;
}
