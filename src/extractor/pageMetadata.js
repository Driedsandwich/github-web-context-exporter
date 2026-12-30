export function extractVisiblePageMetadata() {
  // chrome.scripting.executeScript serializes only this function. Keep every
  // dependency inside the function so it also works in the injected world.
  const normalizeText = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
  const truncatePreview = (text, limit) => {
    if (text.length <= limit) {
      return text;
    }

    // Stop before the grapheme containing the first excluded UTF-16 code unit.
    const segments = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text);
    return text.slice(0, segments.containing(limit).index);
  };
  const isVisiblyRendered = (element) => {
    if (!element || element.hidden || element.closest?.("[hidden], [inert]")) {
      return false;
    }

    if (typeof element.checkVisibility === "function") {
      return element.checkVisibility({
        opacityProperty: true,
        visibilityProperty: true,
        contentVisibilityAuto: true
      });
    }

    const view = element.ownerDocument?.defaultView || document.defaultView;

    if (typeof view?.getComputedStyle === "function") {
      for (let current = element; current; current = current.parentElement) {
        const style = view.getComputedStyle(current);

        if (
          style.display === "none"
          || style.visibility === "hidden"
          || style.visibility === "collapse"
          || Number(style.opacity) === 0
        ) {
          return false;
        }
      }
    }

    return typeof element.getClientRects === "function"
      && element.getClientRects().length > 0;
  };
  const commentContainer = (element) => {
    const react = element.closest?.(".react-issue-comment");
    const legacy = element.closest?.(".js-comment");
    return react && legacy?.contains?.(react) ? react : legacy || react;
  };
  const isCommentContainer = (element) => element.matches?.(".react-issue-comment")
    || element.matches?.(".js-comment");
  const isDescriptionHint = (element) => Array.from(element.classList ?? [])
    .some((name) => name.startsWith("MarkdownViewerHelpText__"));
  const readVisibleText = (element, hasSeparateCommentBody, excludeDescriptionHint) => {
    if (!isVisiblyRendered(element) || excludeDescriptionHint?.(element)) {
      return "";
    }

    // innerText handles CSS, folding and line breaks but can include inert or
    // transparent text and the contents of an independent reply.
    const view = element.ownerDocument?.defaultView || document.defaultView;
    const read = (node) => {
      const closed = node.tagName === "DETAILS" && !node.open;
      const summary = closed && node.querySelector(":scope > summary");
      let edits;

      for (const child of node.childNodes ?? []) {
        if (child.nodeType !== 1 || (closed && child !== summary)) {
          continue;
        }

        const style = view.getComputedStyle(child);
        if (style.display === "none" || (style.contentVisibility === "hidden" && child.innerText === "")) {
          continue;
        }

        const excluded = child.hidden || child.inert || Number(style.opacity) === 0
          || style.contentVisibility === "hidden"
          || hasSeparateCommentBody(child)
          || excludeDescriptionHint?.(child);
        const text = excluded ? "" : read(child);
        if (text !== undefined) {
          edits ??= new Map();
          edits.set(child, text);
        }
      }

      if (!edits) {
        return undefined;
      }

      // Preserve the browser's rendering around each changed subtree.
      const original = node.innerText;
      let text = "";
      let offset = 0;
      for (const [child, replacement] of edits) {
        const span = child.innerText;
        const start = span && original?.indexOf(span, offset);
        if (!span || start == null || start < 0 || original.lastIndexOf(span) !== start) {
          offset = -1;
          break;
        }

        text += original.slice(offset, start) + replacement;
        offset = start + span.length;
      }
      if (offset >= 0) {
        return text + original.slice(offset);
      }

      // Repeated words around excluded content can often be disambiguated by matching the rendered
      // text of each sibling in DOM order. Keep the original case and spacing
      // from the browser. Fall back if the complete text cannot be matched.
      const readInOrder = () => {
        let matched = 0;
        let copied = 0;
        let result = "";
        for (const child of node.childNodes) {
          if (closed && child !== summary) {
            continue;
          }

          let value = "";
          if (child.nodeType === 3 && view.getComputedStyle(node).visibility === "visible") {
            value = child.nodeValue;
          }
          if (child.nodeType === 1 && view.getComputedStyle(child).display !== "none") {
            value = child.innerText;
          }
          let start = null;
          for (const character of value ?? "") {
            if (/\s/u.test(character)) {
              continue;
            }

            while (/\s/u.test(original[matched] ?? "")) {
              matched++;
            }
            const code = original.codePointAt(matched);
            if (code === undefined) {
              return undefined;
            }

            const rendered = String.fromCodePoint(code);
            if (rendered.toUpperCase() !== character.toUpperCase()) {
              return undefined;
            }

            start ??= matched;
            matched += rendered.length;
          }

          if (start !== null && edits.has(child)) {
            result += original.slice(copied, start) + edits.get(child);
            copied = matched;
          }
        }
        return /\S/u.test(original.slice(matched)) ? undefined : result + original.slice(copied);
      };
      const ordered = typeof original === "string" ? readInOrder() : undefined;
      if (ordered !== undefined) {
        return ordered;
      }

      // Equal or empty strings cannot identify their source. Walk the actual
      // children so identical text by another author stays in the preview.
      text = "";
      for (const child of node.childNodes) {
        if (closed && child !== summary) {
          continue;
        }
        if (child.nodeType === 3) {
          const style = view.getComputedStyle(node);
          if (style.visibility === "visible") {
            const value = child.nodeValue;
            if (style.textTransform === "uppercase") {
              text += value.toUpperCase();
            } else if (style.textTransform === "lowercase") {
              text += value.toLowerCase();
            } else {
              text += value;
            }
          }
        } else if (child.nodeType === 1) {
          const style = view.getComputedStyle(child);
          if (style.display === "none" || edits.get(child) === "") {
            continue;
          }
          const value = edits.get(child) ?? child.innerText ?? "";
          if (child.tagName === "BR" && style.visibility === "visible") {
            text += " ";
          } else {
            text += style.display.startsWith("inline") || style.display === "contents" ? value : ` ${value} `;
          }
        }
      }
      return text;
    };

    if (view?.getComputedStyle?.(element)?.contentVisibility === "hidden") {
      return "";
    }
    return normalizeText(read(element) ?? element.innerText);
  };
  const ownerPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
  const repoPattern = /^[A-Za-z0-9._-]{1,100}$/;
  const classifyPageKind = (path) => {
    const match = path.match(/^\/([^/]+)\/([^/]+)\/(issues|pull)\/\d+\/?$/);

    if (!match) {
      return null;
    }

    const [, owner, repo, kind] = match;
    const validRepo = repoPattern.test(repo) && repo !== "." && repo !== "..";

    if (!ownerPattern.test(owner) || !validRepo) {
      return null;
    }

    return kind === "pull" ? "pull request" : "issue";
  };

  const title = document.title?.trim() || "";
  const heading = normalizeText(document.querySelector("h1")?.innerText);
  const path = document.location.pathname;
  const pageKind = classifyPageKind(path);
  const canonicalUrl = pageKind
    ? `https://github.com${path.replace(/\/$/, "")}`
    : "";

  let visibleContentPreview = "";
  let visibleContentStatus = "not_applicable";
  const visibleComments = [];
  let visibleCommentsStatus = "not_applicable";

  if (pageKind) {
    const pullDescriptionSelector = '.js-comment[id^="pullrequest-"] .js-comment-body';
    const isPullDescription = (container) => pageKind === "pull request"
      && /^pullrequest-\d+$/.test(container?.id ?? "");
    const bodySelectors = [
      '#issue-body-viewer [data-testid="markdown-body"]',
      ".js-command-palette-pull-body .js-comment-body",
      ".js-issue-body",
      ...(pageKind === "pull request" ? [pullDescriptionSelector] : [])
    ];

    const bodyElements = new Set(bodySelectors.flatMap((selector) => {
      const matches = Array.from(document.querySelectorAll(selector));
      return selector === pullDescriptionSelector
        ? matches.filter((element) => isPullDescription(commentContainer(element)))
        : matches;
    }));
    const visibleBodyElements = new Set();
    const bodyElementsWithHints = new Set();
    const visibleBodyAncestors = new Set();
    const renderedBodyElements = new Set(Array.from(bodyElements).filter(isVisiblyRendered));
    const commentSelectors = [
      ".js-comment-body",
      ".comment-body",
      '.react-issue-comment [data-testid="markdown-body"]'
    ];
    const commentElements = document.querySelectorAll(commentSelectors.join(", "));
    let commentBodiesByContainer;
    const hasSeparateCommentBody = (element) => {
      if (!isCommentContainer(element)) {
        return false;
      }

      // A nested wrapper can also contain visible text with no body of its own.
      if (!commentBodiesByContainer) {
        commentBodiesByContainer = new Map();
        for (const comment of commentElements) {
          const container = commentContainer(comment);
          if (!container) {
            continue;
          }
          if (!commentBodiesByContainer.has(container)) {
            commentBodiesByContainer.set(container, []);
          }
          commentBodiesByContainer.get(container).push(comment);
        }
      }

      return commentBodiesByContainer.get(element)?.some((comment) => (
        isVisiblyRendered(comment) && normalizeText(comment.innerText)
      ));
    };

    const isWithinBody = (element, bodies, container) => {
      for (let current = element; current; current = current.parentElement) {
        if (bodies.has(current)) {
          return true;
        }
        if (current === container) {
          break;
        }
      }
      return false;
    };

    for (const bodyElement of bodyElements) {
      // Descendant selectors can also find the markdown of a separate reply.
      const container = commentContainer(bodyElement);
      // A boxless wrapper does not supersede an explicitly identified PR description.
      const outerBodyCandidates = isPullDescription(container) ? renderedBodyElements : bodyElements;
      if (container && isWithinBody(container.parentElement, outerBodyCandidates)) {
        bodyElements.delete(bodyElement);
        renderedBodyElements.delete(bodyElement);
        continue;
      }

      const text = readVisibleText(bodyElement, hasSeparateCommentBody, (child) => {
        if (!isDescriptionHint(child)) {
          return false;
        }
        bodyElementsWithHints.add(bodyElement);
        return true;
      });

      if (!text) {
        continue;
      }

      visibleBodyElements.add(bodyElement);

      if (visibleBodyElements.size === 1) {
        visibleContentPreview = truncatePreview(text, 280);
      }

      // An empty or hidden body placeholder should not hide a visible comment.
      for (
        let ancestor = bodyElement.parentElement;
        ancestor && !visibleBodyAncestors.has(ancestor);
        ancestor = ancestor.parentElement
      ) {
        visibleBodyAncestors.add(ancestor);
      }
    }

    visibleContentStatus = visibleContentPreview ? "available" : "unavailable";

    // A visible body can have an empty preview if its first grapheme exceeds the limit.
    const bodyElementsToExclude = visibleBodyElements.size
      ? new Set([...visibleBodyElements, ...bodyElementsWithHints])
      : bodyElements;
    const capturedCommentElements = [];

    for (const element of commentElements) {
      const container = commentContainer(element);

      if (
        visibleBodyAncestors.has(element)
        || isWithinBody(element, bodyElementsToExclude, container)
        || capturedCommentElements.some((captured) => (
          captured.element.contains?.(element)
          && (!container || captured.container === container)
        ))
      ) {
        continue;
      }

      const preview = truncatePreview(readVisibleText(element, hasSeparateCommentBody), 320);

      if (preview) {
        capturedCommentElements.push({ element, container });
        visibleComments.push(preview);

        if (visibleComments.length === 5) {
          break;
        }
      }
    }

    visibleCommentsStatus = visibleComments.length > 0 ? "available" : "unavailable";
  }

  return {
    title,
    heading,
    url: canonicalUrl,
    visibleContentPreview,
    visibleContentStatus,
    visibleComments,
    visibleCommentsStatus
  };
}
