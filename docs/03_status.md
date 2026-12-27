# Status

Last updated: 2026-12-03

## Current phase

Maintainer-controlled public OSS preview.

## Implemented

- Chrome Manifest V3 popup
- GitHub Issue and Pull Request Conversation URL classification limited to
  GitHub owner and repository name characters
- Source fields written only from validated repository, number, type, and URL
  values
- self-contained visible-page metadata injection
- page title, canonical source URL without query/fragment data, body
  preview, and visible comment snippets
- rendered-visibility checks that reject hidden, inert, transparent, or
  non-rendered body/comment elements
- explicit body selectors that skip hidden or empty matches and keep
  body content out of the comment snippets
- fail-closed injection-error behavior
- Markdown preview with limitation and review-before-sharing sections
- title provenance inside a Markdown-inert untrusted fence and blockquoted
  untrusted body/comment previews inside dynamically sized fenced code blocks
- Copy Markdown with immediate `Copied!` feedback and timed restoration
- local Markdown save without the Chrome Downloads API
- exact manifest-permission regression tests
- public-safe manual verification guide and result template

## Not implemented

- Pull Request Files changed or diff extraction
- complete comment or review-thread extraction
- GitHub Enterprise support
- GitHub API fallback
- automatic redaction or secret detection
- service worker
- packaged release or Chrome Web Store distribution

## Current permissions

- `activeTab`
- `scripting`
- `clipboardWrite`

There are no host permissions.

## Known risks and limits

- GitHub DOM changes can invalidate selectors.
- Visible-page previews are intentionally incomplete.
- Local save depends on normal browser Blob/download behavior.
- Exported Markdown can contain sensitive content visible in the browser.
- A previously reported popup-open delay was not reproduced as a product-code issue.

## Verification baseline

- automated test suite: 1302 tests at the tested revision
- exact commit `9ec7ca881e9c35c7df955090fb915988460620eb` and tree
  `917632b205baff30294d9c007231cf4543caed92` loaded with `Load unpacked` in an
  isolated headless Chrome for Testing 151.0.7922.34 profile on macOS 27.2.1
- completed public-safe receipt:
  [2026-12-03 exact-revision manual-flow verification](10_manual_verification_result_2026-12-03.md)
- earlier receipt:
  [2026-08-14 exact-revision manual-flow verification](09_manual_verification_result_2026-08-14.md)
- public-safe Issue check covering title fence, canonical URL, visible body,
  visible comments, Copy feedback, and local save
- public-safe Pull Request Conversation check covering title fence, canonical
  URL, visible body, visible comments, Copy feedback, and local save
- unsupported repository-root check with no Markdown and disabled Copy/save
- unsupported name-character check with no Markdown and disabled Copy/save
- manifest-permission check for `activeTab`, `scripting`, and `clipboardWrite`,
  with no host permissions

Verification results describe the tested revision only and are not a
production-readiness guarantee.

## Current product interpretation

The extension is a short orientation snapshot, not a faithful full-conversation
export. Body and comment previews are deliberately capped. State, labels,
complete bodies, full comment history, review threads, diffs, and check results
remain outside the current scope.

Maintainer Context Kit is a separate repository-aware workflow. There is no
automatic file import, stdin bridge, or shared runtime schema between the
projects.
