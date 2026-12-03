# Completed Manual-Flow Verification — 2026-12-03

This public-safe receipt records one completed verification run for the exact
revision below. It is evidence for the maintainer-controlled Load unpacked
preview, not a production-readiness or Chrome Web Store claim.

## Tested revision

- Repository: `Driedsandwich/github-web-context-exporter`
- Commit: `9ec7ca881e9c35c7df955090fb915988460620eb`
- Tree: `917632b205baff30294d9c007231cf4543caed92`

## Verification environment

- Observed at: 2026-12-03 12:41 JST
- Browser: Chrome for Testing 151.0.7922.34 (headless)
- OS: macOS 27.2.1 (build 26B131)
- Load method: `Load unpacked` through the Chrome DevTools Protocol
  `Extensions.loadUnpacked` command into a fresh isolated profile, from a
  `git archive` export of the tested commit
- Popup activation: `Extensions.triggerAction` on each tested tab through the
  Chrome DevTools Protocol
- Verifier role: an AI agent acting as the maintainer-authorized verification agent
- Normal Chrome profile used: no

## Public-safe pages

- Issue: <https://github.com/cli/cli/issues/13891>
- Pull Request Conversation: <https://github.com/cli/cli/pull/13892>
- Unsupported repository root: <https://github.com/cli/cli>
- Unsupported path whose repository segment contains a character outside
  GitHub repository names: `https://github.com/cli/cli)x/issues/13891`

## Completed results

| Check | Result | Observed behavior |
| --- | --- | --- |
| Load unpacked | Pass | The expected extension name and version loaded from the tested revision. |
| Issue metadata | Pass | Repository `cli/cli`, type `issue`, number `#13891`, title, canonical URL, body preview, and two visible comments were present. |
| Issue Markdown boundary | Pass | The title used the `Untrusted Page Title` fence; body and two visible comments used blockquoted inert fences. |
| Issue Copy | Pass | The clipboard content matched the preview; `Copied!` appeared and returned to `Copy Markdown`. |
| Issue local save | Pass | The saved Markdown content matched the preview. |
| Pull Request metadata | Pass | Repository `cli/cli`, type `pull request`, number `#13892`, title, canonical URL, body preview, and two visible comments were present. |
| Pull Request Markdown boundary | Pass | The title used the `Untrusted Page Title` fence; body and two visible comments used blockquoted inert fences. |
| Pull Request Copy | Pass | The clipboard content matched the preview; `Copied!` appeared and returned to `Copy Markdown`. |
| Pull Request local save | Pass | The saved Markdown content matched the preview. |
| Unsupported repository root | Pass | No Markdown was generated and Copy and Download remained disabled. |
| Unsupported name characters | Pass | The popup asked for a supported page, no Markdown was generated, and Copy and Download remained disabled. |
| Permissions | Pass | Permissions were exactly `activeTab`, `scripting`, and `clipboardWrite`; no host permissions or background were present. |

## Scope and limitations

- The run used public pages only. It did not inspect a private repository.
- The flow was driven through Chrome DevTools Protocol commands in a headless
  isolated browser; it was not an unaided human click-through.
- A temporary isolated-browser clipboard permission was granted to read back the
  copied text. The manifest permission posture was checked separately.
- The run verifies this exact commit and tree only. Later GitHub DOM or browser
  changes require a fresh receipt.
- The preview remains deliberately incomplete and requires human review before
  sharing.

## Decision

Pass for the stated maintainer-controlled Load unpacked preview scope. No
blocking failure was observed in this exact-revision run.
