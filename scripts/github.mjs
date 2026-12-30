// Asks the GitHub API for repos during the build. Uses GITHUB_TOKEN when the
// GitHub Action provides one, which raises the rate limit.

import { listRepos } from "../js/shared/repos.js";

const GH_API = "https://api.github.com";

async function gh(apiPath, accept = "application/vnd.github+json") {
  const headers = { Accept: accept, "User-Agent": "portfolio-site-build" };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  const res = await fetch(`${GH_API}${apiPath}`, { headers });
  if (!res.ok) {
    const err = new Error(`GitHub API error ${res.status} for ${apiPath}`);
    err.status = res.status;
    throw err;
  }
  return accept.includes("html") ? res.text() : res.json();
}

// Returns `fallback` only when GitHub says the thing doesn't exist (a repo
// with no README, say). Any other failure stops the build, so a rate limit
// or outage can never overwrite good pages with empty ones.
async function ghOptional(apiPath, fallback, accept) {
  try {
    return await gh(apiPath, accept);
  } catch (err) {
    if (err.status === 404) return fallback;
    throw err;
  }
}

export function fetchRepos(config) {
  return listRepos({ get: gh, getOptional: ghOptional }, config);
}

export async function fetchDetail(user, repo) {
  const base = `/repos/${user}/${repo.name}`;
  const [languages, contents, readmeHtml] = await Promise.all([
    ghOptional(`${base}/languages`, {}),
    ghOptional(`${base}/contents`, []),
    // Ask GitHub for the README already turned into HTML, so the build
    // doesn't need a Markdown library.
    ghOptional(`${base}/readme`, null, "application/vnd.github.html")
  ]);
  return { languages, contents, readmeHtml };
}
