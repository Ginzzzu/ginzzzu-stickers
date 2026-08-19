import {
  DEFAULT_HEIGHT,
  FLAGS,
  MIN_WIDTH,
  NS,
  SETTINGS,
  STICKER_LABEL_ICONS
} from "../core/constants.js";
import {
  getStickerTemplateDefinitions,
  i18n,
  isGM,
  normalizeStickerContentMarkup,
  sanitizeColor,
  sanitizeFontSize,
  sanitizeHighlightColor,
  sanitizeLabels,
  sanitizeUiMode
} from "../core/utils.js";

const TEMPLATE_SCHEMA_VERSION = 1;
const TEMPLATE_SECTION_SCHEMA_VERSION = 1;
const TEMPLATE_SOURCE_BUILTIN = "builtin";
const TEMPLATE_SOURCE_CUSTOM = "custom";
const DEFAULT_TEMPLATE_ICON = "fa-solid fa-note-sticky";
const SORT_STEP = Number(globalThis.CONST?.SORT_INTEGER_DENSITY) || 100000;

function getCollectionDocuments(collection) {
  if (!collection) return [];
  if (Array.isArray(collection)) return [...collection];
  if (Array.isArray(collection.contents)) return [...collection.contents];
  try {
    return [...collection];
  } catch (_error) {
    return [];
  }
}

function getPageCategoryId(page) {
  const value = page?.category ?? page?._source?.category ?? null;
  return value ? String(value).trim() : null;
}

function getPageSort(page) {
  const value = Number(page?.sort ?? page?._source?.sort ?? 0);
  return Number.isFinite(value) ? value : 0;
}

function normalizeTemplateName(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function getTemplateNameKey(value) {
  return normalizeTemplateName(value).toLocaleLowerCase();
}

function prepareTemplateContent(html) {
  const container = document.createElement("div");
  container.innerHTML = normalizeStickerContentMarkup(String(html ?? ""));

  for (const item of container.querySelectorAll("li[data-threeo-check-id], li[data-threeo-checked], li.is-checked")) {
    item.removeAttribute("data-threeo-check-id");
    item.removeAttribute("data-threeo-checked");
    item.classList.remove("is-checked");
    if (!item.getAttribute("class")?.trim()) item.removeAttribute("class");
  }

  for (const section of container.querySelectorAll("[data-threeo-section-id]")) {
    section.removeAttribute("data-threeo-section-id");
  }

  return container.innerHTML;
}

function sanitizeTemplateColor(value) {
  if (value === null || value === undefined || value === "") return null;
  return sanitizeColor(value);
}

function sanitizeTemplateIcon(icon, labels = []) {
  const normalized = String(icon || "").trim();
  if (/^fa-(?:solid|regular|brands)\s+fa-[a-z0-9-]+$/i.test(normalized)) return normalized;
  const labelIcon = sanitizeLabels(labels)
    .map(label => STICKER_LABEL_ICONS[label])
    .find(Boolean);
  return labelIcon || DEFAULT_TEMPLATE_ICON;
}

function sanitizeTemplateDimension(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return fallback;
  return Math.round(number);
}

export function createStickerTemplateRepository({
  ensureJournal,
  getJournalFromWorld,
  getTemplateFlag,
  isStickerTemplatePage,
  resolveStickerPage,
  getStickerTemplateSize
}) {
  let ensurePromise = null;

  function getTemplateSectionFlag(page) {
    return page?.getFlag?.(NS, FLAGS.templateSection)
      || foundry.utils.getProperty(page?._source, `flags.${NS}.${FLAGS.templateSection}`)
      || null;
  }

  function isTemplateSectionPage(page) {
    return page?.type === "text" && getTemplateSectionFlag(page)?.key === "templates";
  }

  function getStickerSectionFlag(page) {
    return page?.getFlag?.(NS, FLAGS.section)
      || foundry.utils.getProperty(page?._source, `flags.${NS}.${FLAGS.section}`)
      || null;
  }

  function getRootSectionPage(journal) {
    return getJournalPages(journal)
      .filter(page => getStickerSectionFlag(page)?.key === "root")
      .sort((a, b) => getPageSort(a) - getPageSort(b))[0] || null;
  }

  function getJournalPages(journal) {
    return getCollectionDocuments(journal?.pages);
  }

  function getRawTemplatePages(journal) {
    return getJournalPages(journal).filter(isStickerTemplatePage);
  }

  function getStoredTemplateJournalId() {
    try {
      return String(game.settings.get(NS, SETTINGS.templateJournalId) || "").trim();
    } catch (_error) {
      return "";
    }
  }

  function getTemplateJournalFromWorld() {
    const storedId = getStoredTemplateJournalId();
    const stored = storedId ? game.journal?.get(storedId) : null;
    if (stored) return stored;

    const active = getJournalFromWorld();
    if (active && getRawTemplatePages(active).length) return active;

    const existing = getCollectionDocuments(game.journal)
      .find(journal => getRawTemplatePages(journal).length > 0);
    return existing || active || null;
  }

  async function rememberTemplateJournal(journal) {
    if (!journal?.id || !isGM()) return journal || null;
    const storedId = getStoredTemplateJournalId();
    if (storedId !== journal.id) {
      await game.settings.set(NS, SETTINGS.templateJournalId, journal.id);
    }
    return journal;
  }

  async function ensureTemplateJournal({ create = true } = {}) {
    let journal = getTemplateJournalFromWorld();
    if (!journal && create) journal = await ensureJournal({ create: true });
    if (journal) await rememberTemplateJournal(journal);
    return journal || null;
  }

  function getTemplatePages(journal = getTemplateJournalFromWorld()) {
    return getRawTemplatePages(journal)
      .sort((a, b) => {
        const aMeta = getTemplateFlag(a) || {};
        const bMeta = getTemplateFlag(b) || {};
        const orderDifference = Number(aMeta.order ?? Number.MAX_SAFE_INTEGER)
          - Number(bMeta.order ?? Number.MAX_SAFE_INTEGER);
        if (orderDifference) return orderDifference;
        return getPageSort(a) - getPageSort(b);
      });
  }

  function normalizeTemplateRecord(page) {
    if (!page) return null;
    const meta = getTemplateFlag(page) || {};
    const builtinKey = String(meta.builtinKey || "").trim() || null;
    const source = builtinKey ? TEMPLATE_SOURCE_BUILTIN : TEMPLATE_SOURCE_CUSTOM;
    const labels = sanitizeLabels(meta.labels);
    return {
      id: page.id,
      templateId: String(meta.templateId || (builtinKey ? `builtin:${builtinKey}` : `custom:${page.id}`)),
      source,
      builtinKey,
      name: normalizeTemplateName(page.name) || i18n("DEFAULTS.EMPTY"),
      stickerName: normalizeTemplateName(meta.stickerName) || normalizeTemplateName(page.name) || i18n("DEFAULTS.NEW_TITLE"),
      content: String(page.text?.content ?? ""),
      icon: sanitizeTemplateIcon(meta.icon, labels),
      color: sanitizeTemplateColor(meta.color),
      fontSize: sanitizeFontSize(meta.fontSize),
      highlightColor: sanitizeHighlightColor(meta.highlightColor),
      labels,
      uiMode: meta.uiMode ? sanitizeUiMode(meta.uiMode) : null,
      width: sanitizeTemplateDimension(meta.width, null),
      height: sanitizeTemplateDimension(meta.height, null),
      visible: meta.visible !== false,
      isDefault: meta.isDefault === true,
      order: Number.isFinite(Number(meta.order)) ? Number(meta.order) : Number(page.sort || 0),
      page
    };
  }

  function getStickerTemplates({ visibleOnly = false } = {}) {
    const templates = getTemplatePages()
      .map(normalizeTemplateRecord)
      .filter(Boolean);
    return visibleOnly ? templates.filter(template => template.visible) : templates;
  }

  function resolveStickerTemplate(identifier) {
    if (identifier?.page && isStickerTemplatePage(identifier.page)) return identifier;
    if (isStickerTemplatePage(identifier)) return normalizeTemplateRecord(identifier);

    const key = String(identifier || "").trim();
    if (!key) return null;
    return getStickerTemplates().find(template => (
      template.id === key
      || template.templateId === key
      || template.builtinKey === key
    )) || null;
  }

  function getDefaultStickerTemplate() {
    const visible = getStickerTemplates({ visibleOnly: true });
    return visible.find(template => template.isDefault)
      || visible.find(template => template.builtinKey === "blank")
      || visible[0]
      || null;
  }

  function buildBuiltinTemplatePageData(definition, order, sort) {
    const pageId = foundry.utils.randomID();
    return {
      _id: pageId,
      name: definition.label,
      type: "text",
      category: null,
      sort,
      title: { show: true, level: 2 },
      text: {
        content: prepareTemplateContent(definition.content),
        format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML
      },
      flags: {
        [NS]: {
          [FLAGS.template]: {
            schemaVersion: TEMPLATE_SCHEMA_VERSION,
            templateId: `builtin:${definition.key}`,
            source: TEMPLATE_SOURCE_BUILTIN,
            builtinKey: definition.key,
            stickerName: definition.title,
            visible: true,
            isDefault: definition.key === "blank",
            order,
            icon: sanitizeTemplateIcon(definition.icon, definition.labels),
            color: sanitizeTemplateColor(definition.color),
            fontSize: "normal",
            highlightColor: "yellow",
            labels: sanitizeLabels(definition.labels),
            width: null,
            height: null
          }
        }
      }
    };
  }

  async function ensureTemplateSectionAndPlacement(journal) {
    if (!journal) return { section: null, updated: 0 };

    const pages = getJournalPages(journal);
    const templates = getTemplatePages(journal);
    const root = getRootSectionPage(journal);
    const sectionPages = pages
      .filter(isTemplateSectionPage)
      .sort((a, b) => getPageSort(a) - getPageSort(b));
    let section = sectionPages[0] || null;

    const categoryId = getPageCategoryId(root)
      ?? getPageCategoryId(section)
      ?? getPageCategoryId(templates[0])
      ?? null;
    const sectionLevel = root ? 2 : 1;
    const templateLevel = Math.min(3, sectionLevel + 1);
    const otherPages = pages.filter(page => (
      !isStickerTemplatePage(page)
      && !isTemplateSectionPage(page)
      && getPageCategoryId(page) === categoryId
    ));
    const sectionSort = otherPages.reduce(
      (maximum, page) => Math.max(maximum, getPageSort(page)),
      0
    ) + SORT_STEP;
    const sectionName = i18n("JOURNAL_ORGANIZATION.SECTIONS.TEMPLATES");

    if (!section) {
      const sectionId = foundry.utils.randomID();
      const [created] = await journal.createEmbeddedDocuments("JournalEntryPage", [{
        _id: sectionId,
        name: sectionName,
        type: "text",
        category: categoryId,
        sort: sectionSort,
        title: { show: true, level: sectionLevel },
        text: {
          content: "",
          format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML
        },
        flags: {
          [NS]: {
            [FLAGS.templateSection]: {
              schemaVersion: TEMPLATE_SECTION_SCHEMA_VERSION,
              key: "templates"
            }
          }
        }
      }], { keepId: true });
      section = created || journal.pages?.get?.(sectionId) || null;
    }

    if (!section) return { section: null, updated: 0 };

    const updates = [];
    const currentSectionFlag = getTemplateSectionFlag(section) || {};
    const desiredSectionFlag = {
      ...currentSectionFlag,
      schemaVersion: TEMPLATE_SECTION_SCHEMA_VERSION,
      key: "templates"
    };
    const sectionUpdate = { _id: section.id };
    let sectionChanged = false;
    if (section.name !== sectionName) {
      sectionUpdate.name = sectionName;
      sectionChanged = true;
    }
    if (getPageCategoryId(section) !== categoryId) {
      sectionUpdate.category = categoryId;
      sectionChanged = true;
    }
    if (getPageSort(section) !== sectionSort) {
      sectionUpdate.sort = sectionSort;
      sectionChanged = true;
    }
    if (section.title?.show !== true || Number(section.title?.level) !== sectionLevel) {
      sectionUpdate.title = { show: true, level: sectionLevel };
      sectionChanged = true;
    }
    if (JSON.stringify(currentSectionFlag) !== JSON.stringify(desiredSectionFlag)) {
      sectionUpdate[`flags.${NS}.${FLAGS.templateSection}`] = desiredSectionFlag;
      sectionChanged = true;
    }
    if (sectionChanged) updates.push(sectionUpdate);

    templates.forEach((page, index) => {
      const desiredSort = sectionSort + (SORT_STEP * (index + 1));
      const update = { _id: page.id };
      let changed = false;
      if (getPageCategoryId(page) !== categoryId) {
        update.category = categoryId;
        changed = true;
      }
      if (getPageSort(page) !== desiredSort) {
        update.sort = desiredSort;
        changed = true;
      }
      if (page.title?.show !== true || Number(page.title?.level) !== templateLevel) {
        update.title = { show: true, level: templateLevel };
        changed = true;
      }
      if (changed) updates.push(update);
    });

    if (updates.length) {
      await journal.updateEmbeddedDocuments("JournalEntryPage", updates);
    }
    return { section, updated: updates.length };
  }

  async function normalizeTemplateMetadata(journal) {
    const pages = getTemplatePages(journal);
    if (!pages.length) return 0;

    const records = pages.map(normalizeTemplateRecord).filter(Boolean);
    let visibleRecords = records.filter(record => record.visible);
    if (!visibleRecords.length) {
      const fallback = records.find(record => record.builtinKey === "blank") || records[0];
      if (fallback) fallback.visible = true;
      visibleRecords = fallback ? [fallback] : [];
    }

    const preferredDefault = visibleRecords.find(record => record.builtinKey === "blank")
      || visibleRecords[0]
      || null;
    const updates = [];

    records.forEach((record, index) => {
      const current = getTemplateFlag(record.page) || {};
      const normalized = {
        ...current,
        schemaVersion: TEMPLATE_SCHEMA_VERSION,
        templateId: record.templateId,
        source: record.source,
        builtinKey: record.builtinKey,
        stickerName: record.stickerName,
        visible: record.visible,
        isDefault: record.id === preferredDefault?.id,
        order: index,
        icon: record.icon,
        color: record.color,
        fontSize: record.fontSize,
        highlightColor: record.highlightColor,
        labels: record.labels,
        width: record.width,
        height: record.height
      };
      const preparedContent = prepareTemplateContent(record.content);
      const flagChanged = JSON.stringify(current) !== JSON.stringify(normalized);
      const contentChanged = preparedContent !== record.content;
      if (!flagChanged && !contentChanged) return;
      const update = { _id: record.id };
      if (flagChanged) update[`flags.${NS}.${FLAGS.template}`] = normalized;
      if (contentChanged) update["text.content"] = preparedContent;
      updates.push(update);
    });

    if (!updates.length) return 0;
    await journal.updateEmbeddedDocuments("JournalEntryPage", updates);
    return updates.length;
  }

  async function ensureStickerTemplates({ createJournal = true } = {}) {
    if (!isGM()) return [];
    if (ensurePromise) return ensurePromise;

    ensurePromise = (async () => {
      const journal = await ensureTemplateJournal({ create: createJournal !== false });
      if (!journal) return [];
      
      const existing = getTemplatePages(journal);
      const builtinKeys = new Set(existing
        .map(page => String(getTemplateFlag(page)?.builtinKey || "").trim())
        .filter(Boolean));
      const definitions = getStickerTemplateDefinitions();
      const missing = definitions.filter(definition => !builtinKeys.has(definition.key));
      
      if (missing.length) {
        const density = Number(globalThis.CONST?.SORT_INTEGER_DENSITY) || 100000;
        let nextSort = [...journal.pages]
          .reduce((maximum, page) => Math.max(maximum, Number(page?.sort || 0)), 0);
        const existingOrders = existing
          .map(page => Number(getTemplateFlag(page)?.order))
          .filter(Number.isFinite);
        let nextOrder = existingOrders.length ? Math.max(...existingOrders) + 1 : 0;
        const pageData = missing.map(definition => {
          nextSort += density;
          const canonicalOrder = existing.length ? nextOrder++ : definitions.indexOf(definition);
          return buildBuiltinTemplatePageData(definition, canonicalOrder, nextSort);
        });
        await journal.createEmbeddedDocuments("JournalEntryPage", pageData, { keepId: true });
      }
      
      await normalizeTemplateMetadata(journal);
      await ensureTemplateSectionAndPlacement(journal);
      return getStickerTemplates();
    })();

    try {
      return await ensurePromise;
    } finally {
      ensurePromise = null;
    }
  }

  function findTemplateByName(name) {
    const key = getTemplateNameKey(name);
    if (!key) return null;
    return getStickerTemplates().find(template => getTemplateNameKey(template.name) === key) || null;
  }

  function getTemplateDataFromSticker(page) {
    const meta = page?.getFlag?.(NS, FLAGS.page) || {};
    const size = getStickerTemplateSize?.(page) || {};
    const labels = sanitizeLabels(meta.labels);
    return {
      stickerName: normalizeTemplateName(page?.name) || i18n("DEFAULTS.NEW_TITLE"),
      content: prepareTemplateContent(page?.text?.content),
      icon: sanitizeTemplateIcon(null, labels),
      color: sanitizeTemplateColor(meta.color),
      fontSize: sanitizeFontSize(meta.fontSize),
      highlightColor: sanitizeHighlightColor(meta.highlightColor),
      labels,
      uiMode: sanitizeUiMode(meta.uiMode),
      width: sanitizeTemplateDimension(size.width, MIN_WIDTH),
      height: sanitizeTemplateDimension(size.height, DEFAULT_HEIGHT)
    };
  }

  async function createCustomTemplate(pageOrId, name) {
    if (!isGM()) return null;
    const sourcePage = resolveStickerPage(pageOrId);
    if (!sourcePage) throw new Error(i18n("ERRORS.PAGE_NOT_FOUND"));
    const normalizedName = normalizeTemplateName(name);
    if (!normalizedName) throw new Error(i18n("ERRORS.TEMPLATE_NAME_REQUIRED"));

    const journal = await ensureTemplateJournal();
    await ensureStickerTemplates();
    const existing = findTemplateByName(normalizedName);
    if (existing) return { status: "exists", template: existing };

    const sourceData = getTemplateDataFromSticker(sourcePage);
    const pageId = foundry.utils.randomID();
    const templates = getStickerTemplates();
    const nextOrder = templates.length
      ? Math.max(...templates.map(template => Number(template.order) || 0)) + 1
      : 0;
    const density = Number(globalThis.CONST?.SORT_INTEGER_DENSITY) || 100000;
    const nextSort = [...journal.pages]
      .reduce((maximum, page) => Math.max(maximum, Number(page?.sort || 0)), 0) + density;
    const pageData = {
      _id: pageId,
      name: normalizedName,
      type: "text",
      category: null,
      sort: nextSort,
      title: { show: true, level: 2 },
      text: {
        content: sourceData.content,
        format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML
      },
      flags: {
        [NS]: {
          [FLAGS.template]: {
            schemaVersion: TEMPLATE_SCHEMA_VERSION,
            templateId: `custom:${pageId}`,
            source: TEMPLATE_SOURCE_CUSTOM,
            builtinKey: null,
            stickerName: sourceData.stickerName,
            visible: true,
            isDefault: false,
            order: nextOrder,
            icon: sourceData.icon,
            color: sourceData.color,
            fontSize: sourceData.fontSize,
            highlightColor: sourceData.highlightColor,
            labels: sourceData.labels,
            uiMode: sourceData.uiMode,
            width: sourceData.width,
            height: sourceData.height
          }
        }
      }
    };
    const [created] = await journal.createEmbeddedDocuments("JournalEntryPage", [pageData], { keepId: true });
    await ensureTemplateSectionAndPlacement(journal);
    const stored = journal.pages?.get?.(created?.id) || created;
    return { status: "created", template: normalizeTemplateRecord(stored) };
  }

  async function overwriteCustomTemplate(templateOrId, pageOrId) {
    if (!isGM()) return null;
    const template = resolveStickerTemplate(templateOrId);
    const sourcePage = resolveStickerPage(pageOrId);
    if (!template || template.source !== TEMPLATE_SOURCE_CUSTOM) {
      throw new Error(i18n("ERRORS.TEMPLATE_BUILTIN_OVERWRITE"));
    }
    if (!sourcePage) throw new Error(i18n("ERRORS.PAGE_NOT_FOUND"));

    const sourceData = getTemplateDataFromSticker(sourcePage);
    const current = getTemplateFlag(template.page) || {};
    const next = {
      ...current,
      schemaVersion: TEMPLATE_SCHEMA_VERSION,
      templateId: template.templateId,
      source: TEMPLATE_SOURCE_CUSTOM,
      builtinKey: null,
      stickerName: sourceData.stickerName,
      icon: sourceData.icon,
      color: sourceData.color,
      fontSize: sourceData.fontSize,
      highlightColor: sourceData.highlightColor,
      labels: sourceData.labels,
      uiMode: sourceData.uiMode,
      width: sourceData.width,
      height: sourceData.height
    };
    const updated = await template.page.update({
      "text.content": sourceData.content,
      [`flags.${NS}.${FLAGS.template}`]: next
    });
    return normalizeTemplateRecord(updated);
  }

  async function deleteCustomTemplate(templateOrId) {
    if (!isGM()) return false;
    const template = resolveStickerTemplate(templateOrId);
    if (!template || template.source !== TEMPLATE_SOURCE_CUSTOM) return false;

    const journal = template.page?.parent || getTemplateJournalFromWorld();
    if (!journal) return false;

    await journal.deleteEmbeddedDocuments("JournalEntryPage", [template.id]);
    await normalizeTemplateMetadata(journal);
    await ensureTemplateSectionAndPlacement(journal);
    return true;
  }

  async function applyTemplateManagerChanges({ entries = [], deletedIds = [] } = {}) {
    if (!isGM()) return [];
    const journal = await ensureTemplateJournal();
    await ensureStickerTemplates();

    const deleted = new Set((deletedIds || []).map(value => String(value || "").trim()).filter(Boolean));
    const templates = getStickerTemplates();
    const templateMap = new Map(templates.map(template => [template.id, template]));
    for (const id of deleted) {
      const template = templateMap.get(id);
      if (template?.source === TEMPLATE_SOURCE_BUILTIN) deleted.delete(id);
    }

    const normalizedEntries = [];
    const seenNames = new Set();
    for (const entry of entries) {
      const id = String(entry?.id || "").trim();
      const template = templateMap.get(id);
      if (!template || deleted.has(id)) continue;
      const name = template.source === TEMPLATE_SOURCE_CUSTOM
        ? normalizeTemplateName(entry.name)
        : template.name;
      if (!name) throw new Error(i18n("ERRORS.TEMPLATE_NAME_REQUIRED"));
      const nameKey = getTemplateNameKey(name);
      if (seenNames.has(nameKey)) throw new Error(i18n("ERRORS.TEMPLATE_NAME_DUPLICATE", { name }));
      seenNames.add(nameKey);
      normalizedEntries.push({
        template,
        name,
        visible: entry.visible !== false
      });
    }

    for (const template of templates) {
      if (deleted.has(template.id) || normalizedEntries.some(entry => entry.template.id === template.id)) continue;
      const nameKey = getTemplateNameKey(template.name);
      if (seenNames.has(nameKey)) throw new Error(i18n("ERRORS.TEMPLATE_NAME_DUPLICATE", { name: template.name }));
      seenNames.add(nameKey);
      normalizedEntries.push({ template, name: template.name, visible: template.visible });
    }

    if (!normalizedEntries.length) throw new Error(i18n("ERRORS.TEMPLATE_LIST_EMPTY"));
    let visibleEntries = normalizedEntries.filter(entry => entry.visible);
    if (!visibleEntries.length) {
      const fallback = normalizedEntries.find(entry => entry.template.builtinKey === "blank") || normalizedEntries[0];
      fallback.visible = true;
      visibleEntries = [fallback];
    }
    const defaultEntry = visibleEntries.find(entry => entry.template.builtinKey === "blank")
      || visibleEntries[0];

    const updates = normalizedEntries.map((entry, index) => {
      const current = getTemplateFlag(entry.template.page) || {};
      const update = {
        _id: entry.template.id,
        [`flags.${NS}.${FLAGS.template}`]: {
          ...current,
          schemaVersion: TEMPLATE_SCHEMA_VERSION,
          templateId: entry.template.templateId,
          source: entry.template.source,
          builtinKey: entry.template.builtinKey,
          visible: entry.visible,
          isDefault: entry.template.id === defaultEntry?.template.id,
          order: index
        }
      };
      if (entry.template.source === TEMPLATE_SOURCE_CUSTOM && entry.name !== entry.template.name) {
        update.name = entry.name;
      }
      return update;
    });

    if (updates.length) await journal.updateEmbeddedDocuments("JournalEntryPage", updates);
    if (deleted.size) await journal.deleteEmbeddedDocuments("JournalEntryPage", [...deleted]);
    await normalizeTemplateMetadata(journal);
    await ensureTemplateSectionAndPlacement(journal);
    return getStickerTemplates();
  }

  return Object.freeze({
    getTemplateJournalFromWorld,
    getTemplatePages,
    getStickerTemplates,
    resolveStickerTemplate,
    getDefaultStickerTemplate,
    ensureStickerTemplates,
    ensureTemplateSectionAndPlacement,
    normalizeTemplateMetadata,
    findTemplateByName,
    createCustomTemplate,
    overwriteCustomTemplate,
    deleteCustomTemplate,
    applyTemplateManagerChanges
  });
}
