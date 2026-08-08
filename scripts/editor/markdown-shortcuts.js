import { CHECKLIST_CLASS } from "../core/constants.js";
import { createChecklistItemId } from "../core/utils.js";

const BLOCK_SELECTOR = "p, div";
const BLOCKING_ANCESTOR_SELECTOR = "li, ul, ol, blockquote, table, pre, h1, h2, h3, h4, h5, h6";


function parseChecklistItemShortcut(value) {
  const marker = String(value ?? "");
  if (/^\[ \]$/.test(marker)) return { checked: false };
  if (/^\[[xX]\]$/.test(marker)) return { checked: true };
  return null;
}

export function parseMarkdownBlockShortcut(value) {
  const marker = String(value ?? "");

  const headingMatch = marker.match(/^(#{1,4})$/);
  if (headingMatch) {
    return {
      type: "heading",
      level: headingMatch[1].length
    };
  }

  if (/^- \[ \]$/.test(marker)) {
    return { type: "checklist", checked: false };
  }

  if (/^- \[[xX]\]$/.test(marker)) {
    return { type: "checklist", checked: true };
  }

  if (marker === "-" || marker === "*") return { type: "unordered-list" };
  if (marker === "1.") return { type: "ordered-list" };
  if (marker === ">") return { type: "blockquote" };
  return null;
}

function getSelectionRange(content) {
  const selection = window.getSelection?.();
  if (!selection?.rangeCount || !selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const container = range.startContainer;
  if (container === content || content.contains(container)) return range;
  return null;
}

function getElementFromNode(node) {
  if (!node) return null;
  return node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
}

function getBlockContext(content, range) {
  const startNode = range.startContainer;
  const startElement = getElementFromNode(startNode);
  if (!startElement) return null;

  if (startElement.closest(BLOCKING_ANCESTOR_SELECTOR)) return null;

  const block = startElement.closest(BLOCK_SELECTOR);
  if (block && block !== content && content.contains(block)) {
    if (block.parentElement?.closest?.(BLOCKING_ANCESTOR_SELECTOR)) return null;
    return { node: block, textRoot: block };
  }

  let topNode = startNode;
  while (topNode?.parentNode && topNode.parentNode !== content) topNode = topNode.parentNode;
  if (!topNode || topNode.parentNode !== content) return null;

  if (topNode.nodeType === Node.TEXT_NODE) {
    return { node: topNode, textRoot: topNode };
  }

  if (topNode.nodeType === Node.ELEMENT_NODE) {
    const element = topNode;
    if (element.matches?.(BLOCKING_ANCESTOR_SELECTOR)) return null;
    if (element.matches?.(BLOCK_SELECTOR)) return { node: element, textRoot: element };
  }

  return null;
}

function getTextAroundCaret(context, range) {
  const root = context.textRoot;
  if (root.nodeType === Node.TEXT_NODE) {
    if (range.startContainer !== root) return null;
    const text = String(root.nodeValue || "");
    return {
      before: text.slice(0, range.startOffset),
      after: text.slice(range.startOffset)
    };
  }

  const beforeRange = document.createRange();
  beforeRange.selectNodeContents(root);
  beforeRange.setEnd(range.startContainer, range.startOffset);

  const afterRange = document.createRange();
  afterRange.selectNodeContents(root);
  afterRange.setStart(range.startContainer, range.startOffset);

  return {
    before: beforeRange.toString(),
    after: afterRange.toString()
  };
}


function getChecklistItemContext(content, range) {
  const startElement = getElementFromNode(range.startContainer);
  const item = startElement?.closest?.("li");
  if (!item || !content.contains(item)) return null;

  const list = item.parentElement;
  if (!list || list.tagName !== "UL" || !content.contains(list)) return null;

  // A plain Markdown "- " shortcut creates a one-item unordered list.
  // Only promote a plain list automatically while it still contains that
  // single item, so typing [ ] inside an established bullet list does not
  // unexpectedly turn all of its existing items into checklist entries.
  if (!list.classList.contains(CHECKLIST_CLASS) && list.children.length !== 1) return null;

  const beforeRange = document.createRange();
  beforeRange.selectNodeContents(item);
  beforeRange.setEnd(range.startContainer, range.startOffset);

  const afterRange = document.createRange();
  afterRange.selectNodeContents(item);
  afterRange.setStart(range.startContainer, range.startOffset);

  return {
    item,
    list,
    before: beforeRange.toString(),
    after: afterRange.toString()
  };
}

function promoteListItemToChecklist(context, checked) {
  const { item, list } = context;
  list.classList.add(CHECKLIST_CLASS);
  item.dataset.threeoCheckId ||= createChecklistItemId();
  item.dataset.threeoChecked = checked ? "true" : "false";
  item.classList.toggle("is-checked", checked);
  item.replaceChildren(document.createElement("br"));

  const selection = window.getSelection?.();
  if (!selection) return true;
  const caret = document.createRange();
  caret.selectNodeContents(item);
  caret.collapse(true);
  selection.removeAllRanges();
  selection.addRange(caret);
  return true;
}

function createEmptyEditableBlock(tagName) {
  const block = document.createElement(tagName);
  block.append(document.createElement("br"));
  return { root: block, caretTarget: block };
}

function createListBlock(tagName) {
  const list = document.createElement(tagName);
  const item = document.createElement("li");
  item.append(document.createElement("br"));
  list.append(item);
  return { root: list, caretTarget: item };
}

function createChecklistBlock(checked) {
  const list = document.createElement("ul");
  list.className = CHECKLIST_CLASS;

  const item = document.createElement("li");
  item.dataset.threeoCheckId = createChecklistItemId();
  item.dataset.threeoChecked = checked ? "true" : "false";
  item.classList.toggle("is-checked", checked);
  item.append(document.createElement("br"));
  list.append(item);

  return { root: list, caretTarget: item };
}

function createShortcutReplacement(shortcut) {
  switch (shortcut.type) {
    case "heading":
      return createEmptyEditableBlock(`h${shortcut.level}`);
    case "unordered-list":
      return createListBlock("ul");
    case "ordered-list":
      return createListBlock("ol");
    case "blockquote":
      return createEmptyEditableBlock("blockquote");
    case "checklist":
      return createChecklistBlock(shortcut.checked);
    default:
      return null;
  }
}

function replaceShortcutContext(context, replacement) {
  const parent = context.node.parentNode;
  if (!parent) return false;
  parent.replaceChild(replacement.root, context.node);

  const selection = window.getSelection?.();
  if (!selection) return true;
  const caret = document.createRange();
  caret.selectNodeContents(replacement.caretTarget);
  caret.collapse(true);
  selection.removeAllRanges();
  selection.addRange(caret);
  return true;
}

export function createMarkdownShortcutController({ onChange } = {}) {
  const boundContents = new WeakSet();

  function bind(element, content) {
    if (!element || !content || boundContents.has(content)) return;
    boundContents.add(content);

    content.addEventListener("beforeinput", event => {
      if (!element.classList.contains("is-editing")) return;
      if (event.inputType !== "insertText" || event.data !== " ") return;
      if (event.isComposing) return;

      const range = getSelectionRange(content);
      if (!range) return;

      // "- " is intentionally converted to a normal unordered list first.
      // If the user continues typing "[ ] " or "[x] " in that first item,
      // promote it to the module's interactive checklist without delaying the
      // ordinary list shortcut.
      const checklistContext = getChecklistItemContext(content, range);
      if (checklistContext && checklistContext.after.length === 0) {
        const checklistShortcut = parseChecklistItemShortcut(checklistContext.before);
        if (checklistShortcut) {
          event.preventDefault();
          if (!promoteListItemToChecklist(checklistContext, checklistShortcut.checked)) return;
          onChange?.(element);
          return;
        }
      }

      const context = getBlockContext(content, range);
      if (!context) return;
      const text = getTextAroundCaret(context, range);
      if (!text || text.after.length > 0) return;

      const shortcut = parseMarkdownBlockShortcut(text.before);
      if (!shortcut) return;

      const replacement = createShortcutReplacement(shortcut);
      if (!replacement) return;

      event.preventDefault();
      if (!replaceShortcutContext(context, replacement)) return;
      onChange?.(element);
    });
  }

  return { bind };
}
