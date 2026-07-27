import {
  FLAGS,
  NS,
  SCHEMA_VERSION
} from "../core/constants.js";
import {
  i18n,
  sanitizeLabels
} from "../core/utils.js";

export const JOURNAL_ORGANIZATION_MODES = Object.freeze({
  none: "none",
  single: "single",
  labels: "labels"
});

export const JOURNAL_REDISTRIBUTION_MODES = Object.freeze({
  preserve: "preserve",
  all: "all"
});

const SECTION_KEY_BY_LABEL = Object.freeze({
  important: "important",
  task: "task",
  npc: "npc",
  clue: "clue",
  scene: "scene",
  session: "session",
  combat: "combat",
  location: "location"
});

const SECTION_ORDER = Object.freeze([
  "important",
  "task",
  "npc",
  "clue",
  "scene",
  "session",
  "combat",
  "location",
  "default"
]);
const SECTION_KEYS = new Set(["root", "default", ...Object.values(SECTION_KEY_BY_LABEL)]);

const SORT_STEP = Number(globalThis.CONST?.SORT_INTEGER_DENSITY) || 100000;
const PAGE_DOCUMENT_NAME = globalThis.CONFIG?.JournalEntryPage?.documentClass?.documentName
  || "JournalEntryPage";
const CATEGORY_DOCUMENT_NAME = globalThis.CONFIG?.JournalEntryCategory?.documentClass?.documentName
  || "JournalEntryCategory";

function normalizeOrganizationMode(value) {
  if (Object.values(JOURNAL_ORGANIZATION_MODES).includes(value)) return value;
  return JOURNAL_ORGANIZATION_MODES.single;
}

function normalizeRedistributionMode(value) {
  return value === JOURNAL_REDISTRIBUTION_MODES.all
    ? JOURNAL_REDISTRIBUTION_MODES.all
    : JOURNAL_REDISTRIBUTION_MODES.preserve;
}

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

function getJournalPages(journal) {
  return getCollectionDocuments(journal?.pages);
}

function getJournalCategories(journal) {
  return getCollectionDocuments(journal?.categories);
}

function getPageCategoryId(page) {
  const value = page?.category ?? page?._source?.category ?? null;
  return value ? String(value).trim() : null;
}

function getPageLevel(page) {
  const value = Number(page?.title?.level ?? page?._source?.title?.level ?? 1);
  return Number.isFinite(value) ? Math.min(3, Math.max(1, Math.trunc(value))) : 1;
}

function getPageSort(page) {
  const value = Number(page?.sort ?? page?._source?.sort ?? 0);
  return Number.isFinite(value) ? value : 0;
}

function getLegacyCategoryFlag(category) {
  return category?.getFlag?.(NS, FLAGS.category)
    || foundry.utils.getProperty(category?._source, `flags.${NS}.${FLAGS.category}`)
    || null;
}

function getSectionFlag(page) {
  return page?.getFlag?.(NS, FLAGS.section)
    || foundry.utils.getProperty(page?._source, `flags.${NS}.${FLAGS.section}`)
    || null;
}

function isSectionPage(page) {
  return !!getSectionFlag(page)?.key;
}

function isStickerTemplatePage(page) {
  const flag = page?.getFlag?.(NS, FLAGS.template)
    || foundry.utils.getProperty(page?._source, `flags.${NS}.${FLAGS.template}`)
    || null;
  return page?.type === "text" && !!flag;
}

function sanitizePageId(value) {
  return String(value || "").trim() || null;
}

function sanitizeSectionPageIds(value) {
  const source = value && typeof value === "object" ? value : {};
  const result = {};
  for (const [key, id] of Object.entries(source)) {
    if (!SECTION_KEYS.has(key) || key === "root") continue;
    const normalizedId = sanitizePageId(id);
    if (normalizedId) result[key] = normalizedId;
  }
  return result;
}

function getSectionName(key) {
  return i18n(`JOURNAL_ORGANIZATION.SECTIONS.${String(key || "default").toUpperCase()}`);
}

function getSectionContent(key) {
  return key === "root"
    ? i18n("JOURNAL_ORGANIZATION.ROOT_CONTENT")
    : "";
}

function getPageTextContent(page) {
  return String(page?.text?.content ?? page?._source?.text?.content ?? "");
}

async function ensureSectionPageContent(page, key) {
  if (!page) return false;

  const desiredContent = getSectionContent(key);
  const currentContent = getPageTextContent(page);

  if (key === "root") {
    if (currentContent.trim() || !desiredContent) return false;
  } else if (!currentContent) {
    return false;
  }

  await page.update({ "text.content": desiredContent });
  return true;
}

function getSectionKeyForLabels(labels, mode) {
  if (normalizeOrganizationMode(mode) !== JOURNAL_ORGANIZATION_MODES.labels) return "default";
  for (const label of sanitizeLabels(labels)) {
    const key = SECTION_KEY_BY_LABEL[label];
    if (key) return key;
  }
  return "default";
}

function comparePages(a, b) {
  const bySort = getPageSort(a) - getPageSort(b);
  if (bySort) return bySort;
  return String(a?.name || "").localeCompare(String(b?.name || ""), game.i18n.lang);
}

function getSortedPages(journal, categoryId = undefined) {
  const pages = getJournalPages(journal).sort(comparePages);
  if (categoryId === undefined) return pages;
  const normalizedCategoryId = categoryId || null;
  return pages.filter(page => getPageCategoryId(page) === normalizedCategoryId);
}

function getExistingCategory(journal, categoryId) {
  const id = String(categoryId || "").trim();
  if (!id) return null;
  const category = journal?.categories?.get?.(id)
    || getJournalCategories(journal).find(candidate => candidate.id === id)
    || null;
  if (!category || getLegacyCategoryFlag(category)) return null;
  return category;
}

function sanitizeOrganizationCategoryId(journal, value) {
  return getExistingCategory(journal, value)?.id || null;
}

function getMaximumPageSort(journal, categoryId) {
  return getSortedPages(journal, categoryId)
    .reduce((maximum, page) => Math.max(maximum, getPageSort(page)), 0);
}

async function rebalanceCategoryPages(journal, categoryId) {
  const updates = getSortedPages(journal, categoryId).map((page, index) => ({
    _id: page.id,
    sort: (index + 1) * SORT_STEP
  }));
  if (updates.length) await journal.updateEmbeddedDocuments(PAGE_DOCUMENT_NAME, updates);
}

async function getInsertionSortAfterHeader(journal, headerPage, boundaryLevel) {
  const categoryId = getPageCategoryId(headerPage);
  let pages = getSortedPages(journal, categoryId);
  let index = pages.findIndex(page => page.id === headerPage.id);
  if (index < 0) return getMaximumPageSort(journal, categoryId) + SORT_STEP;

  let boundaryIndex = pages.length;
  for (let i = index + 1; i < pages.length; i += 1) {
    if (getPageLevel(pages[i]) <= boundaryLevel) {
      boundaryIndex = i;
      break;
    }
  }

  const previous = pages[Math.max(index, boundaryIndex - 1)] || headerPage;
  const next = pages[boundaryIndex] || null;
  if (!next) return getPageSort(previous) + SORT_STEP;

  const gap = getPageSort(next) - getPageSort(previous);
  if (gap > 1) return Math.trunc(getPageSort(previous) + (gap / 2));

  await rebalanceCategoryPages(journal, categoryId);
  pages = getSortedPages(journal, categoryId);
  index = pages.findIndex(page => page.id === headerPage.id);
  if (index < 0) return getMaximumPageSort(journal, categoryId) + SORT_STEP;

  boundaryIndex = pages.length;
  for (let i = index + 1; i < pages.length; i += 1) {
    if (getPageLevel(pages[i]) <= boundaryLevel) {
      boundaryIndex = i;
      break;
    }
  }
  const rebalancedPrevious = pages[Math.max(index, boundaryIndex - 1)] || headerPage;
  const rebalancedNext = pages[boundaryIndex] || null;
  return rebalancedNext
    ? Math.trunc(getPageSort(rebalancedPrevious) + ((getPageSort(rebalancedNext) - getPageSort(rebalancedPrevious)) / 2))
    : getPageSort(rebalancedPrevious) + SORT_STEP;
}

export function createJournalOrganizationService({ isStickerPage, getStickerPageFlag = null }) {
  function readStickerPageFlag(page) {
    return getStickerPageFlag?.(page)
      || page?.getFlag?.(NS, FLAGS.page)
      || foundry.utils.getProperty(page?._source, `flags.${NS}.${FLAGS.page}`)
      || {};
  }

  function getJournalOrganization(journal) {
    const journalFlag = journal?.getFlag?.(NS, FLAGS.journal) || {};
    const source = journalFlag.organization && typeof journalFlag.organization === "object"
      ? journalFlag.organization
      : {};
    return {
      mode: normalizeOrganizationMode(source.mode),
      categoryId: sanitizeOrganizationCategoryId(journal, source.categoryId),
      rootPageId: sanitizePageId(source.rootPageId),
      sectionPageIds: sanitizeSectionPageIds(source.sectionPageIds)
    };
  }

  async function writeJournalOrganization(journal, organization) {
    if (!journal) return null;

    const currentFlag = foundry.utils.deepClone(journal.getFlag?.(NS, FLAGS.journal) || {});
    const normalized = {
      mode: normalizeOrganizationMode(organization?.mode),
      categoryId: sanitizeOrganizationCategoryId(journal, organization?.categoryId),
      rootPageId: sanitizePageId(organization?.rootPageId),
      sectionPageIds: sanitizeSectionPageIds(organization?.sectionPageIds)
    };
    const nextFlag = {
      ...currentFlag,
      enabled: true,
      schemaVersion: Number(currentFlag.schemaVersion || SCHEMA_VERSION),
      organization: normalized
    };

    if (JSON.stringify(currentFlag) !== JSON.stringify(nextFlag)) {
      await journal.setFlag(NS, FLAGS.journal, nextFlag);
    }
    return normalized;
  }

  function findSectionPage(journal, key, organization) {
    const mappedId = key === "root"
      ? organization.rootPageId
      : organization.sectionPageIds[key];
    if (mappedId) {
      const mapped = journal.pages?.get?.(mappedId)
        || getJournalPages(journal).find(page => page.id === mappedId)
        || null;
      if (mapped && getSectionFlag(mapped)?.key === key) return mapped;
      if (key === "root") organization.rootPageId = null;
      else delete organization.sectionPageIds[key];
    }

    const flagged = getJournalPages(journal).find(page => getSectionFlag(page)?.key === key) || null;
    if (flagged) {
      if (key === "root") organization.rootPageId = flagged.id;
      else organization.sectionPageIds[key] = flagged.id;
    }
    return flagged;
  }

  async function createSectionPage(journal, key, organization, {
    level,
    categoryId,
    sort
  }) {
    const [page] = await journal.createEmbeddedDocuments(PAGE_DOCUMENT_NAME, [{
      name: getSectionName(key),
      type: "text",
      category: categoryId || null,
      sort,
      title: {
        show: true,
        level
      },
      text: {
        content: getSectionContent(key),
        format: globalThis.CONST?.JOURNAL_ENTRY_PAGE_FORMATS?.HTML ?? 1
      },
      flags: {
        [NS]: {
          [FLAGS.section]: {
            key,
            schemaVersion: SCHEMA_VERSION
          }
        }
      }
    }]);
    if (!page) throw new Error(`Could not create journal section page for ${key}.`);
    if (key === "root") organization.rootPageId = page.id;
    else organization.sectionPageIds[key] = page.id;
    return page;
  }

  async function ensureRootPage(journal, organization) {
    let root = findSectionPage(journal, "root", organization);
    if (root) {
      await ensureSectionPageContent(root, "root");
      return root;
    }
    const categoryId = organization.categoryId || null;
    root = await createSectionPage(journal, "root", organization, {
      level: 1,
      categoryId,
      sort: getMaximumPageSort(journal, categoryId) + SORT_STEP
    });
    return root;
  }

  async function ensureLabelSectionPage(journal, key, organization, root) {
    let section = findSectionPage(journal, key, organization);
    if (section) {
      await ensureSectionPageContent(section, key);
      return section;
    }
    section = await createSectionPage(journal, key, organization, {
      level: 2,
      categoryId: getPageCategoryId(root),
      sort: await getInsertionSortAfterHeader(journal, root, 1)
    });
    return section;
  }

  async function prepareStickerPagePlacement(journal, labels = []) {
    const organization = getJournalOrganization(journal);
    const mode = normalizeOrganizationMode(organization.mode);

    if (mode === JOURNAL_ORGANIZATION_MODES.none) {
      const categoryId = organization.categoryId || null;
      return {
        category: categoryId,
        sort: getMaximumPageSort(journal, categoryId) + SORT_STEP,
        level: 1
      };
    }

    const root = await ensureRootPage(journal, organization);
    if (mode === JOURNAL_ORGANIZATION_MODES.single) {
      await writeJournalOrganization(journal, organization);
      return {
        category: getPageCategoryId(root),
        sort: await getInsertionSortAfterHeader(journal, root, 1),
        level: 2
      };
    }

    const key = getSectionKeyForLabels(labels, mode);
    const section = await ensureLabelSectionPage(journal, key, organization, root);
    await writeJournalOrganization(journal, organization);
    return {
      category: getPageCategoryId(section),
      sort: await getInsertionSortAfterHeader(journal, section, 2),
      level: 3
    };
  }

  async function cleanupLegacyCategories(journal) {
    const legacyCategories = getJournalCategories(journal).filter(category => getLegacyCategoryFlag(category));
    if (!legacyCategories.length) return 0;

    const removable = [];
    for (const category of legacyCategories) {
      const hasPages = getJournalPages(journal).some(page => getPageCategoryId(page) === category.id);
      if (!hasPages) removable.push(category.id);
      else await category.unsetFlag?.(NS, FLAGS.category);
    }
    if (removable.length) {
      await journal.deleteEmbeddedDocuments(CATEGORY_DOCUMENT_NAME, removable);
    }
    return removable.length;
  }

  async function removeStickerSections(journal) {
    if (!journal) return { sectionsRemoved: 0, categoriesRemoved: 0 };
    const pages = getJournalPages(journal);
    const hasTemplates = pages.some(isStickerTemplatePage);
    const root = pages.find(page => getSectionFlag(page)?.key === "root") || null;
    const sectionIds = pages
      .filter(isSectionPage)
      .filter(page => !(hasTemplates && page.id === root?.id))
      .map(page => page.id);
    if (sectionIds.length) await journal.deleteEmbeddedDocuments(PAGE_DOCUMENT_NAME, sectionIds);
    const categoriesRemoved = await cleanupLegacyCategories(journal);

    const organization = getJournalOrganization(journal);
    organization.rootPageId = hasTemplates ? (root?.id || null) : null;
    organization.sectionPageIds = {};
    await writeJournalOrganization(journal, organization);
    return {
      sectionsRemoved: sectionIds.length,
      categoriesRemoved
    };
  }

  async function configureJournalOrganization(journal, {
    mode = null,
    categoryId = undefined,
    redistribution = JOURNAL_REDISTRIBUTION_MODES.preserve
  } = {}) {
    if (!journal) {
      return {
        mode: JOURNAL_ORGANIZATION_MODES.single,
        categoryId: null,
        moved: 0,
        stickerPages: 0,
        sectionsCreated: 0,
        sectionsRemoved: 0,
        categoriesRemoved: 0
      };
    }

    const organization = getJournalOrganization(journal);
    organization.mode = normalizeOrganizationMode(mode ?? organization.mode);
    if (categoryId !== undefined) {
      organization.categoryId = sanitizeOrganizationCategoryId(journal, categoryId);
    }
    const redistributionMode = normalizeRedistributionMode(redistribution);
    const stickerPages = getJournalPages(journal).filter(page => isStickerPage(page)).sort(comparePages);

    if (redistributionMode === JOURNAL_REDISTRIBUTION_MODES.preserve) {
      await writeJournalOrganization(journal, organization);
      return {
        ...organization,
        moved: 0,
        stickerPages: stickerPages.length,
        sectionsCreated: 0,
        sectionsRemoved: 0,
        categoriesRemoved: 0
      };
    }

    const targetCategoryId = organization.categoryId || null;
    const existingSections = getJournalPages(journal).filter(isSectionPage);
    const existingSectionIds = new Set(existingSections.map(page => page.id));
    let sectionsCreated = 0;
    const usedSectionIds = new Set();
    const orderedManagedPages = [];

    if (organization.mode === JOURNAL_ORGANIZATION_MODES.none) {
      organization.rootPageId = null;
      organization.sectionPageIds = {};
      for (const page of stickerPages) {
        orderedManagedPages.push({ page, level: 1, isSticker: true });
      }
    } else {
      let root = findSectionPage(journal, "root", organization);
      if (!root) {
        root = await createSectionPage(journal, "root", organization, {
          level: 1,
          categoryId: targetCategoryId,
          sort: getMaximumPageSort(journal, targetCategoryId) + SORT_STEP
        });
        sectionsCreated += 1;
      } else {
        await ensureSectionPageContent(root, "root");
      }
      usedSectionIds.add(root.id);
      orderedManagedPages.push({ page: root, level: 1, isSticker: false });

      if (organization.mode === JOURNAL_ORGANIZATION_MODES.single) {
        organization.sectionPageIds = {};
        for (const page of stickerPages) {
          orderedManagedPages.push({ page, level: 2, isSticker: true });
        }
      } else {
        const groups = new Map(SECTION_ORDER.map(key => [key, []]));
        for (const page of stickerPages) {
          const key = getSectionKeyForLabels(readStickerPageFlag(page).labels, organization.mode);
          groups.get(key)?.push(page);
        }

        const nextSectionPageIds = {};
        for (const key of SECTION_ORDER) {
          const pages = groups.get(key) || [];
          if (!pages.length) continue;
          let section = findSectionPage(journal, key, organization);
          if (!section) {
            section = await createSectionPage(journal, key, organization, {
              level: 2,
              categoryId: targetCategoryId,
              sort: getMaximumPageSort(journal, targetCategoryId) + SORT_STEP
            });
            sectionsCreated += 1;
          } else {
            await ensureSectionPageContent(section, key);
          }
          nextSectionPageIds[key] = section.id;
          usedSectionIds.add(section.id);
          orderedManagedPages.push({ page: section, level: 2, isSticker: false });
          for (const page of pages.sort(comparePages)) {
            orderedManagedPages.push({ page, level: 3, isSticker: true });
          }
        }
        organization.sectionPageIds = nextSectionPageIds;
      }
    }

    const obsoleteSectionIds = [...existingSectionIds].filter(id => !usedSectionIds.has(id));
    const ordinaryMaximum = getSortedPages(journal, targetCategoryId)
      .filter(page => !isStickerPage(page) && !isSectionPage(page))
      .reduce((maximum, page) => Math.max(maximum, getPageSort(page)), 0);

    let nextSort = ordinaryMaximum;
    let moved = 0;
    const updates = [];
    for (const item of orderedManagedPages) {
      nextSort += SORT_STEP;
      const currentCategory = getPageCategoryId(item.page);
      const currentLevel = getPageLevel(item.page);
      const currentSort = getPageSort(item.page);
      if (item.isSticker && (
        currentCategory !== targetCategoryId
        || currentLevel !== item.level
        || currentSort !== nextSort
      )) moved += 1;

      updates.push({
        _id: item.page.id,
        category: targetCategoryId,
        sort: nextSort,
        "title.level": item.level,
        ...(item.isSticker ? {} : { "title.show": true })
      });
    }

    if (updates.length) await journal.updateEmbeddedDocuments(PAGE_DOCUMENT_NAME, updates);
    if (obsoleteSectionIds.length) {
      await journal.deleteEmbeddedDocuments(PAGE_DOCUMENT_NAME, obsoleteSectionIds);
    }

    const categoriesRemoved = await cleanupLegacyCategories(journal);
    await writeJournalOrganization(journal, organization);

    return {
      ...organization,
      moved,
      stickerPages: stickerPages.length,
      sectionsCreated,
      sectionsRemoved: obsoleteSectionIds.length,
      categoriesRemoved
    };
  }

  return Object.freeze({
    getJournalOrganization,
    prepareStickerPagePlacement,
    configureJournalOrganization,
    removeStickerSections
  });
}
