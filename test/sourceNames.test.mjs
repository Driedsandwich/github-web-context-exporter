import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

// Tests for the GitHub owner/repo name allowlist and validated Source fields.
// Naming: every test name starts with T1..T5. A trailing "[baseline-pass]" marks a test
// that must also pass against the current (pre-fix) implementation, because it only
// exercises valid input or the test's own oracle.

// Modules are loaded as namespace objects so a missing export fails each test on its own.
const githubUrl = await import("../src/shared/githubUrl.js").catch((error) => ({ __loadError: error }));
const markdownModule = await import("../src/markdown/formatMarkdown.js").catch((error) => ({ __loadError: error }));
const extractorModule = await import("../src/extractor/pageMetadata.js").catch((error) => ({ __loadError: error }));

function need(namespace, name) {
  assert.equal(typeof namespace[name], "function", `missing export: ${name}`);
  return namespace[name];
}

const REJECT_REASON = "Open a GitHub Issue or Pull Request conversation page.";
const EXPORTED_AT = "2026-07-02T00:00:00.000Z";
const DEFAULT_EXPORTER = "GitHub Web Context Exporter";
const bp = (flag) => (flag ? " [baseline-pass]" : "");

// ---------------------------------------------------------------------------
// Sample tables (shared by T1, T2, T3, T4, T5)
// ---------------------------------------------------------------------------

// Names and codepoints are used as labels so that test names never carry the raw character.
const OWNER_NAMED = [
  { label: "plain name", value: "octo-org", ok: true },
  { label: "single letter", value: "a", ok: true },
  { label: "single digit", value: "7", ok: true },
  { label: "digit first", value: "9lives", ok: true },
  { label: "underscore inside", value: "a_b", ok: true },
  { label: "hyphen inside", value: "a-b", ok: true },
  { label: "mixed case with hyphen and underscore", value: "Octo-Org_1", ok: true },
  { label: "length 100", value: "a".repeat(100), ok: true },
  { label: "length 101", value: "a".repeat(101), ok: false },
  { label: "empty", value: "", ok: false },
  { label: "leading hyphen", value: "-octo", ok: false },
  { label: "leading underscore", value: "_octo", ok: false },
  { label: "dot inside", value: "a.b", ok: false },
  { label: "leading dot name", value: ".github", ok: false },
  { label: "single dot", value: ".", ok: false },
  { label: "double dot", value: "..", ok: false },
  { label: "percent-encoded byte inside", value: "a%5Bb", ok: false },
  { label: "percent-encoded byte alone", value: "%5B", ok: false },
  { label: "percent-encoded dot", value: "%2E", ok: false }
];

const REPO_NAMED = [
  { label: "plain name", value: "example", ok: true },
  { label: "leading dot name", value: ".github", ok: true },
  { label: "underscore inside", value: "my_repo", ok: true },
  { label: "dot suffix", value: "repo.js", ok: true },
  { label: "mixed separators", value: "a-b.c_d", ok: true },
  { label: "leading hyphen", value: "-dash-first", ok: true },
  { label: "digits only", value: "123", ok: true },
  { label: "single letter", value: "a", ok: true },
  { label: "dot inside", value: "a.b", ok: true },
  { label: "leading underscore", value: "_x", ok: true },
  { label: "three dots", value: "...", ok: true },
  { label: "length 100", value: "a".repeat(100), ok: true },
  { label: "length 100 with dots", value: ".".repeat(3) + "a".repeat(97), ok: true },
  { label: "length 101", value: "a".repeat(101), ok: false },
  { label: "empty", value: "", ok: false },
  { label: "single dot", value: ".", ok: false },
  { label: "double dot", value: "..", ok: false },
  { label: "percent-encoded dot", value: "%2E", ok: false },
  { label: "percent-encoded double dot upper", value: "%2E%2E", ok: false },
  { label: "percent-encoded double dot lower", value: "%2e%2e", ok: false },
  { label: "percent-encoded byte inside", value: "a%5Bb", ok: false },
  { label: "percent-encoded byte alone", value: "%5B", ok: false }
];

// Characters that are forbidden in BOTH owner and repo names.
// noUrl: the WHATWG URL parser strips these, so classifyGitHubUrl cannot see them.
const FORBIDDEN = [
  { name: "left square bracket", ch: "[" },
  { name: "right square bracket", ch: "]" },
  { name: "left parenthesis", ch: "(" },
  { name: "right parenthesis", ch: ")" },
  { name: "exclamation mark", ch: "!" },
  { name: "ampersand", ch: "&" },
  { name: "semicolon", ch: ";" },
  { name: "less-than sign", ch: "<" },
  { name: "greater-than sign", ch: ">" },
  { name: "asterisk", ch: "*" },
  { name: "backtick", ch: "`" },
  { name: "percent sign", ch: "%" },
  { name: "tilde", ch: "~" },
  { name: "apostrophe", ch: "'" },
  { name: "quotation mark", ch: "\"" },
  { name: "colon", ch: ":" },
  { name: "at sign", ch: "@" },
  { name: "plus sign", ch: "+" },
  { name: "equals sign", ch: "=" },
  { name: "comma", ch: "," },
  { name: "dollar sign", ch: "$" },
  { name: "vertical bar", ch: "|" },
  { name: "number sign", ch: "#" },
  { name: "question mark", ch: "?" },
  { name: "slash", ch: "/" },
  { name: "backslash", ch: "\\" },
  { name: "left curly brace", ch: "{" },
  { name: "right curly brace", ch: "}" },
  { name: "caret", ch: "^" },
  { name: "space", ch: " " },
  { name: "no-break space U+00A0", ch: " " },
  { name: "zero-width space U+200B", ch: "​" },
  { name: "tab", ch: "\t", noUrl: true },
  { name: "line feed", ch: "\n", noUrl: true },
  { name: "carriage return", ch: "\r", noUrl: true },
  { name: "latin small e with acute U+00E9", ch: "é" },
  { name: "fullwidth latin capital A U+FF21", ch: "Ａ" },
  { name: "latin small long s U+017F", ch: "ſ" },
  { name: "kelvin sign U+212A", ch: "K" },
  { name: "fullwidth digit zero U+FF10", ch: "０" },
  { name: "arabic-indic digit three U+0663", ch: "٣" }
];

// Only owner forbids the dot (repo allows it).
const OWNER_ONLY_FORBIDDEN = [{ name: "dot", ch: "." }];

const ownerCharSamples = [...FORBIDDEN, ...OWNER_ONLY_FORBIDDEN].map((entry) => ({
  label: `forbidden ${entry.name} inside`,
  value: `a${entry.ch}b`,
  ok: false,
  noUrl: entry.noUrl === true
}));
const repoCharSamples = FORBIDDEN.map((entry) => ({
  label: `forbidden ${entry.name} inside`,
  value: `a${entry.ch}b`,
  ok: false,
  noUrl: entry.noUrl === true
}));

const OWNER_SAMPLES = [...OWNER_NAMED, ...ownerCharSamples];
const REPO_SAMPLES = [...REPO_NAMED, ...repoCharSamples];

// Independent oracles that live in this test file (they do not import src/).
function oracleOwner(value) {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(value);
}

function oracleRepo(value) {
  return typeof value === "string"
    && /^[A-Za-z0-9._-]{1,100}$/.test(value)
    && value !== "."
    && value !== "..";
}

function oracleUrl(value) {
  if (typeof value !== "string") {
    return false;
  }

  const match = value.match(
    /^https:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9_-]{0,99})\/([A-Za-z0-9._-]{1,100})\/(?:issues|pull)\/[0-9]+$/
  );

  return Boolean(match) && match[2] !== "." && match[2] !== "..";
}

// ---------------------------------------------------------------------------
// Helpers: injected function, markdown
// ---------------------------------------------------------------------------

function element(text) {
  return {
    innerText: text,
    textContent: text,
    checkVisibility() {
      return true;
    },
    getClientRects() {
      return [{}];
    }
  };
}

function createDocument(pathname) {
  const bodyElement = element("Visible body");
  const commentElement = element("Visible comment");

  return {
    title: "Synthetic title",
    location: { pathname, href: `https://github.com${pathname}` },
    querySelector(selector) {
      if (selector === "h1") {
        return element("Synthetic heading");
      }

      return null;
    },
    querySelectorAll(selector) {
      if (selector === ".js-issue-body") {
        return [bodyElement];
      }

      return selector.split(", ").includes(".js-comment-body") ? [bodyElement, commentElement] : [];
    }
  };
}

function runAsInjectedFunction(document) {
  const extract = need(extractorModule, "extractVisiblePageMetadata");

  return JSON.parse(JSON.stringify(vm.runInNewContext(
    `(${extract.toString()})()`,
    { document }
  )));
}

function extractFor(pathname) {
  return runAsInjectedFunction(createDocument(pathname));
}

function classify(url) {
  return need(githubUrl, "classifyGitHubUrl")(url);
}

function formatMarkdown(page, url, extra = {}) {
  const format = need(markdownModule, "formatVisibleContextMarkdown");

  return format({
    page,
    metadata: {
      title: "Synthetic title",
      url,
      visibleContentStatus: "unavailable",
      visibleCommentsStatus: "unavailable"
    },
    exportedAt: EXPORTED_AT,
    ...extra
  });
}

function sourceSection(markdown) {
  const lines = markdown.split("\n");
  const start = lines.indexOf("## Source");
  const end = lines.indexOf("## Limitations");

  assert.ok(start >= 0 && end > start, "Source section not found");

  return lines.slice(start + 1, end).filter((line) => line !== "");
}

function sourceValue(markdown, label) {
  const prefix = `- ${label}: `;
  const line = sourceSection(markdown).find((candidate) => candidate.startsWith(prefix));

  assert.ok(line !== undefined, `Source line missing: ${label}`);

  return line.slice(prefix.length);
}

const BASE_PAGE = {
  supported: true,
  owner: "octo-org",
  repo: "example",
  kind: "issue",
  number: "123"
};
const BASE_URL = "https://github.com/octo-org/example/issues/123";

function expectedSection({ repository, number, type, url }) {
  return [
    `- Repository: ${repository}`,
    `- Number: ${number}`,
    `- Type: ${type}`,
    `- URL: ${url}`,
    `- Exported at: ${EXPORTED_AT}`,
    `- Exporter: ${DEFAULT_EXPORTER}`,
    "- Export mode: visible-page-preview"
  ];
}

// "Places" where an owner/repo pair is checked. Each takes (owner, repo) and returns
// true when the pair is accepted, false when it is shown as rejected/Unavailable,
// and the odd value itself when the output is neither (so an assertion fails).
const PLACES = {
  repositoryLine(owner, repo) {
    const value = sourceValue(formatMarkdown({ ...BASE_PAGE, owner, repo, number: "7" }, BASE_URL), "Repository");

    if (value === `${owner}/${repo}`) {
      return true;
    }

    return value === "Unavailable" ? false : value;
  },
  urlLine(owner, repo) {
    const url = `https://github.com/${owner}/${repo}/issues/7`;
    const value = sourceValue(formatMarkdown(BASE_PAGE, url), "URL");

    if (value === url) {
      return true;
    }

    return value === "Unavailable" ? false : value;
  }
};

// ---------------------------------------------------------------------------
// T1 unit: validators
// ---------------------------------------------------------------------------

for (const sample of OWNER_SAMPLES) {
  test(`T1 isGitHubOwnerName ${sample.ok ? "accepts" : "rejects"} owner: ${sample.label}`, () => {
    assert.equal(need(githubUrl, "isGitHubOwnerName")(sample.value), sample.ok);
  });
}

for (const sample of REPO_SAMPLES) {
  test(`T1 isGitHubRepoName ${sample.ok ? "accepts" : "rejects"} repo: ${sample.label}`, () => {
    assert.equal(need(githubUrl, "isGitHubRepoName")(sample.value), sample.ok);
  });
}

for (const entry of [...FORBIDDEN, ...OWNER_ONLY_FORBIDDEN]) {
  const positions = [
    ["alone", entry.ch],
    ["at start", `${entry.ch}a`],
    ["at end", `a${entry.ch}`]
  ];

  for (const [where, value] of positions) {
    test(`T1 isGitHubOwnerName rejects forbidden ${entry.name} ${where}`, () => {
      assert.equal(need(githubUrl, "isGitHubOwnerName")(value), false);
    });
  }
}

for (const entry of FORBIDDEN) {
  const positions = [
    ["alone", entry.ch],
    ["at start", `${entry.ch}a`],
    ["at end", `a${entry.ch}`]
  ];

  for (const [where, value] of positions) {
    test(`T1 isGitHubRepoName rejects forbidden ${entry.name} ${where}`, () => {
      assert.equal(need(githubUrl, "isGitHubRepoName")(value), false);
    });
  }
}

const NON_STRINGS = [
  ["undefined", undefined],
  ["null", null],
  ["number", 123],
  ["boolean", true],
  ["plain object", {}],
  ["array holding a valid name", ["octo-org"]],
  ["String object holding a valid name", new String("octo-org")],
  ["object with a valid toString", { toString: () => "octo-org" }]
];

for (const [label, value] of NON_STRINGS) {
  test(`T1 isGitHubOwnerName rejects non-string: ${label}`, () => {
    assert.equal(need(githubUrl, "isGitHubOwnerName")(value), false);
  });

  test(`T1 isGitHubRepoName rejects non-string: ${label}`, () => {
    assert.equal(need(githubUrl, "isGitHubRepoName")(value), false);
  });
}

test("T1 owner and repo rules differ: a leading dot name is a valid repo and an invalid owner", () => {
  assert.equal(need(githubUrl, "isGitHubRepoName")(".github"), true);
  assert.equal(need(githubUrl, "isGitHubOwnerName")(".github"), false);
});

test("T1 owner and repo rules differ: a leading hyphen is a valid repo and an invalid owner", () => {
  assert.equal(need(githubUrl, "isGitHubRepoName")("-dash-first"), true);
  assert.equal(need(githubUrl, "isGitHubOwnerName")("-dash-first"), false);
});

test("T1 owner and repo rules differ: a leading underscore is a valid repo and an invalid owner", () => {
  assert.equal(need(githubUrl, "isGitHubRepoName")("_x"), true);
  assert.equal(need(githubUrl, "isGitHubOwnerName")("_x"), false);
});

test("T1 owner and repo rules differ: an inner dot is a valid repo and an invalid owner", () => {
  assert.equal(need(githubUrl, "isGitHubRepoName")("a.b"), true);
  assert.equal(need(githubUrl, "isGitHubOwnerName")("a.b"), false);
});

// ---------------------------------------------------------------------------
// T1 unit: classifyGitHubUrl and isCanonicalGitHubPageUrl, owner and repo apart
// ---------------------------------------------------------------------------

for (const sample of OWNER_SAMPLES.filter((entry) => !entry.noUrl)) {
  if (sample.ok) {
    test(`T1 classifyGitHubUrl keeps a valid owner: ${sample.label} [baseline-pass]`, () => {
      assert.deepEqual(
        classify(`https://github.com/${sample.value}/example/issues/7`),
        { supported: true, owner: sample.value, repo: "example", kind: "issue", number: "7" }
      );
    });
  } else {
    test(`T1 classifyGitHubUrl rejects owner: ${sample.label}`, () => {
      assert.deepEqual(
        classify(`https://github.com/${sample.value}/example/issues/7`),
        { supported: false, reason: REJECT_REASON }
      );
    });
  }
}

for (const sample of REPO_SAMPLES.filter((entry) => !entry.noUrl)) {
  if (sample.ok) {
    test(`T1 classifyGitHubUrl keeps a valid repo: ${sample.label} [baseline-pass]`, () => {
      assert.deepEqual(
        classify(`https://github.com/octo-org/${sample.value}/pull/7`),
        { supported: true, owner: "octo-org", repo: sample.value, kind: "pull request", number: "7" }
      );
    });
  } else {
    test(`T1 classifyGitHubUrl rejects repo: ${sample.label}`, () => {
      assert.deepEqual(
        classify(`https://github.com/octo-org/${sample.value}/pull/7`),
        { supported: false, reason: REJECT_REASON }
      );
    });
  }
}

test("T1 classifyGitHubUrl keeps the trailing slash form for a valid page [baseline-pass]", () => {
  assert.deepEqual(
    classify("https://github.com/octo-org/example/issues/123/"),
    { supported: true, owner: "octo-org", repo: "example", kind: "issue", number: "123" }
  );
});

test("T1 classifyGitHubUrl keeps rejecting a non-matching path with the same reason [baseline-pass]", () => {
  assert.deepEqual(
    classify("https://github.com/octo-org/example/pulls/1"),
    { supported: false, reason: REJECT_REASON }
  );
});

for (const sample of OWNER_SAMPLES) {
  test(`T1 isCanonicalGitHubPageUrl ${sample.ok ? "accepts" : "rejects"} owner: ${sample.label}`, () => {
    assert.equal(
      need(githubUrl, "isCanonicalGitHubPageUrl")(`https://github.com/${sample.value}/example/issues/7`),
      sample.ok
    );
  });
}

for (const sample of REPO_SAMPLES) {
  test(`T1 isCanonicalGitHubPageUrl ${sample.ok ? "accepts" : "rejects"} repo: ${sample.label}`, () => {
    assert.equal(
      need(githubUrl, "isCanonicalGitHubPageUrl")(`https://github.com/octo-org/${sample.value}/pull/7`),
      sample.ok
    );
  });
}

const CANONICAL_BASE = "https://github.com/octo-org/example";
const CANONICAL_CASES = [
  ["issue page", `${CANONICAL_BASE}/issues/123`, true],
  ["pull request page", `${CANONICAL_BASE}/pull/456`, true],
  ["number with leading zeros", `${CANONICAL_BASE}/issues/007`, true],
  ["very long number", `${CANONICAL_BASE}/pull/${"9".repeat(30)}`, true],
  ["owner and repo at length 100", `https://github.com/${"a".repeat(100)}/${"b".repeat(100)}/issues/1`, true],
  ["repo with a leading dot", "https://github.com/octo-org/.github/issues/1", true],
  ["repo with a leading hyphen", "https://github.com/octo-org/-dash-first/pull/1", true],
  ["trailing slash", `${CANONICAL_BASE}/issues/123/`, false],
  ["query string", `${CANONICAL_BASE}/issues/123?synthetic=1`, false],
  ["fragment", `${CANONICAL_BASE}/issues/123#synthetic`, false],
  ["extra segment", `${CANONICAL_BASE}/pull/456/files`, false],
  ["leading space", ` ${CANONICAL_BASE}/issues/123`, false],
  ["trailing space", `${CANONICAL_BASE}/issues/123 `, false],
  ["trailing line feed", `${CANONICAL_BASE}/issues/123\n`, false],
  ["space inside", `${CANONICAL_BASE}/issues/12 3`, false],
  ["tab inside the path", `${CANONICAL_BASE}/is\tsues/123`, false],
  ["http scheme", "http://github.com/octo-org/example/issues/123", false],
  ["plural pulls", `${CANONICAL_BASE}/pulls/123`, false],
  ["unsupported kind", `${CANONICAL_BASE}/discussions/123`, false],
  ["missing number", `${CANONICAL_BASE}/issues/`, false],
  ["missing number and slash", `${CANONICAL_BASE}/issues`, false],
  ["non-digit number", `${CANONICAL_BASE}/issues/abc`, false],
  ["number with a letter suffix", `${CANONICAL_BASE}/issues/12a`, false],
  ["fullwidth digit number", `${CANONICAL_BASE}/issues/１`, false],
  ["missing repo", "https://github.com/octo-org/issues/123", false],
  ["double slash after the owner", "https://github.com/octo-org//issues/123", false],
  ["host only", "https://github.com", false],
  ["host with slash only", "https://github.com/", false],
  ["empty string", "", false]
];

for (const [label, value, expected] of CANONICAL_CASES) {
  test(`T1 isCanonicalGitHubPageUrl ${expected ? "accepts" : "rejects"} ${label}`, () => {
    assert.equal(need(githubUrl, "isCanonicalGitHubPageUrl")(value), expected);
  });
}

const CANONICAL_NON_STRINGS = [
  ...NON_STRINGS.slice(0, 5),
  ["array holding a valid url", [`${CANONICAL_BASE}/issues/123`]],
  ["String object holding a valid url", new String(`${CANONICAL_BASE}/issues/123`)],
  ["URL object holding a valid url", new URL(`${CANONICAL_BASE}/issues/123`)],
  ["object with a valid toString", { toString: () => `${CANONICAL_BASE}/issues/123` }]
];

for (const [label, value] of CANONICAL_NON_STRINGS) {
  test(`T1 isCanonicalGitHubPageUrl rejects non-string: ${label}`, () => {
    assert.equal(need(githubUrl, "isCanonicalGitHubPageUrl")(value), false);
  });
}

// ---------------------------------------------------------------------------
// T2 injected function: run through vm.runInNewContext like pageMetadata.test.mjs
// ---------------------------------------------------------------------------

test("T2 injected function returns the canonical url and available statuses for an Issue page [baseline-pass]", () => {
  const result = extractFor("/octo-org/example/issues/123");

  assert.equal(result.title, "Synthetic title");
  assert.equal(result.url, "https://github.com/octo-org/example/issues/123");
  assert.equal(result.visibleContentStatus, "available");
  assert.equal(result.visibleContentPreview, "Visible body");
  assert.equal(result.visibleCommentsStatus, "available");
  assert.deepEqual(result.visibleComments, ["Visible comment"]);
});

test("T2 injected function returns the canonical url and available statuses for a Pull Request page [baseline-pass]", () => {
  const result = extractFor("/octo-org/example/pull/456");

  assert.equal(result.url, "https://github.com/octo-org/example/pull/456");
  assert.equal(result.visibleContentStatus, "available");
  assert.equal(result.visibleCommentsStatus, "available");
});

test("T2 injected function drops the trailing slash from the canonical url [baseline-pass]", () => {
  assert.equal(
    extractFor("/octo-org/example/pull/456/").url,
    "https://github.com/octo-org/example/pull/456"
  );
});

test("T2 injected function reports not_applicable for a path of another shape [baseline-pass]", () => {
  assert.deepEqual(extractFor("/octo-org/example/issues/abc"), {
    title: "Synthetic title",
    heading: "Synthetic heading",
    url: "",
    visibleContentPreview: "",
    visibleContentStatus: "not_applicable",
    visibleComments: [],
    visibleCommentsStatus: "not_applicable"
  });
});

for (const sample of OWNER_SAMPLES) {
  if (sample.ok) {
    test(`T2 injected function accepts owner: ${sample.label} [baseline-pass]`, () => {
      const result = extractFor(`/${sample.value}/example/issues/7`);

      assert.equal(result.url, `https://github.com/${sample.value}/example/issues/7`);
      assert.equal(result.visibleContentStatus, "available");
      assert.equal(result.visibleCommentsStatus, "available");
    });
  } else {
    test(`T2 injected function rejects owner: ${sample.label}`, () => {
      assert.deepEqual(extractFor(`/${sample.value}/example/issues/7`), {
        title: "Synthetic title",
        heading: "Synthetic heading",
        url: "",
        visibleContentPreview: "",
        visibleContentStatus: "not_applicable",
        visibleComments: [],
        visibleCommentsStatus: "not_applicable"
      });
    });
  }
}

for (const sample of REPO_SAMPLES) {
  if (sample.ok) {
    test(`T2 injected function accepts repo: ${sample.label} [baseline-pass]`, () => {
      const result = extractFor(`/octo-org/${sample.value}/pull/7`);

      assert.equal(result.url, `https://github.com/octo-org/${sample.value}/pull/7`);
      assert.equal(result.visibleContentStatus, "available");
      assert.equal(result.visibleCommentsStatus, "available");
    });
  } else {
    test(`T2 injected function rejects repo: ${sample.label}`, () => {
      assert.deepEqual(extractFor(`/octo-org/${sample.value}/pull/7`), {
        title: "Synthetic title",
        heading: "Synthetic heading",
        url: "",
        visibleContentPreview: "",
        visibleContentStatus: "not_applicable",
        visibleComments: [],
        visibleCommentsStatus: "not_applicable"
      });
    });
  }
}

test("T2 injected function rejects a dot-segment repo given as a raw pathname: single dot", () => {
  assert.equal(extractFor("/octo-org/./issues/7").url, "");
});

test("T2 injected function rejects a dot-segment repo given as a raw pathname: double dot", () => {
  assert.equal(extractFor("/octo-org/../issues/7").url, "");
});

test("T2 injected function rejects a dot-segment owner given as a raw pathname: single dot", () => {
  assert.equal(extractFor("/./example/issues/7").url, "");
});

test("T2 injected function rejects a dot-segment owner given as a raw pathname: double dot", () => {
  assert.equal(extractFor("/../example/issues/7").url, "");
});

test("T2 injected function reads only the document global: no module-level helper is reachable [baseline-pass]", () => {
  const extract = need(extractorModule, "extractVisiblePageMetadata");
  const result = JSON.parse(JSON.stringify(vm.runInNewContext(
    `(${extract.toString()})()`,
    Object.create(null, { document: { value: createDocument("/octo-org/example/issues/1"), enumerable: true } })
  )));

  assert.equal(result.url, "https://github.com/octo-org/example/issues/1");
});

// ---------------------------------------------------------------------------
// T3 equivalence: one path table feeds classifyGitHubUrl and the injected function
// ---------------------------------------------------------------------------

const PATH_TABLE = [
  { label: "issue page", path: "/octo-org/example/issues/123", valid: true },
  { label: "pull request page", path: "/octo-org/example/pull/456", valid: true },
  { label: "issue page with trailing slash", path: "/octo-org/example/issues/123/", valid: true },
  { label: "pull request page with trailing slash", path: "/octo-org/example/pull/456/", valid: true },
  { label: "non-digit number", path: "/octo-org/example/issues/abc", valid: false },
  { label: "number with a letter suffix", path: "/octo-org/example/issues/12a", valid: false },
  { label: "missing number", path: "/octo-org/example/issues/", valid: false },
  { label: "extra segment after the number", path: "/octo-org/example/pull/1/files", valid: false },
  { label: "plural pulls", path: "/octo-org/example/pulls/1", valid: false },
  { label: "repository root", path: "/octo-org/example", valid: false },
  { label: "owner root", path: "/octo-org", valid: false },
  { label: "empty owner", path: "//example/issues/1", valid: false },
  { label: "empty repo", path: "/octo-org//issues/1", valid: false }
];

for (const sample of OWNER_SAMPLES.filter((entry) => !entry.noUrl)) {
  PATH_TABLE.push({ label: `owner: ${sample.label}`, path: `/${sample.value}/example/issues/7`, valid: sample.ok });
}

for (const sample of REPO_SAMPLES.filter((entry) => !entry.noUrl)) {
  PATH_TABLE.push({ label: `repo: ${sample.label}`, path: `/octo-org/${sample.value}/pull/7`, valid: sample.ok });
}

for (const row of PATH_TABLE) {
  test(`T3 classifyGitHubUrl and the injected function agree for ${row.label}${bp(row.valid)}`, () => {
    const classified = classify(`https://github.com${row.path}`);
    const extracted = extractFor(row.path);
    const classifiedSupported = classified.supported === true;
    const extractedSupported = extracted.url !== "";

    assert.equal(classifiedSupported, extractedSupported, "classify and the injected function disagree");
    assert.equal(extractedSupported, row.valid, "result differs from the table");

    if (row.valid) {
      assert.equal(extracted.url, `https://github.com${row.path.replace(/\/$/, "")}`);
      assert.equal(extracted.visibleContentStatus, "available");
    } else {
      assert.equal(extracted.visibleContentStatus, "not_applicable");
      assert.equal(extracted.visibleCommentsStatus, "not_applicable");
      assert.deepEqual(classified, { supported: false, reason: REJECT_REASON });
    }
  });
}

// ---------------------------------------------------------------------------
// T4 property: seeded random values through formatVisibleContextMarkdown
// ---------------------------------------------------------------------------

function mulberry32(seed) {
  let state = seed >>> 0;

  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ITERATIONS = 400;
const NAME_ALLOWED = "abcXYZ0129-_";
const NAME_FORBIDDEN = [
  "[", "]", "(", ")", "!", "&", ";", "<", ">", "*", "`", "%", "~", "'", "\"",
  "|", ":", "@", "+", "=", ",", "$", "#", "?", "/", "\\", " ", "\n",
  "é", "Ａ", "ſ", "K"
];
const TOKEN_FORBIDDEN = NAME_FORBIDDEN.filter((ch) => !/\s/.test(ch));

function createGenerator(seed) {
  const random = mulberry32(seed);
  const int = (max) => Math.floor(random() * max);
  const pick = (list) => list[int(list.length)];

  function name(allowDot) {
    const lengths = [1, 2, 3, 5, 8, 12, 5, 8, 99, 100, 101];
    const length = pick(lengths);
    const alphabet = allowDot ? `${NAME_ALLOWED}.` : NAME_ALLOWED;
    const chars = Array.from({ length }, () => alphabet[int(alphabet.length)]);

    if (random() < 0.3) {
      const swaps = 1 + int(2);

      for (let i = 0; i < swaps; i += 1) {
        chars[int(chars.length)] = pick(NAME_FORBIDDEN);
      }
    }

    if (random() < 0.1) {
      chars[0] = pick(["-", "_", "."]);
    }

    if (allowDot && random() < 0.05) {
      return pick([".", "..", "%2E", "%2e%2e"]);
    }

    return chars.join("");
  }

  function number() {
    const roll = random();

    if (roll < 0.4) {
      return String(1 + int(99999));
    }

    if (roll < 0.55) {
      return 1 + int(99999);
    }

    if (roll < 0.7) {
      return `${1 + int(99)}${pick(TOKEN_FORBIDDEN)}${1 + int(99)}`;
    }

    return pick(["", "abc", "-5", "2.5", "٣", "１２", undefined, null, 2.5, -7]);
  }

  function kind() {
    return random() < 0.5
      ? pick(["issue", "pull request"])
      : pick(["Issue", "pull", "pull-request", "", "[x", "issue<", "pulls", undefined, null]);
  }

  function url(owner, repo, number) {
    const roll = random();
    const segment = random() < 0.5 ? "issues" : "pull";
    const base = `https://github.com/${owner}/${repo}/${segment}/${typeof number === "number" ? number : 1 + int(999)}`;

    if (roll < 0.3) {
      return base;
    }

    return pick([
      `${base}/`,
      `${base}?x=1`,
      `${base}#x`,
      `  ${base}`,
      `${base}  `,
      `${base}/files`,
      base.replace(/^https/, "http"),
      `${base}${pick(TOKEN_FORBIDDEN)}`,
      `https://github.com/${owner}/${repo}`,
      "",
      undefined,
      12345,
      `${pick(TOKEN_FORBIDDEN)}${base}`
    ]);
  }

  return function sample() {
    const owner = name(false);
    const repo = name(true);
    const num = number();
    const itemKind = kind();

    return { owner, repo, number: num, kind: itemKind, url: url(owner, repo, num) };
  };
}

function oracleNumber(value) {
  return (typeof value === "string" || typeof value === "number") && /^[0-9]+$/.test(String(value));
}

function oracleKind(value) {
  return value === "issue" || value === "pull request";
}

const generate = createGenerator(20261203);
const SAMPLES = Array.from({ length: ITERATIONS }, () => generate());
const FORBIDDEN_LINE = /[()\[\]!<>&;"'*~|`]/;

function expectedFor(sample) {
  const repository = oracleOwner(sample.owner) && oracleRepo(sample.repo)
    ? `${sample.owner}/${sample.repo}`
    : "Unavailable";
  const number = oracleNumber(sample.number) ? `#${sample.number}` : "Unavailable";
  const type = oracleKind(sample.kind) ? sample.kind : "Unavailable";
  const trimmedUrl = typeof sample.url === "string" ? sample.url.trim() : sample.url;
  const url = oracleUrl(trimmedUrl) ? trimmedUrl : "Unavailable";

  return { repository, number, type, url };
}

function formatSample(sample) {
  return formatMarkdown(
    { supported: true, owner: sample.owner, repo: sample.repo, kind: sample.kind, number: sample.number },
    sample.url
  );
}

const FIELDS = [
  ["Repository", "repository"],
  ["Number", "number"],
  ["Type", "type"],
  ["URL", "url"]
];

test(`T4 the seeded generator produced at least 300 samples (${ITERATIONS}) [baseline-pass]`, () => {
  assert.ok(SAMPLES.length >= 300);
});

test("T4 oracle agrees with every A1 owner sample [baseline-pass]", () => {
  for (const sample of OWNER_SAMPLES) {
    assert.equal(oracleOwner(sample.value), sample.ok, `owner sample: ${sample.label}`);
  }
});

test("T4 oracle agrees with every A2 repo sample [baseline-pass]", () => {
  for (const sample of REPO_SAMPLES) {
    assert.equal(oracleRepo(sample.value), sample.ok, `repo sample: ${sample.label}`);
  }
});

for (const [label, key] of FIELDS) {
  test(`T4 generated values give valid and invalid cases for ${label} in enough numbers [baseline-pass]`, () => {
    const valid = SAMPLES.filter((sample) => expectedFor(sample)[key] !== "Unavailable").length;
    const invalid = SAMPLES.length - valid;

    assert.ok(valid >= 40, `valid count ${valid} is below 40`);
    assert.ok(invalid >= 40, `invalid count ${invalid} is below 40`);
  });
}

for (const [label, key] of FIELDS) {
  test(`T4 ${label} line holds the validated value or Unavailable for every generated sample`, () => {
    SAMPLES.forEach((sample, index) => {
      const shown = sourceValue(formatSample(sample), label);

      assert.ok(shown === expectedFor(sample)[key], `sample #${index} field ${label}: shown value differs from the expected one`);
    });
  });

  test(`T4 ${label} line never contains a markup character for any generated sample`, () => {
    SAMPLES.forEach((sample, index) => {
      const shown = sourceValue(formatSample(sample), label);

      assert.equal(FORBIDDEN_LINE.test(shown), false, `sample #${index} field ${label}`);
    });
  });
}

test("T4 the Source section keeps exactly seven bullets for every generated sample", () => {
  SAMPLES.forEach((sample, index) => {
    const section = sourceSection(formatSample(sample));

    assert.ok(
      section.length === 7 && section.every((line, position) => line === expectedSection(expectedFor(sample))[position]),
      `sample #${index}: Source section differs from the expected seven bullets`
    );
  });
});

// ---------------------------------------------------------------------------
// T5 output: Source bullets
// ---------------------------------------------------------------------------

test("T5 Source bullets keep the exact current values for a valid Issue [baseline-pass]", () => {
  assert.deepEqual(
    sourceSection(formatMarkdown(BASE_PAGE, BASE_URL)),
    expectedSection({ repository: "octo-org/example", number: "#123", type: "issue", url: BASE_URL })
  );
});

test("T5 Source bullets keep the exact current values for a valid Pull Request [baseline-pass]", () => {
  const page = { ...BASE_PAGE, kind: "pull request", number: "456" };
  const url = "https://github.com/octo-org/example/pull/456";

  assert.deepEqual(
    sourceSection(formatMarkdown(page, url)),
    expectedSection({ repository: "octo-org/example", number: "#456", type: "pull request", url })
  );
});

test("T5 Number line shows a numeric number as #<digits> [baseline-pass]", () => {
  assert.equal(sourceValue(formatMarkdown({ ...BASE_PAGE, number: 456 }, BASE_URL), "Number"), "#456");
});

test("T5 URL line shows the trimmed value when the url has surrounding whitespace [baseline-pass]", () => {
  assert.equal(sourceValue(formatMarkdown(BASE_PAGE, `  ${BASE_URL}  `), "URL"), BASE_URL);
});

test("T5 Exported at and Exporter are shown unchanged when a custom exporter is passed [baseline-pass]", () => {
  const markdown = formatMarkdown(BASE_PAGE, BASE_URL, { exporter: "Synthetic Exporter" });

  assert.equal(sourceValue(markdown, "Exported at"), EXPORTED_AT);
  assert.equal(sourceValue(markdown, "Exporter"), "Synthetic Exporter");
});

for (const place of ["repositoryLine", "urlLine"]) {
  const lineLabel = place === "repositoryLine" ? "Repository" : "URL";
  const check = place === "repositoryLine" ? PLACES.repositoryLine : PLACES.urlLine;

  for (const sample of OWNER_SAMPLES) {
    test(`T5 ${lineLabel} line ${sample.ok ? "shows" : "hides"} owner: ${sample.label}${bp(sample.ok)}`, () => {
      assert.equal(check(sample.value, "example"), sample.ok);
    });
  }

  for (const sample of REPO_SAMPLES) {
    test(`T5 ${lineLabel} line ${sample.ok ? "shows" : "hides"} repo: ${sample.label}${bp(sample.ok)}`, () => {
      assert.equal(check("octo-org", sample.value), sample.ok);
    });
  }
}

const NUMBER_CASES = [
  ["digits string", "123", "#123"],
  ["leading zeros string", "007", "#007"],
  ["numeric value", 987, "#987"],
  ["letter suffix", "12a", "Unavailable"],
  ["empty string", "", "Unavailable"],
  ["negative string", "-1", "Unavailable"],
  ["decimal string", "1.5", "Unavailable"],
  ["fullwidth digits", "１２", "Unavailable"],
  ["arabic-indic digit", "٣", "Unavailable"],
  ["semicolon inside", "1;2", "Unavailable"],
  ["left square bracket prefix", "[1", "Unavailable"],
  ["less-than inside", "1<2", "Unavailable"],
  ["backtick inside", "1`2", "Unavailable"],
  ["decimal numeric value", 2.5, "Unavailable"],
  ["negative numeric value", -3, "Unavailable"],
  ["null", null, "Unavailable"],
  ["undefined", undefined, "Unavailable"],
  ["plain object", {}, "Unavailable"]
];

for (const [label, value, expected] of NUMBER_CASES) {
  test(`T5 Number line for ${label} is ${expected === "Unavailable" ? "Unavailable" : "shown"}${bp(expected !== "Unavailable")}`, () => {
    assert.equal(sourceValue(formatMarkdown({ ...BASE_PAGE, number: value }, BASE_URL), "Number"), expected);
  });
}

const TYPE_CASES = [
  ["issue", "issue", "issue"],
  ["pull request", "pull request", "pull request"],
  ["capitalised issue", "Issue", "Unavailable"],
  ["pull without request", "pull", "Unavailable"],
  ["hyphenated pull request", "pull-request", "Unavailable"],
  ["plural pulls", "pulls", "Unavailable"],
  ["empty string", "", "Unavailable"],
  ["left square bracket prefix", "[x", "Unavailable"],
  ["less-than suffix", "issue<", "Unavailable"],
  ["backtick suffix", "issue`", "Unavailable"],
  ["undefined", undefined, "Unavailable"],
  ["null", null, "Unavailable"]
];

for (const [label, value, expected] of TYPE_CASES) {
  test(`T5 Type line for ${label} is ${expected === "Unavailable" ? "Unavailable" : "shown"}${bp(expected !== "Unavailable")}`, () => {
    assert.equal(sourceValue(formatMarkdown({ ...BASE_PAGE, kind: value }, BASE_URL), "Type"), expected);
  });
}

const URL_CASES = [
  ["canonical issue url", BASE_URL, BASE_URL],
  ["canonical pull request url", "https://github.com/octo-org/example/pull/9", "https://github.com/octo-org/example/pull/9"],
  ["trailing slash", `${BASE_URL}/`, "Unavailable"],
  ["query string", `${BASE_URL}?synthetic=1`, "Unavailable"],
  ["fragment", `${BASE_URL}#synthetic`, "Unavailable"],
  ["extra segment", `${BASE_URL}/files`, "Unavailable"],
  ["http scheme", "http://github.com/octo-org/example/issues/123", "Unavailable"],
  ["plural pulls", "https://github.com/octo-org/example/pulls/123", "Unavailable"],
  ["non-digit number", "https://github.com/octo-org/example/issues/abc", "Unavailable"],
  ["missing number", "https://github.com/octo-org/example/issues/", "Unavailable"],
  ["empty string", "", "Unavailable"],
  ["undefined", undefined, "Unavailable"],
  ["numeric value", 12345, "Unavailable"]
];

for (const [label, value, expected] of URL_CASES) {
  test(`T5 URL line for ${label} is ${expected === "Unavailable" ? "Unavailable" : "shown"}${bp(expected !== "Unavailable" || value === undefined || value === "")}`, () => {
    assert.equal(sourceValue(formatMarkdown(BASE_PAGE, value), "URL"), expected);
  });
}

test("T5 Repository line is Unavailable when the page has no owner [baseline-pass]", () => {
  assert.equal(sourceValue(formatMarkdown({ ...BASE_PAGE, owner: undefined }, BASE_URL), "Repository"), "Unavailable");
});

test("T5 Repository line is Unavailable when the page has no repo [baseline-pass]", () => {
  assert.equal(sourceValue(formatMarkdown({ ...BASE_PAGE, repo: undefined }, BASE_URL), "Repository"), "Unavailable");
});

test("T5 Repository line is Unavailable when no page is passed [baseline-pass]", () => {
  assert.equal(sourceValue(formatMarkdown(undefined, BASE_URL), "Repository"), "Unavailable");
});

// One invalid field at a time: the other lines and the rest of the document must not move.
function lineDiff(left, right) {
  const leftLines = left.split("\n");
  const rightLines = right.split("\n");

  assert.equal(leftLines.length, rightLines.length, "line count changed");

  return leftLines.flatMap((line, index) => (line === rightLines[index] ? [] : [index]));
}

const baselineMarkdown = () => formatMarkdown(BASE_PAGE, BASE_URL);

const ISOLATED_FIELDS = [
  ["Repository (owner only is invalid)", { page: { ...BASE_PAGE, owner: "a(b" }, url: BASE_URL, label: "Repository" }],
  ["Repository (repo only is invalid)", { page: { ...BASE_PAGE, repo: "a(b" }, url: BASE_URL, label: "Repository" }],
  ["Number", { page: { ...BASE_PAGE, number: "12a" }, url: BASE_URL, label: "Number" }],
  ["Type", { page: { ...BASE_PAGE, kind: "[x" }, url: BASE_URL, label: "Type" }],
  ["URL", { page: BASE_PAGE, url: `${BASE_URL}?synthetic=1`, label: "URL" }]
];

for (const [label, scenario] of ISOLATED_FIELDS) {
  test(`T5 only the ${label} line changes to Unavailable`, () => {
    const markdown = formatMarkdown(scenario.page, scenario.url);
    const changed = lineDiff(baselineMarkdown(), markdown);
    const lines = markdown.split("\n");

    assert.equal(changed.length, 1, "exactly one line must change");
    assert.equal(lines[changed[0]], `- ${scenario.label}: Unavailable`);
  });
}

test("T5 several invalid fields at once leave Exported at, Exporter and the other sections unchanged", () => {
  const markdown = formatMarkdown(
    { ...BASE_PAGE, owner: "a(b", repo: "..", number: "12a", kind: "[x" },
    `${BASE_URL}#synthetic`
  );

  assert.deepEqual(sourceSection(markdown), expectedSection({
    repository: "Unavailable",
    number: "Unavailable",
    type: "Unavailable",
    url: "Unavailable"
  }));
  const restOf = (text) => text.split("\n").slice(text.split("\n").indexOf("## Limitations")).join("\n");

  assert.equal(restOf(markdown), restOf(baselineMarkdown()));
});

test("T5 an invalid owner does not appear anywhere in the output", () => {
  const markdown = formatMarkdown({ ...BASE_PAGE, owner: "zz<zz" }, "https://github.com/zz<zz/example/issues/123");

  assert.equal(markdown.includes("zz<zz"), false);
});

test("T5 an invalid repo does not appear anywhere in the output", () => {
  const markdown = formatMarkdown({ ...BASE_PAGE, repo: "zz*zz" }, "https://github.com/octo-org/zz*zz/issues/123");

  assert.equal(markdown.includes("zz*zz"), false);
});
