# Changelog

All notable product changes will be recorded in this file.

## Unreleased — 0.1.0 preview baseline

- Added a Chrome Manifest V3 popup for supported GitHub Issue and Pull Request conversation pages.
- Added page title, source URL, body preview, and visible comment-snippet extraction.
- Added Markdown preview, Copy Markdown, and local Markdown save.
- Added fail-closed handling for metadata injection failures.
- Added unsupported-page safeguards and exact manifest-permission tests.
- Added immediate `Copied!` feedback with timed label restoration.
- Added public-safe manual verification guidance.
- Restricted body and comment extraction to visible `innerText` without hidden
  `textContent` fallback.
- Added page title provenance to Markdown output.
- Kept page titles inside a Markdown-inert untrusted-content fence.
- Canonicalized supported source URLs without query parameters or fragments.
- Added structural blockquote boundaries for untrusted body and comment
  previews.
- Added regression checks for hidden content, Markdown structure, background
  runtime absence, and external communication primitives.
- Limited supported owner and repository names to GitHub name characters, and
  wrote only validated values into the Markdown Source section.
- Stop export when the source URL changes between tab classification and
  metadata extraction.
- Skip hidden or empty body matches, use document order for visible comment
  snippets, and omit a UTF-16 surrogate pair when it crosses a preview limit.
- Preserve visible comments inside boxless body matches when the visible body is
  elsewhere, and preserve nested comments with distinct comment containers.
- Keep pull request descriptions out of the comment slots, preserve separate
  nested replies, and skip GitHub's empty-description hint in body previews.
- Preserve combining marks with their base character at preview boundaries.

This entry describes the source preview. It is not a release, tag, package, or
Chrome Web Store publication record.
