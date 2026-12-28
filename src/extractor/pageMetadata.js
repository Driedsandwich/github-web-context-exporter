export function extractVisiblePageMetadata() {
  // chrome.scripting.executeScript serializes only this function. Keep every
  // dependency inside the function so it also works in the injected world.
  const normalizeText = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
  const truncatePreview = (text, limit) => {
    const boundary = text.charCodeAt(limit - 1);
    const splitsSurrogatePair = boundary >= 0xD800 && boundary <= 0xDBFF
      && text.charCodeAt(limit) >= 0xDC00 && text.charCodeAt(limit) <= 0xDFFF;
    return text.slice(0, splitsSurrogatePair ? limit - 1 : limit);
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
  const readVisibleText = (element) => (
    isVisiblyRendered(element) ? normalizeText(element.innerText) : ""
  );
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
    const bodySelectors = [
      '#issue-body-viewer [data-testid="markdown-body"]',
      ".js-command-palette-pull-body .js-comment-body",
      ".js-issue-body"
    ];

    const bodyElements = new Set(bodySelectors.flatMap((selector) => [
      ...document.querySelectorAll(selector)
    ]));
    const visibleBodyElements = new Set();
    const visibleBodyAncestors = new Set();

    for (const bodyElement of bodyElements) {
      const text = readVisibleText(bodyElement);

      if (!text) {
        continue;
      }

      visibleBodyElements.add(bodyElement);

      if (!visibleContentPreview) {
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

    // Keep possible body descendants out of the comments when the body is unavailable.
    const bodyElementsToExclude = visibleContentPreview ? visibleBodyElements : bodyElements;
    const isWithinBody = (element) => {
      for (let current = element; current; current = current.parentElement) {
        if (bodyElementsToExclude.has(current)) {
          return true;
        }
      }

      return false;
    };
    const commentSelectors = [
      ".js-comment-body",
      ".comment-body",
      '.react-issue-comment [data-testid="markdown-body"]'
    ];
    const capturedCommentElements = [];

    for (const element of document.querySelectorAll(commentSelectors.join(", "))) {
      const container = element.closest?.(".react-issue-comment");

      if (
        visibleBodyAncestors.has(element)
        || isWithinBody(element)
        || capturedCommentElements.some((captured) => (
          captured.element.contains?.(element)
          && (!container || !captured.container || captured.container === container)
        ))
      ) {
        continue;
      }

      const text = readVisibleText(element);

      if (text) {
        capturedCommentElements.push({ element, container });
        visibleComments.push(truncatePreview(text, 320));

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
