// Builds the parts of the site that search engines need to be able to read
// without running JavaScript:
//
//   index.html                  project cards written into the page
//   projects/<repo>/index.html  one real page per project
//   sitemap.xml                 list of every page, for Google
//
// It also writes the footer into project.html and refreshes the ?v= tags in
// every page, so that browsers don't mix files saved from an earlier visit
// with new ones.
//
// Run it with:  node scripts/build.mjs
// It needs no packages, only Node 18 or newer. The GitHub Action in
// .github/workflows/build-site.yml runs it on every push and once a day.
//
// Settings (username, which repos to show, your name) come from js/config.js,
// the same file the browser uses.

import { readFile, writeFile, mkdir, rm, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { CONFIG as config } from "../js/config.js";
import { escapeHtml, projectPath } from "../js/shared/format.js";
import { listRepos } from "../js/shared/repos.js";
import { renderCard, renderSheet, renderFooter } from "../js/shared/render.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GH_API = "https://api.github.com";

// ---------- small helpers ----------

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

// ---------- data ----------

async function fetchDetail(user, repo) {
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

// GitHub's README HTML is written for github.com. Two things need fixing
// before it works on this site:
//   - every heading comes with a little "permalink" icon link; drop those
//   - links and images that point at files in the repo ("LICENSE",
//     "./Hardware/Schematic.pdf") are relative, so they'd point at pages
//     that don't exist here; send them to GitHub instead
function cleanReadme(html, repo) {
  const blobBase = `${repo.html_url}/blob/${repo.default_branch}/`;
  const rawBase = `${repo.html_url}/raw/${repo.default_branch}/`;

  const isRelative = (url) => !/^([a-z][a-z0-9+.-]*:|\/\/|#|\/)/i.test(url);
  const strip = (url) => url.replace(/^\.\//, "");

  return html
    .replace(/<a\b[^>]*\bclass="anchor"[^>]*>[\s\S]*?<\/a>/g, "")
    .replace(/\bhref="([^"]*)"/g, (m, url) =>
      isRelative(url) ? `href="${blobBase}${strip(url)}"` : m
    )
    .replace(/\bsrc="([^"]*)"/g, (m, url) =>
      isRelative(url) ? `src="${rawBase}${strip(url)}"` : m
    );
}

// ---------- rendering ----------

function renderProjectPage(template, config, repo, detail) {
  const siteUrl = config.siteUrl.replace(/\/$/, "");
  const pageUrl = `${siteUrl}/${projectPath(repo.name)}`;
  const description = (repo.description || `${repo.name} — a project by ${config.ownerName}.`).trim();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareSourceCode",
    name: repo.name,
    description,
    url: pageUrl,
    codeRepository: repo.html_url,
    programmingLanguage: repo.language || undefined,
    dateModified: repo.pushed_at,
    author: { "@type": "Person", name: config.ownerName, url: `${siteUrl}/` }
  };

  const values = {
    TITLE: escapeHtml(`${repo.name} — ${config.ownerName}`),
    DESCRIPTION: escapeHtml(description),
    CANONICAL: escapeHtml(pageUrl),
    // "<" is escaped so nothing in a description can close the script tag.
    JSON_LD: JSON.stringify(jsonLd, null, 2).replace(/</g, "\\u003c"),
    SHEET: renderSheet(repo, {
      ...detail,
      readmeHtml: detail.readmeHtml && cleanReadme(detail.readmeHtml, repo)
    }),
    FOOTER: renderFooter(config)
  };

  return template.replace(/\{\{([A-Z_]+)\}\}/g, (m, key) => {
    if (!(key in values)) throw new Error(`Unknown placeholder ${m} in project template`);
    return values[key];
  });
}

// Swaps out whatever sits between <!-- BUILD:name:start --> and
// <!-- BUILD:name:end --> in a page, leaving the rest of the file alone.
function replaceBlock(html, name, content) {
  const re = new RegExp(`(<!-- BUILD:${name}:start -->)[\\s\\S]*?(<!-- BUILD:${name}:end -->)`);
  if (!re.test(html)) throw new Error(`A page is missing the BUILD:${name} markers`);
  return html.replace(re, (m, start, end) => `${start}\n${content}\n    ${end}`);
}

function renderSitemap(config, repos) {
  const siteUrl = config.siteUrl.replace(/\/$/, "");
  const newest = repos.map((r) => r.pushed_at).sort().pop();
  const entries = [
    { loc: `${siteUrl}/`, lastmod: newest },
    ...repos.map((r) => ({ loc: `${siteUrl}/${projectPath(r.name)}`, lastmod: r.pushed_at }))
  ];
  const urls = entries
    .map((e) => `  <url>\n    <loc>${escapeHtml(e.loc)}</loc>${e.lastmod ? `\n    <lastmod>${e.lastmod.slice(0, 10)}</lastmod>` : ""}\n  </url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

// A short code that changes whenever any of the tagged files does.
async function assetVersion() {
  const listed = await Promise.all(["css", "js", "js/shared", "chip"].map(async (dir) =>
    (await readdir(path.join(ROOT, dir))).filter((f) => /\.(js|css)$/.test(f)).map((f) => `${dir}/${f}`)
  ));
  const hash = createHash("sha256");
  for (const file of listed.flat().sort()) {
    hash.update(await readFile(path.join(ROOT, file)));
  }
  return hash.digest("hex").slice(0, 8);
}

function stampVersion(html, version) {
  return html.replace(/\?v=[0-9a-f]{8}/g, `?v=${version}`);
}

// ---------- main ----------

async function main() {
  if (!config.siteUrl) throw new Error("js/config.js needs a siteUrl (e.g. https://example.com)");

  const repos = await listRepos({ get: gh, getOptional: ghOptional }, config);
  console.log(`Found ${repos.length} project(s): ${repos.map((r) => r.name).join(", ")}`);

  // Fetch everything before touching any file, so a failure half way
  // through leaves the site exactly as it was.
  const details = await Promise.all(repos.map((r) => fetchDetail(config.githubUsername, r)));
  const template = await readFile(path.join(ROOT, "scripts/project-template.html"), "utf8");
  const pages = repos.map((repo, i) => renderProjectPage(template, config, repo, details[i]));

  const cards = repos.length
    ? repos.map((repo, i) => renderCard(repo, i, projectPath(repo.name))).join("\n")
    : `    <p class="state-msg">No projects yet.</p>`;
  const version = await assetVersion();
  const page = async (file) => stampVersion(await readFile(path.join(ROOT, file), "utf8"), version);
  const footer = `    ${renderFooter(config)}`;
  const output = {
    "index.html": replaceBlock(replaceBlock(await page("index.html"), "projects", cards), "footer", footer),
    "project.html": replaceBlock(await page("project.html"), "footer", footer),
    "chip/index.html": await page("chip/index.html"),
    "sitemap.xml": renderSitemap(config, repos)
  };

  await rm(path.join(ROOT, "projects"), { recursive: true, force: true });
  for (let i = 0; i < repos.length; i++) {
    const dir = path.join(ROOT, "projects", repos[i].name);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "index.html"), stampVersion(pages[i], version));
  }
  for (const [file, content] of Object.entries(output)) {
    await writeFile(path.join(ROOT, file), content);
  }

  console.log("Wrote the site's pages, sitemap.xml and one page per project.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
