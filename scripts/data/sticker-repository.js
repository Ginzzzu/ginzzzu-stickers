import {
  FLAGS,
  LEGACY_NS,
  NS,
  SCHEMA_VERSION,
  SETTINGS
} from "../core/constants.js";
import { moduleState } from "../core/state.js";
import {
  getCanvasPlacement,
  getCanvasPlacements,
  getStickerSceneIds,
  i18n,
  isGM,
  normalizeStickerContentMarkup,
  sanitizeCanvasPlacements,
  sanitizeCanvasSizes,
  sanitizeColor,
  sanitizeFontSize,
  sanitizeHighlightColor,
  sanitizeLabels,
  sanitizePlacementMode,
  sanitizeSceneIds,
  sanitizeScope,
  sanitizeShareConfig,
  sanitizeTokenBinding,
  getDefaultTokenConnectorMode,
  getStickerTokenConnectorMode,
  sanitizeTokenConnectorMode,
  sanitizeUiMode
} from "../core/utils.js";
import { isStickerLevelVisible, sanitizeSceneLevels } from "./scene-levels.js";
import { migrateStickerSceneLevels } from "./sticker-migrations.js";
import { createJournalOrganizationService } from "./journal-organization.js";
import { getWorldLayout, writeWorldLayout } from "./layout-store.js";

export function createStickerRepository({
  isTokenBindingVisibleForGM,
  isStickerShared,
  scheduleShareBroadcast,
  validateTokenBindingAgainstWorld,
  createInitialScreenLayout
}) {
  function getRawFlag(document, scope, key) {
    if (!document || !scope || !key) return null;
    return foundry.utils.getProperty(document, `flags.${scope}.${key}`)
      ?? foundry.utils.getProperty(document?._source, `flags.${scope}.${key}`)
      ?? null;
  }

  function getJournalFlag(journal) {
    return journal?.getFlag?.(NS, FLAGS.journal)
      || getRawFlag(journal, LEGACY_NS, FLAGS.journal)
      || null;
  }

  function getPageFlag(page) {
    return page?.getFlag?.(NS, FLAGS.page)
      || getRawFlag(page, LEGACY_NS, FLAGS.page)
      || null;
  }

  function getTemplateFlag(page) {
    return page?.getFlag?.(NS, FLAGS.template)
      || null;
  }

  function isStickerJournal(journal) {
    return !!getJournalFlag(journal)?.enabled;
  }

  function isStickerPage(page) {
    return page?.type === "text" && !!getPageFlag(page);
  }

  function isStickerTemplatePage(page) {
    return page?.type === "text" && !!getTemplateFlag(page);
  }

  const journalOrganization = createJournalOrganizationService({
    isStickerPage,
    getStickerPageFlag: getPageFlag
  });
  const {
    getJournalOrganization,
    prepareStickerPagePlacement,
    configureJournalOrganization,
    removeStickerSections
  } = journalOrganization;

  async function rememberJournal(journal) {
    if (!journal?.id) return;

    const storedId = game.settings.get(NS, SETTINGS.journalId) || "";
    if (storedId !== journal.id) {
      await game.settings.set(NS, SETTINGS.journalId, journal.id);
    }
  }

  async function activateStickerJournal(journal, {
    migrateLegacy = true,
    organizationMode = null,
    organizationCategoryId = undefined,
    redistribution = "preserve"
  } = {}) {
    if (!isGM() || !journal) return journal || null;

    const current = foundry.utils.deepClone(journal.getFlag?.(NS, FLAGS.journal) || {});
    const legacy = getRawFlag(journal, LEGACY_NS, FLAGS.journal);
    if (!current.enabled) {
      await journal.setFlag(NS, FLAGS.journal, {
        ...current,
        enabled: true,
        schemaVersion: Number(current.schemaVersion || legacy?.schemaVersion || SCHEMA_VERSION)
      });
    }

    if (migrateLegacy) {
      const updates = [];
      for (const page of journal.pages || []) {
        if (page.type !== "text") continue;
        const currentPageFlag = page.getFlag?.(NS, FLAGS.page);
        const legacyPageFlag = getRawFlag(page, LEGACY_NS, FLAGS.page);
        if (!currentPageFlag && legacyPageFlag) {
          updates.push({
            _id: page.id,
            [`flags.${NS}.${FLAGS.page}`]: foundry.utils.deepClone(legacyPageFlag)
          });
        }
      }
      if (updates.length) {
        await journal.updateEmbeddedDocuments("JournalEntryPage", updates);
      }
    }

    await configureJournalOrganization(journal, {
      mode: organizationMode,
      categoryId: organizationCategoryId,
      redistribution
    });
    await rememberJournal(journal);
    return journal;
  }

  function getJournalFromWorld() {
    const storedId = game.settings.get(NS, SETTINGS.journalId) || "";
    const byId = storedId ? game.journal?.get(storedId) : null;

    if (byId) return byId;
    return game.journal?.find(isStickerJournal) ?? null;
  }

  async function createStickerJournal() {
    if (!isGM()) {
      throw new Error(i18n("ERRORS.GM_ONLY_JOURNAL"));
    }

    const JournalClass = CONFIG.JournalEntry.documentClass;
    const journal = await JournalClass.create({
      name: i18n("JOURNAL.NAME"),
      pages: [],
      ownership: {
        default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE
      },
      flags: {
        [NS]: {
          [FLAGS.journal]: {
            enabled: true,
            schemaVersion: SCHEMA_VERSION,
            organization: {
              mode: "single",
              categoryId: null,
              rootPageId: null,
              sectionPageIds: {}
            }
          }
        }
      }
    });

    await rememberJournal(journal);
    console.log(i18n("LOG.JOURNAL_CREATED"), journal);
    return journal;
  }

  async function transferStickerPages(sourceJournal, targetJournal) {
    if (!isGM()) throw new Error(i18n("ERRORS.GM_ONLY_JOURNAL"));
    if (!sourceJournal || !targetJournal || sourceJournal.id === targetJournal.id) {
      return { moved: 0 };
    }

    const sourcePages = getJournalPagesForTransfer(sourceJournal)
      .filter(isStickerPage)
      .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    if (!sourcePages.length) {
      await removeStickerSections(sourceJournal);
      return { moved: 0 };
    }

    const collisions = sourcePages.filter(page => targetJournal.pages?.get?.(page.id));
    if (collisions.length) {
      throw new Error(i18n("ERRORS.JOURNAL_TRANSFER_ID_COLLISION"));
    }

    let nextSort = getJournalPagesForTransfer(targetJournal)
      .reduce((maximum, page) => Math.max(maximum, Number(page?.sort || 0)), 0);
    const pageData = sourcePages.map(page => {
      nextSort += Number(globalThis.CONST?.SORT_INTEGER_DENSITY) || 100000;
      const data = foundry.utils.deepClone(page.toObject());
      delete data._stats;
      data.category = null;
      data.sort = nextSort;
      data.title = {
        ...(data.title || {}),
        show: data.title?.show !== false,
        level: 1
      };
      return data;
    });

    const transferIds = sourcePages.map(page => page.id);
    let created = [];
    try {
      created = await targetJournal.createEmbeddedDocuments("JournalEntryPage", pageData, {
        keepId: true
      });
      for (const id of transferIds) moduleState.data.transferringPageIds.add(id);
      await sourceJournal.deleteEmbeddedDocuments("JournalEntryPage", transferIds);
    } catch (error) {
      if (created.length) {
        try {
          await targetJournal.deleteEmbeddedDocuments("JournalEntryPage", created.map(page => page.id));
        } catch (rollbackError) {
          console.error("Ginzzzu's Stickers | Journal transfer rollback failed", rollbackError);
        }
      }
      throw error;
    } finally {
      await Promise.resolve();
      for (const id of transferIds) moduleState.data.transferringPageIds.delete(id);
    }

    await removeStickerSections(sourceJournal);
    return { moved: created.length };
  }

  function getJournalPagesForTransfer(journal) {
    if (!journal?.pages) return [];
    if (Array.isArray(journal.pages)) return [...journal.pages];
    if (Array.isArray(journal.pages.contents)) return [...journal.pages.contents];
    try {
      return [...journal.pages];
    } catch (_error) {
      return [];
    }
  }

  async function ensureJournal({ create = true } = {}) {
    if (!isGM()) return null;

    const existing = getJournalFromWorld();
    if (existing) return activateStickerJournal(existing);

    if (!create) return null;
    if (moduleState.data.journalPromise) return moduleState.data.journalPromise;

    moduleState.data.journalPromise = createStickerJournal();
    try {
      return await moduleState.data.journalPromise;
    } finally {
      moduleState.data.journalPromise = null;
    }
  }

  function getStickerPages(journal = getJournalFromWorld()) {
    if (!journal) return [];
    return journal.pages
      .filter(isStickerPage)
      .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  }

  function resolveStickerPage(pageOrId) {
    if (isStickerPage(pageOrId)) return pageOrId;

    const id = typeof pageOrId === "string" ? pageOrId : pageOrId?.id;
    if (!id) return null;
    return getStickerPages().find(page => page.id === id) ?? null;
  }

  function isPageVisibleForCurrentScene(page) {
    const meta = page?.getFlag?.(NS, FLAGS.page) || {};
    if (meta.visible === false) return false;
    const currentSceneId = canvas?.scene?.id;
    if (sanitizeScope(meta.scope) === "scene") {
      if (!currentSceneId || !getStickerSceneIds(meta).includes(currentSceneId)) return false;
    }
    if (sanitizePlacementMode(meta.placementMode) === "canvas") {
      if (!currentSceneId || !getCanvasPlacement(meta, currentSceneId)) return false;
    }
    return isStickerLevelVisible(meta) && isTokenBindingVisibleForGM(meta);
  }

  async function createSticker({
    name = i18n("DEFAULTS.NEW_TITLE"),
    content = i18n("DEFAULTS.NEW_CONTENT"),
    color = null,
    scope = "scene",
    sceneId = null,
    sceneIds = [],
    sceneLevels = {},
    fontSize = "normal",
    highlightColor = "yellow",
    labels = [],
    uiMode = null,
    tokenBinding = null,
    tokenConnectorMode = null,
    placementMode = "screen",
    canvasPlacements = {},
    canvasSizes = {},
    centerOnScreen = true,
    screenPosition = null,
    sourcePageUuid = null,
    width = null,
    height = null
  } = {}) {
    if (!isGM()) {
      ui.notifications?.warn?.(i18n("ERRORS.GM_ONLY_STICKERS"));
      return null;
    }

    const journal = await ensureJournal();
    if (!journal) return null;

    let normalizedScope = sanitizeScope(scope);
    const hasExplicitScenes = Array.isArray(sceneIds) && sceneIds.length > 0;
    let normalizedSceneIds = normalizedScope === "scene"
      ? sanitizeSceneIds(sceneIds, sceneId || (hasExplicitScenes ? null : canvas?.scene?.id || null))
      : [];
    if (normalizedScope === "scene" && !normalizedSceneIds.length) normalizedScope = "global";
    const normalizedColor = sanitizeColor(
      color || game.settings.get(NS, SETTINGS.lastColor) || "parchment"
    );
    const normalizedLabels = sanitizeLabels(labels);
    const normalizedPlacementMode = sanitizePlacementMode(placementMode);
    const defaultUiMode = game.settings.get(NS, SETTINGS.defaultUiMode) || "standard";
    const normalizedUiMode = sanitizeUiMode(uiMode || defaultUiMode);
    const normalizedSourcePageUuid = String(sourcePageUuid || "").trim();
    const journalPlacement = await prepareStickerPagePlacement(journal, normalizedLabels);
    const pageId = foundry.utils.randomID();

    const pageData = {
      _id: pageId,
      name: String(name || i18n("DEFAULTS.NEW_TITLE")).trim() || i18n("DEFAULTS.NEW_TITLE"),
      type: "text",
      category: journalPlacement.category ?? null,
      sort: journalPlacement.sort,
      title: {
        show: true,
        level: journalPlacement.level
      },
      text: {
        content: normalizeStickerContentMarkup(String(content ?? "")),
        format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML
      },
      flags: {
        [NS]: {
          [FLAGS.page]: {
            schemaVersion: SCHEMA_VERSION,
            visible: true,
            color: normalizedColor,
            scope: normalizedScope,
            sceneIds: normalizedScope === "scene" ? normalizedSceneIds : [],
            sceneId: normalizedScope === "scene" ? (normalizedSceneIds[0] || null) : null,
            sceneLevels: sanitizeSceneLevels(sceneLevels, normalizedScope === "scene" ? normalizedSceneIds : []),
            locked: false,
            fontSize: sanitizeFontSize(fontSize),
            highlightColor: sanitizeHighlightColor(highlightColor),
            labels: normalizedLabels,
            uiMode: normalizedUiMode,
            placementMode: normalizedPlacementMode,
            canvasPlacements: sanitizeCanvasPlacements(canvasPlacements),
            canvasSizes: sanitizeCanvasSizes(canvasSizes),
            share: sanitizeShareConfig(null),
            tokenBinding: sanitizeTokenBinding(tokenBinding),
            tokenConnectorMode: sanitizeTokenConnectorMode(tokenConnectorMode, getDefaultTokenConnectorMode()),
            ...(normalizedSourcePageUuid ? { sourcePageUuid: normalizedSourcePageUuid } : {})
          }
        }
      }
    };

    let initialLayoutCreated = false;
    if (normalizedPlacementMode === "screen" && centerOnScreen !== false) {
      const initialLayout = createInitialScreenLayout?.({
        width,
        height,
        position: screenPosition
      });
      if (initialLayout && typeof initialLayout === "object") {
        const worldLayout = getWorldLayout();
        worldLayout[pageId] = initialLayout;
        await writeWorldLayout(worldLayout);
        initialLayoutCreated = true;
      }
    }

    try {
      const [page] = await journal.createEmbeddedDocuments("JournalEntryPage", [pageData], {
        keepId: true
      });
      await game.settings.set(NS, SETTINGS.lastColor, normalizedColor);
      return page ?? null;
    } catch (error) {
      if (initialLayoutCreated) {
        const worldLayout = getWorldLayout();
        delete worldLayout[pageId];
        await writeWorldLayout(worldLayout);
      }
      throw error;
    }
  }

  async function updateSticker(pageOrId, changes = {}) {
    const page = resolveStickerPage(pageOrId);
    if (!page) throw new Error(i18n("ERRORS.PAGE_NOT_FOUND"));

    if (!isGM() || !page.canUserModify?.(game.user, "update")) {
      ui.notifications?.warn?.(i18n("ERRORS.GM_ONLY_STICKERS"));
      return null;
    }

    const updateData = {};

    if (Object.hasOwn(changes, "name")) {
      updateData.name = String(changes.name || i18n("DEFAULTS.NEW_TITLE")).trim() || i18n("DEFAULTS.NEW_TITLE");
    }

    if (Object.hasOwn(changes, "content")) {
      updateData["text.content"] = normalizeStickerContentMarkup(String(changes.content ?? ""));
    }

    const currentMeta = foundry.utils.deepClone(page.getFlag(NS, FLAGS.page) || {});
    let metaChanged = false;

    if (Object.hasOwn(changes, "visible")) {
      currentMeta.visible = changes.visible !== false;
      metaChanged = true;
    }
    if (Object.hasOwn(changes, "color")) {
      currentMeta.color = sanitizeColor(changes.color);
      metaChanged = true;
    }
    if (Object.hasOwn(changes, "locked")) {
      currentMeta.locked = changes.locked === true;
      metaChanged = true;
    }
    if (Object.hasOwn(changes, "fontSize")) {
      currentMeta.fontSize = sanitizeFontSize(changes.fontSize);
      metaChanged = true;
    }
    if (Object.hasOwn(changes, "highlightColor")) {
      currentMeta.highlightColor = sanitizeHighlightColor(changes.highlightColor);
      metaChanged = true;
    }
    if (Object.hasOwn(changes, "labels")) {
      currentMeta.labels = sanitizeLabels(changes.labels);
      metaChanged = true;
    }
    if (Object.hasOwn(changes, "uiMode")) {
      currentMeta.uiMode = sanitizeUiMode(changes.uiMode);
      metaChanged = true;
    }
    if (Object.hasOwn(changes, "share")) {
      currentMeta.share = sanitizeShareConfig(changes.share);
      metaChanged = true;
    }
    if (Object.hasOwn(changes, "tokenBinding")) {
      currentMeta.tokenBinding = sanitizeTokenBinding(changes.tokenBinding);
      metaChanged = true;
    }
    if (Object.hasOwn(changes, "tokenConnectorMode")) {
      currentMeta.tokenConnectorMode = sanitizeTokenConnectorMode(changes.tokenConnectorMode, getDefaultTokenConnectorMode());
      metaChanged = true;
    }
    if (Object.hasOwn(changes, "placementMode")) {
      currentMeta.placementMode = sanitizePlacementMode(changes.placementMode);
      metaChanged = true;
    }
    if (Object.hasOwn(changes, "canvasPlacements")) {
      currentMeta.canvasPlacements = sanitizeCanvasPlacements(changes.canvasPlacements);
      metaChanged = true;
    }
    if (Object.hasOwn(changes, "canvasSizes")) {
      currentMeta.canvasSizes = sanitizeCanvasSizes(changes.canvasSizes);
      metaChanged = true;
    }

    if (Object.hasOwn(changes, "scope") || Object.hasOwn(changes, "sceneIds") || Object.hasOwn(changes, "sceneId")) {
      let nextScope = Object.hasOwn(changes, "scope")
        ? sanitizeScope(changes.scope)
        : sanitizeScope(currentMeta.scope);
      let nextSceneIds = nextScope === "scene"
        ? (Object.hasOwn(changes, "sceneIds")
          ? sanitizeSceneIds(changes.sceneIds, Object.hasOwn(changes, "sceneId") ? changes.sceneId : null)
          : (Object.hasOwn(changes, "sceneId")
            ? sanitizeSceneIds([], changes.sceneId)
            : getStickerSceneIds(currentMeta)))
        : [];
      if (nextScope === "scene" && !nextSceneIds.length) nextScope = "global";
      currentMeta.scope = nextScope;
      currentMeta.sceneIds = nextScope === "scene" ? nextSceneIds : [];
      currentMeta.sceneId = nextScope === "scene" ? (nextSceneIds[0] || null) : null;
      metaChanged = true;
    }

    if (sanitizePlacementMode(currentMeta.placementMode) === "canvas") {
      const canvasSceneIds = sanitizeSceneIds([
        ...(Array.isArray(currentMeta.sceneIds) ? currentMeta.sceneIds : []),
        currentMeta.sceneId,
        ...Object.keys(getCanvasPlacements(currentMeta))
      ]);
      if (canvasSceneIds.length) {
        currentMeta.scope = "scene";
        currentMeta.sceneIds = canvasSceneIds;
        currentMeta.sceneId = canvasSceneIds[0] || null;
        metaChanged = true;
      }
    }

    if (metaChanged || Object.hasOwn(changes, "sceneLevels")) {
      const selection = sanitizeSceneLevels(
        Object.hasOwn(changes, "sceneLevels") ? changes.sceneLevels : currentMeta.sceneLevels,
        getStickerSceneIds(currentMeta)
      );
      // Replace the map so switching back to All Levels removes old scene keys.
      currentMeta.sceneLevels = foundry.data.operators.ForcedReplacement.create(selection);
      metaChanged = true;
    }

    if (metaChanged) updateData[`flags.${NS}.${FLAGS.page}`] = currentMeta;
    if (!Object.keys(updateData).length) return page;

    const wasShared = isStickerShared(page);
    const updated = await page.update(updateData);
    if (isGM() && (wasShared || isStickerShared(updated))) scheduleShareBroadcast();
    return updated;
  }

  async function deleteSticker(pageOrId) {
    const page = resolveStickerPage(pageOrId);
    if (!page) return false;
    await page.delete();
    return true;
  }

  async function cleanupStaleLayouts() {
    if (!isGM()) return 0;

    const validPageIds = new Set(getStickerPages().map(page => page.id));
    const worldLayout = getWorldLayout();
    let removed = 0;

    for (const pageId of Object.keys(worldLayout)) {
      if (validPageIds.has(pageId)) continue;
      delete worldLayout[pageId];
      removed += 1;
    }

    if (removed) await writeWorldLayout(worldLayout);
    return removed;
  }

  async function normalizeStickerMetadata() {
    if (!isGM() || !game.user?.active || game.users.filter(user => user.active && user.isGM)
      .sort((a, b) => String(a.id).localeCompare(String(b.id)))[0]?.id !== game.user.id) return 0;

    const journal = getJournalFromWorld();
    if (!journal) return 0;

    const validSceneIds = new Set((game.scenes || []).map(scene => scene.id));
    const updates = [];

    for (const page of getStickerPages(journal)) {
      const current = foundry.utils.deepClone(page.getFlag(NS, FLAGS.page) || {});
      const normalized = {
        ...migrateStickerSceneLevels(current),
        visible: current.visible !== false,
        color: sanitizeColor(current.color),
        scope: sanitizeScope(current.scope),
        locked: current.locked === true,
        fontSize: sanitizeFontSize(current.fontSize),
        highlightColor: sanitizeHighlightColor(current.highlightColor),
        labels: sanitizeLabels(current.labels),
        uiMode: sanitizeUiMode(current.uiMode),
        placementMode: sanitizePlacementMode(current.placementMode),
        canvasPlacements: sanitizeCanvasPlacements(current.canvasPlacements),
        canvasSizes: sanitizeCanvasSizes(current.canvasSizes),
        share: sanitizeShareConfig(current.share),
        tokenBinding: validateTokenBindingAgainstWorld(current.tokenBinding),
        tokenConnectorMode: getStickerTokenConnectorMode(current)
      };

      normalized.canvasPlacements = Object.fromEntries(
        Object.entries(normalized.canvasPlacements).filter(([sceneId]) => validSceneIds.has(sceneId))
      );
      normalized.canvasSizes = Object.fromEntries(
        Object.entries(normalized.canvasSizes).filter(([sceneId]) => validSceneIds.has(sceneId))
      );

      let validAssignedSceneIds = getStickerSceneIds(current).filter(sceneId => validSceneIds.has(sceneId));
      if (normalized.placementMode === "canvas") {
        validAssignedSceneIds = sanitizeSceneIds([
          ...validAssignedSceneIds,
          ...Object.keys(normalized.canvasPlacements)
        ]).filter(sceneId => validSceneIds.has(sceneId));
        if (validAssignedSceneIds.length) {
          normalized.scope = "scene";
          normalized.sceneIds = validAssignedSceneIds;
          normalized.sceneId = validAssignedSceneIds[0] || null;
        } else {
          normalized.placementMode = "screen";
        }
      }

      if (normalized.placementMode !== "canvas") {
        if (normalized.scope === "scene" && !validAssignedSceneIds.length) {
          normalized.scope = "global";
          normalized.sceneIds = [];
          normalized.sceneId = null;
        } else if (normalized.scope === "scene") {
          normalized.sceneIds = validAssignedSceneIds;
          normalized.sceneId = validAssignedSceneIds[0] || null;
        } else {
          normalized.sceneIds = [];
          normalized.sceneId = null;
        }
      }

      if (JSON.stringify(current) === JSON.stringify(normalized)) continue;
      updates.push({
        _id: page.id,
        [`flags.${NS}.${FLAGS.page}`]: normalized
      });
    }

    if (!updates.length) return 0;
    for (const update of updates) moduleState.editor.locallyUpdatingPageIds.add(update._id);
    try {
      await journal.updateEmbeddedDocuments("JournalEntryPage", updates);
    } finally {
      for (const update of updates) moduleState.editor.locallyUpdatingPageIds.delete(update._id);
    }
    return updates.length;
  }

  async function runMaintenance() {
    if (!isGM()) return { layoutsRemoved: 0, pagesNormalized: 0 };

    const pagesNormalized = await normalizeStickerMetadata();
    const layoutsRemoved = await cleanupStaleLayouts();

    if (pagesNormalized || layoutsRemoved) {
      console.info(i18n("LOG.MAINTENANCE_COMPLETE", {
        pages: pagesNormalized,
        layouts: layoutsRemoved
      }));
    }

    return { layoutsRemoved, pagesNormalized };
  }

  return Object.freeze({
    getRawFlag,
    getJournalFlag,
    getPageFlag,
    getTemplateFlag,
    isStickerJournal,
    isStickerPage,
    isStickerTemplatePage,
    activateStickerJournal,
    getJournalOrganization,
    configureJournalOrganization,
    getJournalFromWorld,
    rememberJournal,
    createStickerJournal,
    transferStickerPages,
    ensureJournal,
    getStickerPages,
    resolveStickerPage,
    isPageVisibleForCurrentScene,
    createSticker,
    updateSticker,
    deleteSticker,
    cleanupStaleLayouts,
    normalizeStickerMetadata,
    runMaintenance
  });
}
