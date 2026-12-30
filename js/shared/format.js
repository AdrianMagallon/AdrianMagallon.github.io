// Small text helpers. Everything in js/shared/ is used both by the pages in
// the browser and by scripts/build.mjs, so it can't touch the page or files.

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Fixed to UTC so the date doesn't depend on where the code runs.
export function formatDate(iso) {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC"
  });
}

export function catalogNumber(index) {
  return `PN-${String(index + 1).padStart(3, "0")}`;
}

export function projectPath(repoName) {
  return `projects/${encodeURIComponent(repoName)}/`;
}
