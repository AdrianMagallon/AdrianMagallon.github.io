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

import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { CONFIG as config } from "../js/config.js";
import { projectPath } from "../js/shared/format.js";
import { renderCard, renderFooter } from "../js/shared/render.js";
import { fetchRepos, fetchDetail } from "./github.mjs";
import { renderProjectPage, renderSitemap, replaceBlock } from "./pages.mjs";
import { assetVersion, stampVersion } from "./version.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function main() {
  if (!config.siteUrl) throw new Error("js/config.js needs a siteUrl (e.g. https://example.com)");

  const repos = await fetchRepos(config);
  console.log(`Found ${repos.length} project(s): ${repos.map((r) => r.name).join(", ")}`);

  // Fetch everything before touching any file, so a failure half way
  // through leaves the site exactly as it was.
  const details = await Promise.all(repos.map((r) => fetchDetail(config.githubUsername, r)));
  const template = await readFile(path.join(ROOT, "scripts/project-template.html"), "utf8");
  const pages = repos.map((repo, i) => renderProjectPage(template, config, repo, details[i]));

  const cards = repos.length
    ? repos.map((repo, i) => renderCard(repo, i, projectPath(repo.name))).join("\n")
    : `    <p class="state-msg">No projects yet.</p>`;
  const version = await assetVersion(ROOT);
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
