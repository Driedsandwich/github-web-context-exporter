import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { extractVisiblePageMetadata } from "../src/extractor/pageMetadata.js";
import { formatVisibleContextMarkdown } from "../src/markdown/formatMarkdown.js";
import { classifyGitHubUrl } from "../src/shared/githubUrl.js";

const url = "https://github.com/octo-org/example/issues/123";

function createMetadata(body, comment) {
  const bodyElement = { innerText: body, checkVisibility: () => true };
  const commentElement = { innerText: comment, checkVisibility: () => true };
  const document = {
    title: "Synthetic Unicode fixture",
    location: { href: url, pathname: "/octo-org/example/issues/123" },
    querySelector(selector) {
      return selector === ".js-issue-body" ? bodyElement : null;
    },
    querySelectorAll(selector) {
      if (selector === ".js-issue-body") {
        return [bodyElement];
      }
      return selector.split(/,\s*/).includes(".js-comment-body") ? [commentElement] : [];
    }
  };
  return vm.runInNewContext(`(${extractVisiblePageMetadata.toString()})()`, { document });
}

for (const [label, bodyLength, commentLength, suffix] of [
  ["omits the entire emoji when it would cross the cap", 279, 319, ""],
  ["preserves the emoji when it fits exactly", 278, 318, "😀"]
]) {
  test(label, async () => {
    const bodyPrefix = "界".repeat(bodyLength);
    const commentPrefix = "文".repeat(commentLength);
    const metadata = createMetadata(`${bodyPrefix}😀suffix`, `${commentPrefix}😀suffix`);
    const markdown = formatVisibleContextMarkdown({ page: classifyGitHubUrl(url), metadata });
    const saved = await new Blob([markdown]).text();

    assert.ok(saved.includes(`> ${bodyPrefix}${suffix}\n`), "body preview should end at a complete character");
    assert.ok(saved.includes(`> ${commentPrefix}${suffix}\n`), "comment preview should end at a complete character");
    assert.equal(saved.includes("�"), false, "UTF-8 output should not contain replacement characters");
  });
}

test("does not copy a partial joined emoji or decomposed letter", async () => {
  const body = "界".repeat(275);
  const first = "縁".repeat(319);
  const exact = "x".repeat(318) + "e\u0301";
  const metadata = createMetadata(body + "👩🏽‍🚀 end", first + "e\u0301 end");
  const exactMetadata = createMetadata(body, exact + " end");
  const page = classifyGitHubUrl(url);
  const markdown = formatVisibleContextMarkdown({ page, metadata });
  const saved = await new Blob([markdown]).text();

  assert.ok(saved.includes(`> ${body}\n`));
  assert.ok(saved.includes(`> ${first}\n`));
  assert.deepEqual(Array.from(exactMetadata.visibleComments), [exact]);
});

test("skips a preview slot when no complete character fits", () => {
  const cluster = "e" + "\u0301".repeat(320);
  const metadata = createMetadata(cluster, cluster);

  assert.equal(metadata.visibleContentStatus, "unavailable");
  assert.equal(metadata.visibleCommentsStatus, "unavailable");
  assert.deepEqual(Array.from(metadata.visibleComments), []);
});
