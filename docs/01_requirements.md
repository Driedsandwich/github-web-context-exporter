# Requirements

## Supported pages

```text
https://github.com/<owner>/<repo>/issues/<number>
https://github.com/<owner>/<repo>/pull/<number>
```

Pull Request support is limited to the Conversation page.

`<owner>` must use only ASCII letters, digits, `-`, and `_`, and start with a
letter or digit. `<repo>` must use only ASCII letters, digits, `.`, `-`, and
`_`, and must not be `.` or `..`. Both are at most 100 characters. Paths with
other characters are treated as unsupported pages.

## Unsupported pages

- Pull Request Files changed pages
- Pull Request commits pages
- Issue and Pull Request list pages
- repository root pages
- GitHub Actions, Projects, and Discussions pages
- GitHub Enterprise domains

## Exported source fields

- repository owner and name
- Issue or Pull Request number
- page type
- canonical source URL without query parameters or fragments
- export timestamp
- exporter name

Repository, number, type, and URL are written only when they match the
supported page shape; otherwise the field shows `Unavailable`.

## Visible-page preview fields

- page title inside a Markdown-inert untrusted-content fence
- visible body preview from the first visible, nonempty match in selector
  priority order, or an explicit unavailable fallback
- visible comment snippets in document order or an explicit unavailable fallback
- body and comment previews structurally marked as untrusted page content and kept Markdown-inert inside dynamically sized fenced code blocks

The preview does not claim complete state, label, body, comment, review,
diff, check, or files-changed coverage.

## Markdown sections

- `# GitHub Issue Context` or `# GitHub Pull Request Context`
- `## Source`
- `## Limitations`
- `## Review Before Sharing`
- `## Untrusted Page Title`
- `## Body Preview`
- `## Visible Comments Preview`
- `## Suggested Next Use`

## User actions

- `Copy Markdown`
- `Download Markdown`

## Failure behavior

- Unsupported pages produce no Markdown and keep Copy and Download disabled.
- Metadata injection exceptions, missing results, and a source URL that does
  not match the classified page show an explicit extraction failure.
- Injection failures produce no Markdown and keep Copy and Download disabled.
- Missing selector content is an explicit fallback, not an injection failure.

## Privacy and network boundary

- no external transmission
- no GitHub API
- no external LLM API
- no analytics or cloud sync
- no GitHub write operation
- manual review required before sharing exported Markdown
- no automatic transfer to Maintainer Context Kit
