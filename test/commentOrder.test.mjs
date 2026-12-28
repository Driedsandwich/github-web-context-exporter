import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { extractVisiblePageMetadata } from "../src/extractor/pageMetadata.js";

test("takes the first five visible comments in document order across supported selectors", () => {
  const legacy = ".js-comment-body";
  const alternate = ".comment-body";
  const current = '.react-issue-comment [data-testid="markdown-body"]';
  const comments = [
    [[legacy, current], "Hidden comment", false],
    [[current], "First comment"],
    [[alternate], "Second comment"],
    [[legacy, alternate], "Same text"],
    [[current], "Fourth comment"],
    [[legacy], "Same text"],
    [[legacy], "Sixth comment"]
  ].map(([selectors, innerText, visible = true]) => ({
    selectors,
    innerText,
    checkVisibility: () => visible
  }));
  const document = {
    title: "Synthetic mixed discussion",
    location: {
      pathname: "/octo-org/example/issues/123",
      href: "https://github.com/octo-org/example/issues/123"
    },
    querySelector: () => null,
    querySelectorAll(selector) {
      const alternatives = selector.split(/,\s*/);
      return comments.filter((comment) => alternatives.some((item) => comment.selectors.includes(item)));
    }
  };

  const metadata = vm.runInNewContext(`(${extractVisiblePageMetadata.toString()})()`, { document });

  assert.deepEqual(Array.from(metadata.visibleComments), [
    "First comment", "Second comment", "Same text", "Fourth comment", "Same text"
  ]);
});

test("counts a nested selector match only once and leaves room for later comments", () => {
  const element = (innerText) => ({ innerText, checkVisibility: () => true });
  const nested = element("First comment");
  const outer = { ...element("First comment"), contains: (child) => child === nested };
  const later = ["Second", "Third", "Fourth"].map(element);
  const fifth = element("Fifth");
  const document = {
    title: "Synthetic nested comment markup",
    location: {
      pathname: "/octo-org/example/issues/123",
      href: "https://github.com/octo-org/example/issues/123"
    },
    querySelector: () => null,
    querySelectorAll(selector) {
      const alternatives = selector.split(", ");
      if (!alternatives.includes(".js-comment-body")) {
        return alternatives.includes(".comment-body") ? [nested, fifth] : [];
      }
      return alternatives.includes(".comment-body")
        ? [outer, nested, ...later, fifth]
        : [outer, ...later];
    }
  };

  const metadata = vm.runInNewContext(`(${extractVisiblePageMetadata.toString()})()`, { document });

  assert.deepEqual(Array.from(metadata.visibleComments), [
    "First comment", "Second", "Third", "Fourth", "Fifth"
  ]);
});

test("keeps a nested comment with its own React comment container", () => {
  const commentSelector = '.react-issue-comment [data-testid="markdown-body"]';
  const outerContainer = {};
  const innerContainer = {};
  const outerPreview = "主".repeat(320);
  const innerComment = {
    innerText: "Separate visible reply",
    checkVisibility: () => true,
    closest: (selector) => selector === ".react-issue-comment" ? innerContainer : null
  };
  const outerComment = {
    innerText: `${outerPreview}\n${innerComment.innerText}`,
    checkVisibility: () => true,
    closest: (selector) => selector === ".react-issue-comment" ? outerContainer : null,
    contains: (element) => element === innerComment
  };
  const document = {
    title: "Synthetic nested React comments",
    location: { pathname: "/octo-org/example/issues/123" },
    querySelector: () => null,
    querySelectorAll(selector) {
      return selector.split(", ").includes(commentSelector) ? [outerComment, innerComment] : [];
    }
  };

  const metadata = vm.runInNewContext(`(${extractVisiblePageMetadata.toString()})()`, { document });

  assert.deepEqual(Array.from(metadata.visibleComments), [outerPreview, "Separate visible reply"]);
});
