// Which repos count as projects, and whether each one is still active.

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

// `get(path)` asks the GitHub API for something and throws if it can't.
// `getOptional(path, fallback)` returns the fallback for a missing repo. The
// caller supplies both, because the browser and the build handle errors
// differently.
export async function listRepos({ get, getOptional }, config) {
  const user = config.githubUsername;
  const allow = config.repoAllowlist || [];
  const block = config.repoBlocklist || [];

  if (allow.length > 0) {
    const repos = await Promise.all(
      allow.map((name) => getOptional(`/repos/${user}/${name}`, null))
    );
    return repos.filter(Boolean);
  }

  let all = [];
  for (let page = 1; ; page++) {
    const batch = await get(`/users/${user}/repos?per_page=100&page=${page}&sort=updated`);
    all = all.concat(batch);
    if (batch.length < 100) break;
  }
  return all.filter((repo) => !repo.fork && !block.includes(repo.name));
}

// Archived on GitHub, or a year without a push.
export function repoStatus(repo) {
  const quiet = Date.now() - new Date(repo.pushed_at).getTime() >= YEAR_MS;
  return repo.archived || quiet ? "Archived" : "Active";
}
