import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { extractVisiblePageMetadata } from "../src/extractor/pageMetadata.js";

const bodySelector = '#issue-body-viewer [data-testid="markdown-body"]';

test("finds the visible body after hidden and empty matches of the same selector", () => {
  const body = (innerText, visible = true) => ({ innerText, checkVisibility: () => visible });
  const hidden = body("Hidden body", false);
  const empty = body(" \n ");
  const visible = body("Visible current body");
  const comment = body("Visible comment");
  const bodies = [hidden, empty, visible];
  const document = {
    title: "Synthetic responsive issue",
    location: {
      pathname: "/octo-org/example/issues/123",
      href: "https://github.com/octo-org/example/issues/123"
    },
    querySelector: (selector) => selector === bodySelector ? bodies[0] : null,
    querySelectorAll(selector) {
      if (selector === bodySelector) {
        return bodies;
      }
      return selector.split(", ").includes(".js-comment-body") ? [...bodies, comment] : [];
    }
  };

  const metadata = vm.runInNewContext(`(${extractVisiblePageMetadata.toString()})()`, { document });

  assert.equal(metadata.visibleContentStatus, "available");
  assert.equal(metadata.visibleContentPreview, "Visible current body");
  assert.deepEqual(Array.from(metadata.visibleComments), ["Visible comment"]);
});

test("does not list another explicit body match as a comment", () => {
  const firstBody = { innerText: "Current body", checkVisibility: () => true };
  const secondBody = { innerText: "Another rendered copy of the body", checkVisibility: () => true };
  const comment = { innerText: "Visible comment", checkVisibility: () => true };
  const document = {
    title: "Synthetic duplicate issue body",
    location: {
      pathname: "/octo-org/example/issues/123",
      href: "https://github.com/octo-org/example/issues/123"
    },
    querySelector: (selector) => selector === bodySelector ? firstBody : null,
    querySelectorAll(selector) {
      if (selector === bodySelector) {
        return [firstBody, secondBody];
      }
      return selector.split(", ").includes(".js-comment-body") ? [firstBody, secondBody, comment] : [];
    }
  };

  const metadata = vm.runInNewContext(`(${extractVisiblePageMetadata.toString()})()`, { document });

  assert.equal(metadata.visibleContentPreview, "Current body");
  assert.deepEqual(Array.from(metadata.visibleComments), ["Visible comment"]);
});

test("keeps a visible comment that contains hidden or empty body matches", () => {
  const body = { innerText: "Current body", checkVisibility: () => true };
  const hidden = { innerText: "Hidden placeholder", checkVisibility: () => false };
  const empty = { innerText: " ", checkVisibility: () => true };
  const comment = {
    innerText: "Visible comment",
    checkVisibility: () => true
  };
  hidden.parentElement = comment;
  empty.parentElement = comment;
  const document = {
    title: "Synthetic issue with body placeholders",
    location: { pathname: "/octo-org/example/issues/123" },
    querySelector: () => null,
    querySelectorAll(selector) {
      if (selector === bodySelector) {
        return [body];
      }
      if (selector === ".js-issue-body") {
        return [hidden, empty];
      }
      return selector.split(", ").includes(".js-comment-body") ? [comment] : [];
    }
  };

  const metadata = vm.runInNewContext(`(${extractVisiblePageMetadata.toString()})()`, { document });

  assert.equal(metadata.visibleContentPreview, "Current body");
  assert.deepEqual(Array.from(metadata.visibleComments), ["Visible comment"]);
});

test("keeps a rendered comment inside a boxless body match when the visible body is elsewhere", () => {
  let bodyVisible = true;
  const body = { innerText: "Actual body", checkVisibility: () => bodyVisible };
  const wrapper = { checkVisibility: () => false };
  const comment = {
    innerText: "One rendered comment",
    checkVisibility: () => true,
    parentElement: wrapper
  };
  const document = {
    title: "Synthetic issue with a display: contents wrapper",
    location: { pathname: "/octo-org/example/issues/123" },
    querySelector(selector) {
      return selector === bodySelector ? body : null;
    },
    querySelectorAll(selector) {
      if (selector === bodySelector) {
        return [body];
      }
      if (selector === ".js-issue-body") {
        return [wrapper];
      }
      return selector.split(", ").includes(".js-comment-body") ? [comment] : [];
    }
  };

  const metadata = vm.runInNewContext(`(${extractVisiblePageMetadata.toString()})()`, { document });

  assert.equal(metadata.visibleContentPreview, "Actual body");
  assert.equal(metadata.visibleCommentsStatus, "available");
  assert.deepEqual(Array.from(metadata.visibleComments), ["One rendered comment"]);

  bodyVisible = false;
  const withoutBody = vm.runInNewContext(`(${extractVisiblePageMetadata.toString()})()`, { document });

  assert.equal(withoutBody.visibleContentStatus, "unavailable");
  assert.equal(withoutBody.visibleCommentsStatus, "unavailable");
});
