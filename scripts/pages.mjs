// Turns repo data into finished pages. The parts that the browser also draws
// (cards, spec sheets, footer) come from js/shared/render.js.

import { escapeHtml, projectPath } from "../js/shared/format.js";
import { renderSheet, renderFooter } from "../js/shared/render.js";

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

export function renderProjectPage(template, config, repo, detail) {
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
export function replaceBlock(html, name, content) {
  const re = new RegExp(`(<!-- BUILD:${name}:start -->)[\\s\\S]*?(<!-- BUILD:${name}:end -->)`);
  if (!re.test(html)) throw new Error(`A page is missing the BUILD:${name} markers`);
  return html.replace(re, (m, start, end) => `${start}\n${content}\n    ${end}`);
}

export function renderSitemap(config, repos) {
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
