import {
  CHECKLIST_CLASS,
  FLAGS,
  NS
} from "../core/constants.js";
import { moduleState } from "../core/state.js";
import {
  i18n,
  isStickerSectionHeading,
  normalizeStickerContentMarkup,
  sanitizeShareConfig
} from "../core/utils.js";

const INTRO_SECTION_ID = "__intro__";
const CONTENT_SECTION_ID = "__content__";

export function createContentVisibility({
  updateSticker,
  refreshStickerElement,
  refreshStickerCatalog,
  scheduleShareBroadcast
}) {
  function getSafeSourceHTML(pageOrHTML) {
    const source = typeof pageOrHTML === "string"
      ? pageOrHTML
      : String(pageOrHTML?.text?.content ?? "");
    const cleaned = globalThis.foundry?.utils?.cleanHTML
      ? foundry.utils.cleanHTML(source)
      : source;
    const container = document.createElement("div");
    container.innerHTML = normalizeStickerContentMarkup(cleaned);
    for (const secret of container.querySelectorAll('section.secret, .secret, [data-visibility="gm"], script, style')) {
      secret.remove();
    }
    for (const editable of container.querySelectorAll("[contenteditable]")) editable.removeAttribute("contenteditable");
    return container.innerHTML;
  }

  function isHeadingNode(node) {
    return node?.nodeType === Node.ELEMENT_NODE && isStickerSectionHeading(node);
  }

  function hasMeaningfulContent(nodes) {
    const wrapper = document.createElement("div");
    for (const node of nodes) wrapper.append(node.cloneNode(true));
    return Boolean(wrapper.textContent?.trim() || wrapper.querySelector("img, table, ul, ol, hr, a"));
  }

  function getChecklistItemLabel(item) {
    const clone = item.cloneNode(true);
    for (const button of clone.querySelectorAll("button")) button.remove();
    return String(clone.textContent || "").trim() || i18n("CONTENT_VISIBILITY.UNNAMED_ITEM");
  }

  function buildContentStructure(html) {
    const container = document.createElement("div");
    container.innerHTML = getSafeSourceHTML(String(html ?? ""));
    const children = [...container.childNodes];
    const hasHeadings = children.some(isHeadingNode);
    const sections = [];
    let current = null;

    const startSyntheticSection = id => {
      const section = {
        id,
        label: i18n(id === INTRO_SECTION_ID
          ? "CONTENT_VISIBILITY.INTRO_SECTION"
          : "CONTENT_VISIBILITY.CONTENT_SECTION"),
        heading: null,
        nodes: [],
        checklistItems: []
      };
      sections.push(section);
      current = section;
      return section;
    };

    if (!hasHeadings) startSyntheticSection(CONTENT_SECTION_ID);

    for (const node of children) {
      if (isHeadingNode(node)) {
        const id = String(node.dataset.threeoSectionId || "").trim();
        current = {
          id,
          label: String(node.textContent || "").trim() || i18n("CONTENT_VISIBILITY.UNNAMED_SECTION"),
          heading: node.cloneNode(true),
          nodes: [],
          checklistItems: []
        };
        sections.push(current);
        continue;
      }

      if (!current) current = startSyntheticSection(INTRO_SECTION_ID);
      current.nodes.push(node.cloneNode(true));
    }

    for (const section of sections) {
      const wrapper = document.createElement("div");
      for (const node of section.nodes) wrapper.append(node.cloneNode(true));
      section.checklistItems = [...wrapper.querySelectorAll(`.${CHECKLIST_CLASS} > li[data-threeo-check-id]`)]
        .map(item => ({
          id: String(item.dataset.threeoCheckId || "").trim(),
          label: getChecklistItemLabel(item)
        }))
        .filter(item => item.id);
    }

    return sections.filter(section => section.heading || hasMeaningfulContent(section.nodes));
  }

  function cloneSelectedChecklist(list, selectedItemIds) {
    const selected = new Set(selectedItemIds);
    const clone = list.cloneNode(true);
    for (const item of [...clone.querySelectorAll(`:scope > li[data-threeo-check-id]`)]) {
      if (!selected.has(String(item.dataset.threeoCheckId || ""))) item.remove();
    }
    return clone.querySelector(`:scope > li[data-threeo-check-id]`) ? clone : null;
  }

  function getSelectedChecklistFragments(nodes, selectedItemIds) {
    const fragments = [];
    for (const node of nodes) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      const lists = node.matches?.(`.${CHECKLIST_CLASS}`)
        ? [node]
        : [...node.querySelectorAll(`.${CHECKLIST_CLASS}`)];
      for (const list of lists) {
        const filtered = cloneSelectedChecklist(list, selectedItemIds);
        if (filtered) fragments.push(filtered);
      }
    }
    return fragments;
  }

  function stripInternalSectionIds(html) {
    const container = document.createElement("div");
    container.innerHTML = String(html ?? "");
    for (const heading of container.querySelectorAll("[data-threeo-section-id]")) {
      heading.removeAttribute("data-threeo-section-id");
    }
    return container.innerHTML;
  }

  function filterPublicContent(html, shareConfig) {
    const share = sanitizeShareConfig(shareConfig);
    const safeHTML = getSafeSourceHTML(String(html ?? ""));
    if (share.contentMode !== "partial") return stripInternalSectionIds(safeHTML);

    const publicSections = new Set(share.publicSectionIds);
    const publicItems = new Set(share.publicChecklistItemIds);
    const output = document.createElement("div");

    for (const section of buildContentStructure(safeHTML)) {
      const showWholeSection = publicSections.has(section.id);
      const selectedItems = section.checklistItems
        .map(item => item.id)
        .filter(id => publicItems.has(id));
      if (!showWholeSection && !selectedItems.length) continue;

      if (section.heading) output.append(section.heading.cloneNode(true));
      if (showWholeSection) {
        for (const node of section.nodes) output.append(node.cloneNode(true));
      } else {
        for (const fragment of getSelectedChecklistFragments(section.nodes, selectedItems)) {
          output.append(fragment);
        }
      }
    }

    return stripInternalSectionIds(output.innerHTML);
  }

  function getPublicSharedContent(page) {
    const meta = page?.getFlag?.(NS, FLAGS.page) || {};
    return filterPublicContent(String(page?.text?.content ?? ""), meta.share);
  }

  async function saveContentVisibility(page, values, { refresh = true } = {}) {
    const current = sanitizeShareConfig(page?.getFlag?.(NS, FLAGS.page)?.share);
    const next = sanitizeShareConfig({ ...current, ...values });
    moduleState.editor.locallyUpdatingPageIds.add(page.id);
    try {
      await updateSticker(page, { share: next });
    } finally {
      moduleState.editor.locallyUpdatingPageIds.delete(page.id);
    }
    scheduleShareBroadcast?.();
    refreshStickerCatalog?.();
    if (refresh) await refreshStickerElement?.(page);
    return next;
  }

  function createQuickVisibilityButton({ selected, title, sectionId = "", itemId = "" }) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "threeo-content-visibility__quick";
    button.classList.toggle("is-public", selected);
    if (sectionId) button.dataset.publicSectionId = sectionId;
    if (itemId) button.dataset.publicChecklistItemId = itemId;
    button.title = title;
    button.setAttribute("aria-label", title);
    button.setAttribute("aria-pressed", selected ? "true" : "false");
    button.innerHTML = `<i class="fa-solid ${selected ? "fa-eye" : "fa-eye-slash"}" aria-hidden="true"></i>`;
    return button;
  }

  async function toggleQuickVisibility(page, button, content) {
    const meta = page?.getFlag?.(NS, FLAGS.page) || {};
    const current = sanitizeShareConfig(meta.share);
    const sections = new Set(current.publicSectionIds);
    const items = new Set(current.publicChecklistItemIds);
    const sectionId = String(button.dataset.publicSectionId || "");
    const itemId = String(button.dataset.publicChecklistItemId || "");
    const set = sectionId ? sections : items;
    const id = sectionId || itemId;
    if (!id) return;
    if (set.has(id)) set.delete(id);
    else set.add(id);

    const next = await saveContentVisibility(page, {
      contentMode: "partial",
      publicSectionIds: [...sections],
      publicChecklistItemIds: [...items]
    }, { refresh: false });
    decorateMasterContentVisibility(content.closest?.(".threeo-sticker"), page, next);
  }

  function getContainingSectionId(node, content) {
    let top = node;
    while (top?.parentElement && top.parentElement !== content) top = top.parentElement;
    for (let sibling = top?.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
      if (sibling.matches?.("[data-threeo-section-id]")) {
        return String(sibling.dataset.threeoSectionId || "");
      }
    }
    return content.querySelector("[data-threeo-section-id]") ? INTRO_SECTION_ID : CONTENT_SECTION_ID;
  }

  function decorateMasterContentVisibility(stickerElement, page, shareOverride = null) {
    const content = stickerElement?.querySelector?.(".threeo-sticker__content");
    if (!content || !page) return;
    for (const previous of content.querySelectorAll(".threeo-content-visibility__quick")) previous.remove();

    const meta = page.getFlag(NS, FLAGS.page) || {};
    const share = sanitizeShareConfig(shareOverride || meta.share);
    const showControls = share.enabled && share.contentMode === "partial";
    content.classList.toggle("has-content-visibility-controls", showControls);
    if (!showControls || stickerElement.classList.contains("is-editing")) return;

    const publicSections = new Set(share.publicSectionIds);
    const publicItems = new Set(share.publicChecklistItemIds);
    const bind = button => button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      button.disabled = true;
      toggleQuickVisibility(page, button, content).catch(error => {
        console.error(i18n("LOG.ACTION_FAILED"), error);
        ui.notifications?.error?.(i18n("ERRORS.ACTION_FAILED"));
      }).finally(() => {
        if (button.isConnected) button.disabled = false;
      });
    });

    for (const heading of content.querySelectorAll(`[data-threeo-section-id]`)) {
      const id = String(heading.dataset.threeoSectionId || "");
      if (!id) continue;
      const selected = publicSections.has(id);
      const button = createQuickVisibilityButton({
        selected,
        sectionId: id,
        title: i18n(selected ? "CONTENT_VISIBILITY.QUICK_HIDE_SECTION" : "CONTENT_VISIBILITY.QUICK_SHOW_SECTION")
      });
      heading.classList.add("threeo-content-visibility__host");
      heading.append(button);
      bind(button);
    }

    for (const item of content.querySelectorAll(`.${CHECKLIST_CLASS} > li[data-threeo-check-id]`)) {
      const id = String(item.dataset.threeoCheckId || "");
      if (!id) continue;
      const sectionId = getContainingSectionId(item, content);
      const inherited = publicSections.has(sectionId);
      const selected = inherited || publicItems.has(id);
      const button = createQuickVisibilityButton({
        selected,
        itemId: id,
        title: i18n(inherited
          ? "CONTENT_VISIBILITY.ITEM_INCLUDED_BY_SECTION"
          : (selected ? "CONTENT_VISIBILITY.QUICK_HIDE_ITEM" : "CONTENT_VISIBILITY.QUICK_SHOW_ITEM"))
      });
      button.disabled = inherited;
      item.classList.add("threeo-content-visibility__host");
      item.append(button);
      if (!inherited) bind(button);
    }
  }

  return Object.freeze({
    getPublicSharedContent,
    decorateMasterContentVisibility
  });
}
