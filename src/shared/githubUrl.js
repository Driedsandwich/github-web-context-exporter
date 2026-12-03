const SUPPORTED_PAGE_PATTERN = /^\/([^/]+)\/([^/]+)\/(issues|pull)\/(\d+)\/?$/;
const OWNER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;
const CANONICAL_PAGE_PATTERN = /^https:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9_-]{0,99})\/([A-Za-z0-9._-]{1,100})\/(issues|pull)\/[0-9]+$/;

export function isGitHubOwnerName(value) {
  return typeof value === "string" && OWNER_PATTERN.test(value);
}

export function isGitHubRepoName(value) {
  return typeof value === "string"
    && REPO_PATTERN.test(value)
    && value !== "."
    && value !== "..";
}

export function isCanonicalGitHubPageUrl(value) {
  if (typeof value !== "string") {
    return false;
  }

  const match = value.match(CANONICAL_PAGE_PATTERN);

  return Boolean(match) && match[2] !== "." && match[2] !== "..";
}

export function classifyGitHubUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);

    if (url.hostname !== "github.com") {
      return { supported: false, reason: "Not a github.com page." };
    }

    const match = url.pathname.match(SUPPORTED_PAGE_PATTERN);

    if (!match) {
      return {
        supported: false,
        reason: "Open a GitHub Issue or Pull Request conversation page."
      };
    }

    const [, owner, repo, kind, number] = match;

    if (!isGitHubOwnerName(owner) || !isGitHubRepoName(repo)) {
      return {
        supported: false,
        reason: "Open a GitHub Issue or Pull Request conversation page."
      };
    }

    return {
      supported: true,
      owner,
      repo,
      kind: kind === "pull" ? "pull request" : "issue",
      number
    };
  } catch {
    return { supported: false, reason: "Could not read the current page URL." };
  }
}
