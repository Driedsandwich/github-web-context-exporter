import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { extractVisiblePageMetadata } from "../src/extractor/pageMetadata.js";

const issueBody = '#issue-body-viewer [data-testid="markdown-body"]';
const legacyDescription = ".js-command-palette-pull-body .js-comment-body";
const currentDescription = '.js-comment[id^="pullrequest-"] .js-comment-body';

function extract(path, bodies, comments) {
  const document = {
    location: { pathname: "/octo/repo/" + path },
    defaultView: { getComputedStyle: (node) => node.style },
    querySelector: () => null,
    querySelectorAll(selector) {
      if (selector.split(", ").includes(".comment-body")) {
        return comments;
      }
      return bodies[selector] ?? [];
    }
  };

  return vm.runInNewContext(`(${extractVisiblePageMetadata.toString()})()`, { document });
}

function node(innerText, options = {}) {
  const { children = [], classList = [], style = {}, id, tagName = "DIV" } = options;
  const result = {
    innerText,
    classList,
    tagName,
    id,
    nodeType: 1,
    childNodes: children,
    style: { display: "block", visibility: "visible", opacity: "1", ...style },
    checkVisibility: () => true,
    matches: (selector) => selector.startsWith(".") && classList.includes(selector.slice(1)),
    closest(selector) {
      for (let current = this; current; current = current.parentElement) {
        if (current.matches(selector)) return current;
      }
      return null;
    },
    contains(child) {
      return children.includes(child) || children.some((entry) => entry.contains?.(child));
    }
  };
  for (const child of children) {
    child.parentElement = result;
  }
  return result;
}

function post(text, options) {
  const message = node(text);
  const owner = node(text, { ...options, children: [message] });
  return { message, owner };
}

function commentsOf(metadata) {
  return Array.from(metadata.visibleComments);
}

test("uses the pull request description without spending a comment slot", () => {
  const olderDescription = node("Prefer this description");
  const { message } = post("Migration plan", { classList: ["js-comment"], id: "pullrequest-88" });
  const replies = ["Same", "Same", "Third", "Fourth", "Fifth", "Sixth"].map((text) => node(text));
  const bodies = { [currentDescription]: [message] };

  const current = extract("pull/7", bodies, [message, ...replies]);
  assert.equal(current.visibleContentPreview, "Migration plan");
  assert.deepEqual(commentsOf(current), ["Same", "Same", "Third", "Fourth", "Fifth"]);

  const legacy = extract("pull/7", { [legacyDescription]: [olderDescription], ...bodies }, [message, ...replies]);
  assert.equal(legacy.visibleContentPreview, "Prefer this description");
  assert.deepEqual(commentsOf(legacy), commentsOf(current));
});

test("keeps a comment with a description-like ID on an issue or a pull request", () => {
  const numeric = post("Issue reply", { classList: ["js-comment"], id: "pullrequest-91" }).message;
  const other = post("PR reply", { classList: ["js-comment"], id: "pullrequest-preview" }).message;

  const issue = extract("issues/7", { [currentDescription]: [numeric] }, [numeric]);
  assert.equal(issue.visibleContentStatus, "unavailable");
  assert.deepEqual(commentsOf(issue), ["Issue reply"]);

  const pull = extract("pull/7", { [currentDescription]: [other] }, [other]);
  assert.equal(pull.visibleContentStatus, "unavailable");
  assert.deepEqual(commentsOf(pull), ["PR reply"]);
});

test("does not count a box containing only another post as a second comment", () => {
  const { message, owner } = post("Review note", { classList: ["react-issue-comment"] });
  const wrapper = node("Review note", { children: [owner] });
  node(wrapper.innerText, { classList: ["react-issue-comment"], children: [wrapper] });
  const replies = ["Two", "Two", "Four", "Five", "Six"].map((text) => node(text));

  const metadata = extract("issues/7", {}, [wrapper, message, ...replies]);
  assert.deepEqual(commentsOf(metadata), ["Review note", "Two", "Two", "Four", "Five"]);
});

test("keeps a legacy reply and its author out of a React parent's text", () => {
  const reply = node("A later suggestion");
  const byline = node("Reviewer");
  const legacy = node("Reviewer\nA later suggestion", {
    classList: ["js-comment"], children: [byline, reply]
  });
  const parent = node("Before\nReviewer\nA later suggestion\nAfter", {
    children: [node("Before"), legacy, node("After")]
  });
  node(parent.innerText, { classList: ["react-issue-comment"], children: [parent] });

  const metadata = extract("issues/7", {}, [parent, reply]);
  assert.deepEqual(commentsOf(metadata), ["Before After", "A later suggestion"]);
});

test("a reply under an otherwise empty description stays a comment", () => {
  const { message, owner } = post("Standing reply", { classList: ["react-issue-comment"] });
  const description = node("Standing reply", { children: [owner] });

  const metadata = extract("issues/7", { [issueBody]: [description, message] }, [message]);
  assert.equal(metadata.visibleContentStatus, "unavailable");
  assert.deepEqual(commentsOf(metadata), ["Standing reply"]);
});

test("keeps browser-rendered case when repeated text belongs to different posts", () => {
  const { message, owner } = post("Echo", { classList: ["react-issue-comment"] });
  const parent = node("Echo Before\nEcho\nAfter", {
    children: [node("Echo"), { nodeType: 3, nodeValue: " before " }, owner, { nodeType: 3, nodeValue: " after " }],
    style: { textTransform: "capitalize" }
  });

  const metadata = extract("issues/7", {}, [parent, message]);
  assert.deepEqual(commentsOf(metadata), ["Echo Before After", "Echo"]);
});

test("preserves rendered separation around a nested block with repeated text", () => {
  const { message, owner } = post("word", { classList: ["react-issue-comment"] });
  const parent = node("word\nword\nword next", {
    children: [node("word", { style: { display: "inline" } }), owner, { nodeType: 3, nodeValue: "word next" }]
  });

  const metadata = extract("issues/7", {}, [parent, message]);
  assert.deepEqual(commentsOf(metadata), ["word word next", "word"]);
});

test("an overlength first body keeps its priority and does not hide a nearby comment", () => {
  const longCharacter = "e" + "\u0301".repeat(320);
  const reply = node("Nearby reply");
  const boxless = node(reply.innerText, { children: [reply] });
  boxless.checkVisibility = () => false;
  const bodies = {
    [issueBody]: [node(longCharacter), node("Alternate body")],
    ".js-issue-body": [boxless]
  };

  const metadata = extract("issues/7", bodies, [reply]);
  assert.equal(metadata.visibleContentStatus, "unavailable");
  assert.equal(metadata.visibleContentPreview, "");
  assert.deepEqual(commentsOf(metadata), ["Nearby reply"]);
});

test("ignores the description widget regardless of class order but keeps author text", () => {
  const text = "An explanation has not been entered";
  const widget = node(text, { classList: ["utility", "MarkdownViewerHelpText__placeholder"] });
  const description = node(text, { children: [widget] });
  const authored = node(text, { classList: ["MarkdownViewerHelpText__sample"] });
  const comment = node(text, { children: [authored] });

  const empty = extract("issues/7", { [issueBody]: [description] }, [comment]);
  assert.equal(empty.visibleContentStatus, "unavailable");
  assert.deepEqual(commentsOf(empty), [text]);

  const filled = extract("issues/7", { [issueBody]: [node(text)] }, [comment]);
  assert.equal(filled.visibleContentPreview, text);

  const fallback = node("Actual description");
  const withFallback = extract("issues/7", { [issueBody]: [description], ".js-issue-body": [fallback] }, [description, comment]);
  assert.equal(withFallback.visibleContentPreview, "Actual description");
  assert.deepEqual(commentsOf(withFallback), [text]);
});

test("keeps visible text in a comment wrapper that has no separate comment body", () => {
  const wrapper = node("Run the build again.", { classList: ["js-comment"] });
  const parent = node("Steps to reproduce\nRun the build again.\nExpected result", {
    children: [node("Steps to reproduce"), wrapper, node("Expected result")]
  });
  const metadata = extract("issues/7", {}, [parent, node("A separate reply")]);

  assert.deepEqual(commentsOf(metadata), [
    "Steps to reproduce Run the build again. Expected result", "A separate reply"
  ]);
});

test("preserves rendered capitalization when removing repeated inert or hint text", () => {
  const visible = node("Echo");
  const inert = node("Echo");
  inert.inert = true;
  const hint = node("Echo", { classList: ["MarkdownViewerHelpText__sample"] });
  const before = { nodeType: 3, nodeValue: "before " };
  const after = { nodeType: 3, nodeValue: " after" };
  const options = { style: { textTransform: "capitalize" } };
  const reply = node("Before Echo Echo After", { ...options, children: [before, visible, inert, after] });
  const description = node("Before Echo Echo After", { ...options, children: [before, visible, hint, after] });
  const metadata = extract("issues/7", { [issueBody]: [description] }, [reply]);

  assert.deepEqual({
    description: metadata.visibleContentPreview,
    replies: commentsOf(metadata)
  }, {
    description: "Before Echo After",
    replies: ["Before Echo After"]
  });
});

test("keeps the established PR body ahead of the new description fallback", () => {
  const existing = node("Primary visible PR description");
  const { message } = post("Second description view", {
    classList: ["js-comment"], id: "pullrequest-125"
  });
  const metadata = extract("pull/7", {
    ".js-issue-body": [existing],
    [currentDescription]: [message]
  }, [message, node("A separate reply")]);

  assert.equal(metadata.visibleContentPreview, "Primary visible PR description");
  assert.deepEqual(commentsOf(metadata), ["A separate reply"]);
});

test("keeps a visible PR description inside a boxless body match", () => {
  const existing = node("Visible PR description");
  const description = node(existing.innerText, { children: [existing] });
  const owner = node(existing.innerText, {
    classList: ["js-comment"], id: "pullrequest-124", children: [description]
  });
  const boxless = node(existing.innerText, { children: [owner], style: { display: "contents" } });
  boxless.checkVisibility = () => false;

  const metadata = extract("pull/7", {
    ".js-issue-body": [boxless, existing],
    [currentDescription]: [description]
  }, [description, node("A separate reply")]);

  assert.equal(metadata.visibleContentPreview, "Visible PR description");
  assert.deepEqual(commentsOf(metadata), ["A separate reply"]);
});

test("keeps a reply under a boxless Issue body match in the comments", () => {
  const { message, owner } = post("Reply inside a wrapper", { classList: ["react-issue-comment"] });
  const boxless = node(message.innerText, { children: [owner], style: { display: "contents" } });
  boxless.checkVisibility = () => false;

  const metadata = extract("issues/7", {
    [issueBody]: [boxless, message, node("Actual Issue body")]
  }, [message, node("Another reply")]);

  assert.equal(metadata.visibleContentPreview, "Actual Issue body");
  assert.deepEqual(commentsOf(metadata), ["Reply inside a wrapper", "Another reply"]);
});
