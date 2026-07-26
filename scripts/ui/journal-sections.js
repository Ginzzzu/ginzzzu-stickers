import {
  FLAGS,
  NS,
  STICKER_SECTION_ICONS
} from "../core/constants.js";

function getRootElement(html) {
  if (html instanceof HTMLElement) return html;
  if (html?.[0] instanceof HTMLElement) return html[0];
  return null;
}

function getJournalEntry(application) {
  const candidate = application?.entry
    || application?.document
    || application?.object
    || null;
  return candidate?.documentName === "JournalEntry" ? candidate : null;
}

function getSectionFlag(page) {
  return page?.getFlag?.(NS, FLAGS.section)
    || foundry.utils.getProperty(page?._source, `flags.${NS}.${FLAGS.section}`)
    || null;
}

function isStickerPage(page) {
  return !!(
    page?.getFlag?.(NS, FLAGS.page)
    || foundry.utils.getProperty(page?._source, `flags.${NS}.${FLAGS.page}`)
  );
}

function getSectionIcon(key) {
  return STICKER_SECTION_ICONS[key] || STICKER_SECTION_ICONS.default;
}

function createIconSlot(iconClass = null, { placeholder = false } = {}) {
  const slot = document.createElement("span");
  slot.className = "ginzzzu-sticker-journal-section-icon-slot";
  slot.setAttribute("aria-hidden", "true");

  if (placeholder) {
    slot.classList.add("is-placeholder");
  } else {
    const icon = document.createElement("i");
    icon.className = `${iconClass} ginzzzu-sticker-journal-section-icon`;
    slot.append(icon);
  }

  // Неразрывный пробел гарантирует визуальное отделение иконки от названия.
  slot.append(document.createTextNode("\u00A0"));
  return slot;
}

function findSidebarPageRows(root, page) {
  const selector = [
    `.journal-sidebar [data-page-id="${page.id}"]`,
    `[data-application-part="sidebar"] [data-page-id="${page.id}"]`,
    `.toc [data-page-id="${page.id}"]`
  ].join(",");
  return root.querySelectorAll(selector);
}

function findSidebarTitle(row) {
  return row.querySelector(".page-title, [data-action='goToPage'], a") || row;
}

function decorateSidebarPage(root, page, iconClass = null, { placeholder = false } = {}) {
  for (const row of findSidebarPageRows(root, page)) {
    const title = findSidebarTitle(row);
    if (title.querySelector(":scope > .ginzzzu-sticker-journal-section-icon-slot")) continue;

    title.classList.add("ginzzzu-sticker-journal-section-title");
    title.prepend(createIconSlot(iconClass, { placeholder }));
    row.classList.add("ginzzzu-sticker-journal-managed-page");
    if (!placeholder) row.classList.add("ginzzzu-sticker-journal-section");
  }
}

function decoratePageTitle(root, page, iconClass) {
  const selectors = [
    `[data-page-id="${page.id}"] .journal-page-header h1`,
    `[data-page-id="${page.id}"] .journal-page-header h2`,
    `[data-page-id="${page.id}"] header.page-header h1`,
    `[data-page-id="${page.id}"] header.page-header h2`
  ].join(",");

  for (const title of root.querySelectorAll(selectors)) {
    if (title.querySelector(":scope > .ginzzzu-sticker-journal-section-icon-slot")) continue;
    title.classList.add("ginzzzu-sticker-journal-section-title");
    title.prepend(createIconSlot(iconClass));
  }
}

export function decorateStickerJournalSections(application, html) {
  const root = getRootElement(html);
  const journal = getJournalEntry(application);
  if (!root || !journal?.pages) return;

  const pages = [...journal.pages];
  const hasSectionPages = pages.some(page => !!getSectionFlag(page)?.key);

  for (const page of pages) {
    const section = getSectionFlag(page);
    if (section?.key) {
      const iconClass = getSectionIcon(section.key);
      decorateSidebarPage(root, page, iconClass);
      decoratePageTitle(root, page, iconClass);
      continue;
    }

    // Пустой слот у страниц-стикеров сохраняет штатную разницу отступов
    // между уровнями Foundry: иконка раздела больше не «съедает» один уровень.
    if (hasSectionPages && isStickerPage(page)) {
      decorateSidebarPage(root, page, null, { placeholder: true });
    }
  }
}

export function registerJournalSectionDecorators() {
  Hooks.on("renderApplicationV2", decorateStickerJournalSections);
  Hooks.on("renderApplicationV1", decorateStickerJournalSections);
}
