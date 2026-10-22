import {
  ALLOWED_COLORS,
  ALLOWED_FONT_SIZES,
  ALLOWED_LABELS,
  ALLOWED_UI_MODES,
  AUTO_LAYOUT_GAP,
  AUTO_LAYOUT_UI_GAP,
  CANVAS_LAYER_ID,
  CANVAS_STICKER_SIZES,
  COLLAPSED_HEIGHT,
  DEFAULT_HEIGHT,
  EDGE_SNAP_DISTANCE,
  FLAGS,
  LAYER_ID,
  MENU_ID,
  MIN_HEIGHT,
  MIN_HEIGHT_COMPACT,
  MIN_WIDTH,
  MIN_WIDTH_COMPACT,
  NS,
  PLACEMENT_MODES,
  PLAYER_CANVAS_LAYER_ID,
  SAFE_MARGIN,
  SETTINGS,
  STICKER_CLASS,
  STICKER_LABEL_ICONS,
  STICKER_TEMPLATE_KEYS,
  TOKEN_BINDING_MODES,
  TOKEN_CONNECTOR_MODES,
  TOKEN_TARGET_KINDS
} from "./core/constants.js";
import {
  clamp,
  escapeHTML,
  getCanvasSizes,
  getCanvasPlacements,
  getStickerSceneIds,
  getStickerTokenBinding,
  getStickerTokenConnectorMode,
  getTextEditorClass,
  i18n,
  isGM,
  sanitizeColor,
  sanitizeFontSize,
  sanitizeHighlightColor,
  sanitizeLabels,
  sanitizePlacementMode,
  sanitizeScope,
  sanitizeTokenBinding,
  sanitizeTokenConnectorMode,
  sanitizeUiMode
} from "./core/utils.js";
import { moduleState } from "./core/state.js";
import {
  getWorldLayout,
  writeWorldLayout
} from "./data/layout-store.js";
import { createStickerRepository } from "./data/sticker-repository.js";
import { createStickerTemplateRepository } from "./data/sticker-templates.js";
import { createStickerCanvasController } from "./canvas/sticker-canvas.js";
import { createStickerEditor } from "./editor/sticker-editor.js";
import { createStickerRenderer } from "./ui/sticker-renderer.js";
import { createTokenBindings } from "./tokens/token-bindings.js";
import { createTokenConnectors } from "./tokens/token-connectors.js";
import { createPlayerSharing } from "./sharing/player-sharing.js";
import { createContentVisibility } from "./sharing/content-visibility.js";
import { createStickerSceneControls } from "./ui/scene-controls.js";
import { createStickerDialogs } from "./ui/dialogs.js";
import { createStickerMenu } from "./ui/sticker-menu.js";
import { createStickerCatalog } from "./ui/sticker-catalog.js";
import { createStickerTemplateManager } from "./ui/template-manager.js";
import { registerJournalSectionDecorators } from "./ui/journal-sections.js";
import { registerJournalPageDropIntegration } from "./integrations/journal-page-drop.js";

let stickerRepository;
let stickerCanvas;
let stickerEditor;
let stickerRenderer;
let playerSharing;
let contentVisibility;
let stickerSceneControls;
let stickerDialogs;
let stickerMenu;
let stickerCatalog;
let stickerTemplates;
let stickerTemplateManager;
let tokenConnectors;

registerJournalSectionDecorators();

const tokenBindings = createTokenBindings({
  resolveStickerPage: (...args) => stickerRepository.resolveStickerPage(...args),
  updateSticker: (...args) => stickerRepository.updateSticker(...args),
  refreshStickerCatalog: (...args) => refreshStickerCatalog(...args),
  getStickerPages: (...args) => stickerRepository.getStickerPages(...args),
  refreshStickerElement: (...args) => stickerRenderer.refreshStickerElement(...args),
  getStickerShare: (...args) => playerSharing.getStickerShare(...args),
  openStickerShareDialog: (...args) => playerSharing.openStickerShareDialog(...args),
  scheduleShareBroadcast: (...args) => playerSharing.scheduleShareBroadcast(...args),
  requestSharedStickers: (...args) => playerSharing.requestSharedStickers(...args),
  renderPlayerSharedStickers: (...args) => playerSharing.renderPlayerSharedStickers(...args)
});

const {
  getTokenDocumentActorId,
  resolveExactTokenTarget,
  getAllWorldTokenDocuments,
  tokenDocumentMatchesTarget,
  tokenBindingMatchesDocuments,
  getCurrentSceneTokenDocuments,
  getControlledTokenDocuments,
  getPlayerClickedTokenDocument,
  getPlayerClickedTokenDocuments,
  findTokenPlaceableFromPointerTarget,
  setPlayerClickedTokenDocument,
  handlePlayerTokenPointerDown,
  bindPlayerTokenClickTracking,
  isTokenBindingVisibleForGM,
  isTokenBindingVisibleForPlayerPayload,
  validateTokenBindingAgainstWorld,
  getTokenBindingModeLabel,
  getTokenTargetLabel,
  getTokenBindingSummary,
  tokenDocumentToExactTarget,
  getTokenBindingDialogData,
  buildTokenBindingDialogContent,
  restoreControlledTokens,
  setScenePickerTokenVisual,
  updateScenePickerPanel,
  findVisibleTokenAtClientPoint,
  mergeScenePickerTargets,
  pickTokensOnCurrentScene,
  requestSceneTokenPickerFromDialog,
  handleTokenBindingDialogInteraction,
  readTokenBindingForm,
  waitForTokenBindingDialog,
  openStickerTokenDialog,
  bindControlledTokensToSticker,
  resolveDroppedTokenBindingTarget,
  bindTokenBindingDrop,
  getNavigableTokenCandidates,
  chooseNavigableToken,
  waitForCanvasScene,
  goToLinkedToken,
  scheduleTokenDependentRefresh
} = tokenBindings;

contentVisibility = createContentVisibility({
  updateSticker: (...args) => stickerRepository.updateSticker(...args),
  refreshStickerElement: (...args) => stickerRenderer?.refreshStickerElement(...args),
  refreshStickerCatalog: (...args) => stickerCatalog?.refreshStickerCatalog(...args),
  scheduleShareBroadcast: (...args) => playerSharing?.scheduleShareBroadcast(...args)
});

const {
  getPublicSharedContent,
  decorateMasterContentVisibility
} = contentVisibility;

playerSharing = createPlayerSharing({
  isStickerPage: (...args) => stickerRepository.isStickerPage(...args),
  resolveStickerPage: (...args) => stickerRepository.resolveStickerPage(...args),
  updateSticker: (...args) => stickerRepository.updateSticker(...args),
  refreshStickerCatalog: (...args) => refreshStickerCatalog(...args),
  getStickerPages: (...args) => stickerRepository.getStickerPages(...args),
  getCanvasStickerSize: (...args) => stickerCanvas.getCanvasStickerSize(...args),
  getFirstVisibleInterfaceRect: (...args) => stickerCanvas.getFirstVisibleInterfaceRect(...args),
  canvasPointToClient: (...args) => stickerCanvas.canvasPointToClient(...args),
  getCanvasStickerScale: (...args) => stickerCanvas.getCanvasStickerScale(...args),
  prepareStickerEntrance: (...args) => stickerCanvas.prepareStickerEntrance(...args),
  prepareChecklistInteractions: (...args) => stickerEditor.prepareChecklistInteractions(...args),
  isTokenBindingVisibleForPlayerPayload,
  getTokenBindingModeLabel,
  tokenBindingMatchesDocuments,
  getControlledTokenDocuments,
  refreshSceneControls: (...args) => stickerSceneControls.refreshSceneControls(...args),
  getPublicSharedContent
});

const {
  getStickerShare,
  isStickerShared,
  isShareVisibleToUser,
  getShareRecipientUserIds,
  hasUndismissedShareRecipients,
  getShareDismissedCount,
  getPlayerDismissStorageKey,
  getPlayerDismissedShares,
  setPlayerDismissedShares,
  getPlayerVisibilityStorageKey,
  getPlayerSceneVisibilityMap,
  getPlayerSceneVisibilityKey,
  arePlayerStickersVisible,
  setPlayerStickersVisible,
  applyPlayerStickerLayerVisibility,
  isPlayerShareDismissed,
  reconcilePlayerDismissedShares,
  dismissPlayerShare,
  getPlayerUsers,
  getShareRecipientCount,
  buildStickerShareDialogContent,
  handleShareDialogAutoMode,
  readStickerShareForm,
  openStickerShareDialog,
  stopStickerShare,
  reshowStickerShare,
  getPrimaryActiveGMId,
  shouldAnswerShareRequests,
  getSafeSharedContent,
  buildSharedStickerPayload,
  getSharedPayloadPlacementMode,
  getSharedPayloadCanvasPlacements,
  normalizeSharedStickerPayload,
  getSharedPayloadsForUser,
  emitShareSocket,
  sendSharedStickersToUser,
  broadcastAllSharedStickers,
  scheduleShareBroadcast,
  requestSharedStickers,
  isSharedPayloadVisibleForCurrentScene,
  ensurePlayerShareLayer,
  ensurePlayerCanvasShareLayer,
  ensurePlayerShareLayers,
  getPlayerShareWorkspace,
  getPlayerShareDefaultState,
  clampPlayerShareState,
  getPlayerSharedStickerRenderKey,
  getPlayerCanvasStickerSize,
  getPlayerCanvasPlacement,
  updatePlayerCanvasStickerDataset,
  applyPlayerCanvasStickerTransform,
  refreshPlayerCanvasStickerTransforms,
  schedulePlayerCanvasStickerTransformRefresh,
  enrichPlayerSharedContent,
  bindPlayerShareMove,
  togglePlayerShareCollapsed,
  createPlayerSharedStickerElement,
  renderPlayerSharedStickers,
  processPlayerShareDismissal,
  queuePlayerShareDismissal,
  handleShareSocket,
  registerShareSocket
} = playerSharing;

stickerRepository = createStickerRepository({
  isTokenBindingVisibleForGM,
  isStickerShared,
  scheduleShareBroadcast,
  validateTokenBindingAgainstWorld,
  createInitialScreenLayout: options => options?.position
    ? stickerCanvas?.createLayoutAtClientPoint?.(options)
    : stickerCanvas?.createCenteredLayout?.(options)
});

const {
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
} = stickerRepository;

stickerCanvas = createStickerCanvasController({
  resolveStickerPage,
  updateSticker,
  refreshStickerElement: (...args) => stickerRenderer.refreshStickerElement(...args),
  refreshStickerCatalog: (...args) => stickerCatalog?.refreshStickerCatalog(...args)
});

const {
  getBaseWidth,
  getCanvasStickerSize,
  getViewportLimits,
  isVisibleInterfaceElement,
  getFirstVisibleInterfaceRect,
  unionInterfaceRects,
  getSceneControlsInterfaceRect,
  getSceneNavigationInterfaceRect,
  getAutomaticLayoutWorkspace,
  adjustAutomaticPlacementForSceneNavigation,
  getWorkspaceLimits,
  normalizeLayout,
  denormalizeLayout,
  createDefaultLayout,
  ensureLayer,
  ensureCanvasLayer,
  getCanvasViewElement,
  getCanvasStickerSizeForMeta,
  setCanvasStickerSizeDataset,
  canvasPointToClient,
  clientPointToCanvas,
  isCanvasGridless,
  snapCanvasStickerPoint,
  getCanvasStickerScale,
  applyCanvasStickerTransform,
  refreshCanvasStickerTransforms,
  scheduleCanvasStickerTransformRefresh,
  cancelCanvasStickerPlacement,
  isCanvasPointerTarget,
  requestCanvasStickerPlacement,
  placeStickerOnCanvas,
  returnStickerToScreen,
  prepareStickerEntrance,
  consumeSceneEntranceAnimation,
  applyLayoutToElement,
  getElementRect,
  serializeElementLayout,
  saveElementLayouts,
  saveElementLayout,
  serializeElementSizePreservingAnchor,
  saveElementSize,
  getMovementDimensions,
  getLayerStickerElements,
  getAllStickerElements,
  setStickerSelected,
  clearStickerSelection,
  toggleStickerSelection,
  getSelectedStickerElements,
  prepareStickerSelectionMode,
  getGroupBounds,
  clampAndSnapMovement,
  bringToFront,
  bindMove,
  bindCanvasMove,
  bindCanvasSizeResize,
  bindHeightResize,
  bindSizeResize
} = stickerCanvas;

stickerTemplates = createStickerTemplateRepository({
  ensureJournal,
  getJournalFromWorld,
  getTemplateFlag,
  isStickerTemplatePage,
  resolveStickerPage,
  getStickerTemplateSize: page => getStickerTemplateSize(page)
});

const {
  getStickerTemplates,
  resolveStickerTemplate,
  getDefaultStickerTemplate,
  ensureStickerTemplates,
  findTemplateByName,
  createCustomTemplate,
  overwriteCustomTemplate,
  deleteCustomTemplate,
  applyTemplateManagerChanges
} = stickerTemplates;

stickerTemplateManager = createStickerTemplateManager({
  resolveStickerPage,
  ensureStickerTemplates,
  getStickerTemplates,
  findTemplateByName,
  createCustomTemplate,
  overwriteCustomTemplate,
  deleteCustomTemplate,
  applyTemplateManagerChanges
});

const {
  saveStickerAsTemplate,
  openTemplateManager
} = stickerTemplateManager;

stickerDialogs = createStickerDialogs({
  createSticker,
  resolveStickerPage,
  updateSticker,
  refreshStickerCatalog: (...args) => stickerCatalog?.refreshStickerCatalog(...args),
  applyAutomaticLayout: (...args) => applyAutomaticLayout(...args),
  getLayerStickerElements,
  ensureStickerTemplates,
  getStickerTemplates,
  resolveStickerTemplate,
  getDefaultStickerTemplate
});

const {
  chooseStickerTemplate,
  createStickerFromTemplate,
  confirmStickerDeletion,
  confirmStopStickerShare,
  confirmClearStickerTokenBindings,
  buildSceneAssignmentDialogContent,
  handleSceneAssignmentAutoMode,
  readSceneAssignmentForm,
  openStickerSceneDialog,
  chooseAutomaticLayoutMode,
  openAutomaticLayoutDialog
} = stickerDialogs;

stickerMenu = createStickerMenu({
  resolveStickerPage,
  createDefaultLayout,
  applyCanvasStickerTransform,
  getElementRect,
  normalizeLayout,
  applyLayoutToElement,
  updateSticker,
  refreshStickerCatalog: (...args) => stickerCatalog?.refreshStickerCatalog(...args),
  getControlledTokenDocuments,
  getStickerShare,
  getShareRecipientCount,
  getShareDismissedCount,
  openStickerSceneDialog,
  openStickerTokenDialog,
  bindControlledTokensToSticker,
  goToLinkedToken,
  openStickerShareDialog,
  reshowStickerShare,
  stopStickerShare,
  addChecklistToSticker: (...args) => stickerEditor?.addChecklistToSticker(...args),
  duplicateSticker: (...args) => duplicateSticker(...args),
  saveStickerAsTemplate,
  confirmStickerDeletion,
  deleteSticker
});

const {
  closeStickerMenu,
  handleStickerMenuOutsidePointer,
  handleStickerMenuKeydown,
  positionStickerMenu,
  createMenuButton,
  setStickerCollapsed,
  updateStickerControlStates,
  openStickerMenu
} = stickerMenu;

stickerEditor = createStickerEditor({
  resolveStickerPage,
  updateSticker,
  refreshStickerCatalog: (...args) => stickerCatalog?.refreshStickerCatalog(...args),
  bringToFront,
  setStickerCollapsed,
  decorateMasterContentVisibility
});

const {
  renderStickerLabelMarkers,
  applyStickerLabelsToElement,
  prepareChecklistInteractions,
  toggleChecklistItem,
  promptChecklistItems,
  addChecklistToSticker,
  bindChecklistInteractions,
  readStickerDragPayload,
  enrichStickerContent,
  getStickerElements,
  getStickerElement,
  beginPageRefresh,
  isCurrentPageRefresh,
  invalidatePageRefresh,
  removeStickerElements,
  createHeaderButton,
  clearEditorTimers,
  disposeEditorState,
  disposeAllEditorStates,
  setEditorStatus,
  normalizeEditorContent,
  readEditorValues,
  editorHasUnsavedValues,
  markEditorChanged,
  leaveEditMode,
  saveStickerEditor,
  cancelStickerEditor,
  placeCaretAtEnd,
  rangeBelongsToElement,
  getCaretRangeFromPoint,
  captureEditorDropTarget,
  insertLinkIntoEditor,
  isPotentialDocumentDrag,
  handleStickerDocumentDrop,
  bindDocumentDrop,
  bindEditorOutsideSave,
  unbindEditorOutsideSave,
  enterEditMode
} = stickerEditor;

tokenConnectors = createTokenConnectors({
  getStickerPages,
  getStickerElement,
  canvasPointToClient
});

const {
  areTokenConnectorsVisible,
  setTokenConnectorsVisible,
  clearTokenConnectors,
  scheduleTokenConnectorRefresh,
  refreshTokenConnectors,
  initializeTokenConnectors
} = tokenConnectors;

stickerCatalog = createStickerCatalog({
  isPageVisibleForCurrentScene,
  getStickerPages,
  getTokenTargetLabel,
  getStickerShare,
  getShareDismissedCount,
  getTokenBindingSummary,
  resolveStickerPage,
  createStickerFromSceneControls: (...args) => stickerSceneControls?.createStickerFromSceneControls(...args),
  placeStickerOnCanvas,
  openStickerTokenDialog,
  goToLinkedToken,
  openStickerShareDialog,
  openStickerSceneDialog,
  updateSticker,
  waitForCanvasScene,
  setStickersVisible: (...args) => setStickersVisible(...args),
  refreshStickerElement: (...args) => stickerRenderer?.refreshStickerElement(...args),
  scheduleCanvasStickerTransformRefresh,
  getStickerElement,
  bringToFront,
  getCanvasViewElement,
  canvasPointToClient,
  clientPointToCanvas
});

const {
  stripStickerHTML,
  getCatalogFilterMatch,
  getCatalogPlacementFilterMatch,
  getCatalogScopeLabel,
  getCatalogSceneFilterMatch,
  closeStickerCatalog,
  refreshStickerCatalog,
  renderStickerCatalogList,
  focusCatalogSticker,
  clampCatalogPosition,
  positionStickerCatalogWindow,
  bindStickerCatalogMovement,
  openStickerCatalog
} = stickerCatalog;

stickerRenderer = createStickerRenderer({
  closeStickerMenu,
  ensureLayer,
  ensureCanvasLayer,
  isStickerPage,
  removePageLayout,
  isPageVisibleForCurrentScene,
  createDefaultLayout,
  prepareStickerEntrance,
  setCanvasStickerSizeDataset,
  applyCanvasStickerTransform,
  isStickerShared,
  getTokenBindingSummary,
  bindCanvasMove,
  bindCanvasSizeResize,
  applyLayoutToElement,
  bindMove,
  bindHeightResize,
  bindSizeResize,
  bindTokenBindingDrop,
  openStickerShareDialog,
  openStickerSceneDialog,
  openStickerTokenDialog,
  stopStickerShare,
  confirmStopStickerShare,
  confirmClearStickerTokenBindings,
  updateStickerControlStates,
  bringToFront,
  updateSticker,
  refreshStickerCatalog: (...args) => stickerCatalog?.refreshStickerCatalog(...args),
  openStickerMenu,
  setStickerCollapsed,
  closeStickerCatalog,
  clearStickerSelection,
  getStickerPages,
  refreshCanvasStickerTransforms,
  beginPageRefresh,
  getStickerElement,
  disposeEditorState,
  removeStickerElements,
  setEditorStatus,
  isCurrentPageRefresh,
  getStickerElements,
  renderStickerLabelMarkers,
  createHeaderButton,
  enrichStickerContent,
  prepareChecklistInteractions,
  decorateMasterContentVisibility,
  bindDocumentDrop,
  bindChecklistInteractions,
  placeStickerOnCanvas,
  returnStickerToScreen,
  saveStickerEditor,
  cancelStickerEditor,
  enterEditMode,
  markEditorChanged,
  disposeAllEditorStates
});

const {
  refreshStickerElement,
  createStickerElement,
  renderStickers
} = stickerRenderer;

stickerSceneControls = createStickerSceneControls({
  setStickersVisible,
  createStickerFromTemplate,
  ensureJournal,
  arePlayerStickersVisible,
  setPlayerStickersVisible,
  showAllHiddenStickers,
  collectOnScreen,
  openAutomaticLayoutDialog,
  openStickerCatalog,
  areTokenConnectorsVisible,
  setTokenConnectorsVisible,
  openTemplateManager
});

const {
  getNextControlOrder,
  refreshSceneControls,
  createStickerFromSceneControls,
  openStickerJournal,
  findPlayerStickerPrimaryControl,
  updatePlayerStickerPrimaryControlState,
  bindPlayerStickerPrimaryControl,
  registerStickerSceneControls
} = stickerSceneControls;

registerJournalPageDropIntegration({
  createSticker
});



function getStickerTemplateSize(page) {
  const meta = page?.getFlag?.(NS, FLAGS.page) || {};
  if (sanitizePlacementMode(meta.placementMode) === "canvas") {
    const size = getCanvasStickerSizeForMeta(meta);
    return { width: size.width, height: size.height };
  }

  const worldLayout = getWorldLayout();
  const layout = worldLayout[page?.id];
  if (layout && typeof layout === "object") {
    const resolved = denormalizeLayout(layout);
    return { width: resolved.width, height: resolved.height };
  }

  const element = page?.id ? getStickerElement(page.id) : null;
  if (element) {
    const isCompact = element.classList.contains("is-compact");
    const minW = isCompact ? MIN_WIDTH_COMPACT : MIN_WIDTH;
    const minH = isCompact ? MIN_HEIGHT_COMPACT : MIN_HEIGHT;
    const width = Number.parseFloat(element.style.width) || element.offsetWidth || getBaseWidth();
    const height = Number(element.dataset.expandedHeight)
      || Number.parseFloat(element.style.height)
      || element.offsetHeight
      || DEFAULT_HEIGHT;
    return {
      width: Math.max(minW, Math.round(width)),
      height: Math.max(minH, Math.round(height))
    };
  }

  return { width: getBaseWidth(), height: DEFAULT_HEIGHT };
}

async function duplicateSticker(pageOrId) {
  const page = resolveStickerPage(pageOrId);
  if (!page) return null;

  const meta = page.getFlag(NS, FLAGS.page) || {};
  const duplicate = await createSticker({
    name: i18n("DEFAULTS.COPY_NAME", { name: page.name || i18n("DEFAULTS.UNTITLED") }),
    content: String(page.text?.content ?? ""),
    color: sanitizeColor(meta.color),
    scope: sanitizeScope(meta.scope),
    sceneIds: getStickerSceneIds(meta),
    sceneLevels: meta.sceneLevels,
    sceneId: getStickerSceneIds(meta)[0] || null,
    fontSize: sanitizeFontSize(meta.fontSize),
    highlightColor: sanitizeHighlightColor(meta.highlightColor),
    labels: sanitizeLabels(meta.labels),
    uiMode: sanitizeUiMode(meta.uiMode),
    tokenBinding: getStickerTokenBinding(meta),
    tokenConnectorMode: getStickerTokenConnectorMode(meta),
    placementMode: sanitizePlacementMode(meta.placementMode),
    centerOnScreen: false,
    canvasSizes: getCanvasSizes(meta),
    canvasPlacements: Object.fromEntries(
      Object.entries(getCanvasPlacements(meta)).map(([sceneId, position]) => {
        const gridSize = Number(game.scenes?.get(sceneId)?.grid?.size);
        const offset = Number.isFinite(gridSize) && gridSize > 0
          ? clamp(gridSize * 0.5, 24, 80)
          : 36;
        return [sceneId, {
          x: position.x + offset,
          y: position.y + offset
        }];
      })
    )
  });
  if (!duplicate) return null;

  const worldLayout = getWorldLayout();
  const sourceLayout = worldLayout[page.id];
  if (sanitizePlacementMode(meta.placementMode) === "screen" && sourceLayout && typeof sourceLayout === "object") {
    const sourceRect = denormalizeLayout(sourceLayout);
    const width = sourceRect.width;
    const height = sourceRect.height;
    const limits = getViewportLimits(width, height);
    const left = clamp(sourceRect.left + 26, SAFE_MARGIN, limits.maxLeft);
    const top = clamp(sourceRect.top + 26, SAFE_MARGIN, limits.maxTop);
    worldLayout[duplicate.id] = {
      ...normalizeLayout(left, top, width, height),
      collapsed: false
    };
    await writeWorldLayout(worldLayout);
    await refreshStickerElement(duplicate, { animate: true });
  }

  ui.notifications?.info?.(i18n("NOTIFICATIONS.DUPLICATED"));
  return duplicate;
}

async function showAllHiddenStickers() {
  const hidden = getStickerPages().filter(page => {
    const meta = page.getFlag(NS, FLAGS.page) || {};
    return meta.visible === false;
  });

  if (!hidden.length) return 0;
  await Promise.all(hidden.map(page => updateSticker(page, { visible: true })));
  await renderStickers();
  return hidden.length;
}














function getCurrentSceneId() {
  return globalThis.canvas?.scene?.id || game.scenes?.current?.id || null;
}

function consumeSceneChange() {
  const currentSceneId = getCurrentSceneId();
  const previousSceneId = moduleState.canvas.lastSceneId;
  moduleState.canvas.lastSceneId = currentSceneId;
  return Boolean(previousSceneId && currentSceneId && previousSceneId !== currentSceneId);
}

async function setStickersVisible(visible, { animate = true } = {}) {
  if (!isGM()) return false;
  const next = visible !== false;
  const wasVisible = game.settings.get(NS, SETTINGS.visible) !== false;
  if (wasVisible !== next) await game.settings.set(NS, SETTINGS.visible, next);
  const layers = [ensureLayer(), ensureCanvasLayer()].filter(Boolean);
  for (const layer of layers) {
    layer.classList.toggle("is-hidden", !next);
    layer.setAttribute("aria-hidden", next ? "false" : "true");
  }

  if (next) {
    if (!wasVisible && animate) {
      layers.flatMap(layer => [...layer.querySelectorAll(`.${STICKER_CLASS}`)]).forEach((element, index) => {
        prepareStickerEntrance(element, Math.min(index, 6) * 35);
      });
    }
    scheduleCanvasStickerTransformRefresh();
  }

  scheduleTokenConnectorRefresh();
  return next;
}

async function toggleStickers() {
  const current = game.settings.get(NS, SETTINGS.visible) !== false;
  return setStickersVisible(!current);
}

function getStickerVisibilityTool() {
  const controls = ui.controls?.controls;
  const list = Array.isArray(controls) ? controls : Object.values(controls || {});
  const group = list.find(c => c?.name === "threeoStickers");
  if (!group) return null;
  const tools = Array.isArray(group.tools) ? group.tools : Object.values(group.tools || {});
  return tools.find(t => t?.name === "visibility") || null;
}

function refreshStickerVisibility() {
  if (!isGM()) return;
  const next = game.settings.get(NS, SETTINGS.visible) !== false;
  const layers = [ensureLayer(), ensureCanvasLayer()].filter(Boolean);
  for (const layer of layers) {
    layer.classList.toggle("is-hidden", !next);
    layer.setAttribute("aria-hidden", next ? "false" : "true");
  }
  scheduleTokenConnectorRefresh();
  const tool = getStickerVisibilityTool();
  if (tool && tool.active !== next) {
    tool.active = next;
    refreshSceneControls();
  }
}

async function collectOnScreen() {
  if (!isGM()) return;
  const layer = ensureLayer();
  if (!layer) return;

  const worldLayout = getWorldLayout();
  const elements = Array.from(layer.querySelectorAll(`.${STICKER_CLASS}`));

  elements.forEach((element, index) => {
    const isCompact = element.classList.contains("is-compact");
    const minH = isCompact ? MIN_HEIGHT_COMPACT : MIN_HEIGHT;
    const rect = getElementRect(element);
    const collapsed = element.classList.contains("is-collapsed");
    const expandedHeight = collapsed
      ? (Number(element.dataset.expandedHeight) || DEFAULT_HEIGHT)
      : rect.height;
    const width = Math.min(rect.width, Math.max(1, window.innerWidth - SAFE_MARGIN * 2));
    const height = Math.min(expandedHeight, Math.max(minH, window.innerHeight - SAFE_MARGIN * 2));
    const displayHeight = collapsed ? COLLAPSED_HEIGHT : height;
    const fallback = denormalizeLayout(createDefaultLayout(index));
    const limits = getViewportLimits(width, displayHeight);
    const left = clamp(rect.left, SAFE_MARGIN, limits.maxLeft);
    const top = clamp(rect.top, SAFE_MARGIN, limits.maxTop);

    element.style.left = `${Math.round(Number.isFinite(left) ? left : fallback.left)}px`;
    element.style.top = `${Math.round(Number.isFinite(top) ? top : fallback.top)}px`;
    element.style.width = `${Math.round(width)}px`;
    element.style.height = `${Math.round(height)}px`;
    element.dataset.expandedHeight = String(Math.round(height));

    worldLayout[element.dataset.pageId] = {
      ...normalizeLayout(
        parseFloat(element.style.left),
        parseFloat(element.style.top),
        width,
        displayHeight,
        height,
        collapsed ? "collapsed" : "expanded"
      ),
      collapsed
    };
  });

  await writeWorldLayout(worldLayout);
  scheduleTokenConnectorRefresh();
}

function getAutomaticLayoutTargets() {
  const visible = getLayerStickerElements().filter(element => !element.classList.contains("is-locked"));
  if (!moduleState.selection.ids.size) return visible;
  return visible.filter(element => moduleState.selection.ids.has(element.dataset.pageId));
}

function getAutomaticLayoutEntries(elements, { collapse = false } = {}) {
  return elements.map(element => {
    const rect = getElementRect(element);
    const wasCollapsed = element.classList.contains("is-collapsed");
    const expandedHeight = wasCollapsed
      ? (Number(element.dataset.expandedHeight) || DEFAULT_HEIGHT)
      : rect.height;
    const collapsed = collapse || wasCollapsed;
    return {
      element,
      width: rect.width,
      displayHeight: collapsed ? COLLAPSED_HEIGHT : rect.height,
      expandedHeight,
      collapsed
    };
  });
}

function planGridLayout(entries) {
  const gap = AUTO_LAYOUT_GAP;
  const workspace = getAutomaticLayoutWorkspace();
  const maxWidth = Math.max(...entries.map(entry => entry.width), MIN_WIDTH_COMPACT);
  const maxHeight = Math.max(...entries.map(entry => entry.displayHeight), COLLAPSED_HEIGHT);
  const columns = Math.max(1, Math.floor((workspace.width + gap) / (maxWidth + gap)));

  return entries.map((entry, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const left = workspace.left + column * (maxWidth + gap);
    const top = workspace.top + row * (maxHeight + gap);
    const limits = getWorkspaceLimits(workspace, entry.width, entry.displayHeight);
    return adjustAutomaticPlacementForSceneNavigation({
      left: clamp(left, workspace.left, limits.maxLeft),
      top: clamp(top, workspace.top, limits.maxTop)
    }, entry.width, entry.displayHeight, workspace);
  });
}

function planCascadeLayout(entries) {
  const step = 30;
  const workspace = getAutomaticLayoutWorkspace();
  return entries.map((entry, index) => {
    const limits = getWorkspaceLimits(workspace, entry.width, entry.displayHeight);
    const availableX = Math.max(0, limits.maxLeft - workspace.left);
    const availableY = Math.max(0, limits.maxTop - workspace.top);
    const stepsX = Math.max(1, Math.floor(availableX / step) + 1);
    const stepsY = Math.max(1, Math.floor(availableY / step) + 1);
    const offsetIndex = index % Math.max(1, Math.min(stepsX, stepsY));
    return adjustAutomaticPlacementForSceneNavigation({
      left: clamp(workspace.left + offsetIndex * step, workspace.left, limits.maxLeft),
      top: clamp(workspace.top + offsetIndex * step, workspace.top, limits.maxTop)
    }, entry.width, entry.displayHeight, workspace);
  });
}

function planColumnLayout(entries, side = "left") {
  const gap = AUTO_LAYOUT_GAP;
  const workspace = getAutomaticLayoutWorkspace();
  const placements = [];
  let columnOffset = 0;
  let columnWidth = 0;
  let top = workspace.top;

  for (const entry of entries) {
    if (top > workspace.top && top + entry.displayHeight > workspace.bottom) {
      columnOffset += columnWidth + gap;
      columnWidth = 0;
      top = workspace.top;
    }

    const desiredLeft = side === "right"
      ? workspace.right - columnOffset - entry.width
      : workspace.left + columnOffset;
    const limits = getWorkspaceLimits(workspace, entry.width, entry.displayHeight);
    let placement = {
      left: clamp(desiredLeft, workspace.left, limits.maxLeft),
      top: clamp(top, workspace.top, limits.maxTop)
    };
    placement = adjustAutomaticPlacementForSceneNavigation(
      placement,
      entry.width,
      entry.displayHeight,
      workspace
    );
    placements.push(placement);
    top = placement.top + entry.displayHeight + gap;
    columnWidth = Math.max(columnWidth, entry.width);
  }

  return placements;
}

function planCollapsedTopLayout(entries) {
  const gap = 8;
  const baseWorkspace = getAutomaticLayoutWorkspace();
  const navigationRect = getSceneNavigationInterfaceRect();
  const minimumEntryWidth = Math.min(
    ...entries.map(entry => entry.width),
    MIN_WIDTH_COMPACT
  );

  const workspace = { ...baseWorkspace };
  if (navigationRect) {
    const desiredLeft = Math.ceil(navigationRect.right + AUTO_LAYOUT_UI_GAP);
    const desiredTop = Math.max(SAFE_MARGIN, Math.round(navigationRect.top));
    const hasRoomBesideNavigation = baseWorkspace.right - desiredLeft >= minimumEntryWidth;

    if (hasRoomBesideNavigation) {
      workspace.left = Math.max(baseWorkspace.left, desiredLeft);
      workspace.top = Math.min(
        desiredTop,
        Math.max(SAFE_MARGIN, baseWorkspace.bottom - COLLAPSED_HEIGHT)
      );
    }
  } else {
    workspace.top = SAFE_MARGIN;
  }

  workspace.width = Math.max(1, workspace.right - workspace.left);
  workspace.height = Math.max(1, workspace.bottom - workspace.top);

  let left = workspace.left;
  let top = workspace.top;
  const placements = [];

  for (const entry of entries) {
    if (left > workspace.left && left + entry.width > workspace.right) {
      left = workspace.left;
      top += COLLAPSED_HEIGHT + gap;
    }
    const limits = getWorkspaceLimits(workspace, entry.width, COLLAPSED_HEIGHT);
    placements.push({
      left: clamp(left, workspace.left, limits.maxLeft),
      top: clamp(top, workspace.top, limits.maxTop)
    });
    left += entry.width + gap;
  }

  return placements;
}

function planCollapsedBottomLayout(entries) {
  const gap = 8;
  const workspace = getAutomaticLayoutWorkspace();
  let left = workspace.left;
  let top = workspace.bottom - COLLAPSED_HEIGHT;
  const placements = [];

  for (const entry of entries) {
    if (left > workspace.left && left + entry.width > workspace.right) {
      left = workspace.left;
      top -= COLLAPSED_HEIGHT + gap;
    }
    const limits = getWorkspaceLimits(workspace, entry.width, COLLAPSED_HEIGHT);
    placements.push({
      left: clamp(left, workspace.left, limits.maxLeft),
      top: clamp(top, workspace.top, limits.maxTop)
    });
    left += entry.width + gap;
  }

  return placements;
}

async function applyAutomaticLayout(mode = "grid") {
  const elements = getAutomaticLayoutTargets();
  if (!elements.length) {
    ui.notifications?.info?.(i18n("NOTIFICATIONS.NO_LAYOUT_TARGETS"));
    return 0;
  }

  const collapse = mode === "top" || mode === "bottom";
  const entries = getAutomaticLayoutEntries(elements, { collapse });
  let placements;
  if (mode === "cascade") placements = planCascadeLayout(entries);
  else if (mode === "left") placements = planColumnLayout(entries, "left");
  else if (mode === "right") placements = planColumnLayout(entries, "right");
  else if (mode === "top") placements = planCollapsedTopLayout(entries);
  else if (mode === "bottom") placements = planCollapsedBottomLayout(entries);
  else placements = planGridLayout(entries);

  const worldLayout = getWorldLayout();
  entries.forEach((entry, index) => {
    const placement = placements[index];
    const element = entry.element;
    if (collapse) {
      element.dataset.expandedHeight = String(Math.round(entry.expandedHeight));
      element.classList.add("is-collapsed");
    }
    element.style.left = `${Math.round(placement.left)}px`;
    element.style.top = `${Math.round(placement.top)}px`;
    element.style.width = `${Math.round(entry.width)}px`;
    element.style.height = `${Math.round(entry.expandedHeight)}px`;
    updateStickerControlStates(element);
    worldLayout[element.dataset.pageId] = {
      ...normalizeLayout(
        placement.left,
        placement.top,
        entry.width,
        entry.collapsed ? COLLAPSED_HEIGHT : entry.expandedHeight,
        entry.expandedHeight,
        entry.collapsed ? "collapsed" : "expanded"
      ),
      collapsed: entry.collapsed
    };
  });

  await writeWorldLayout(worldLayout);
  refreshStickerCatalog();
  scheduleTokenConnectorRefresh();
  ui.notifications?.info?.(i18n("NOTIFICATIONS.AUTO_LAYOUT_APPLIED", { count: entries.length }));
  return entries.length;
}



async function removePageLayout(pageId) {
  if (!pageId || !isGM()) return;
  const worldLayout = getWorldLayout();
  if (!Object.hasOwn(worldLayout, pageId)) return;
  delete worldLayout[pageId];
  await writeWorldLayout(worldLayout);
}

function fitVisibleStickersToViewport() {
  const layer = document.getElementById(LAYER_ID);
  if (!layer) return;

  const worldLayout = getWorldLayout();
  for (const element of layer.querySelectorAll(`.${STICKER_CLASS}`)) {
    const pageId = element.dataset.pageId;
    const layout = worldLayout[pageId];

    if (layout && typeof layout === "object") {
      applyLayoutToElement(element, layout);
      continue;
    }

    const rect = getElementRect(element);
    const limits = getViewportLimits(rect.width, rect.height);
    element.style.left = `${Math.round(clamp(rect.left, SAFE_MARGIN, limits.maxLeft))}px`;
    element.style.top = `${Math.round(clamp(rect.top, SAFE_MARGIN, limits.maxTop))}px`;
  }
}

function handleGlobalStickerSelectionPointer(event) {
  if (!moduleState.selection.ids.size || event.shiftKey) return;
  if (event.target.closest?.(`#${LAYER_ID} .${STICKER_CLASS}, #${CANVAS_LAYER_ID} .${STICKER_CLASS}, #${MENU_ID}`)) return;

  // Scene Control clicks are actions applied to the current sticker selection.
  // Do not clear it before Foundry invokes the selected tool.
  if (event.target.closest?.(
    "#controls, #scene-controls, .scene-controls, " +
    "[data-control='threeoStickers'], [data-control='ginzzzuStickers'], " +
    "[data-tool='autoLayout'], [data-tool='collect']"
  )) return;

  clearStickerSelection();
}

function handleGlobalStickerSelectionKeydown(event) {
  if (event.key !== "Escape" || !moduleState.selection.ids.size) return;
  if (event.target.closest?.("input, textarea, [contenteditable=\"true\"]")) return;
  clearStickerSelection();
}

function scheduleViewportRefresh() {
  window.cancelAnimationFrame(moduleState.ui.resizeFrame);
  moduleState.ui.resizeFrame = window.requestAnimationFrame(() => {
    moduleState.ui.resizeFrame = 0;
    fitVisibleStickersToViewport();
    refreshCanvasStickerTransforms();
    scheduleTokenConnectorRefresh();
  });
}

function shouldBootstrapJournal() {
  const activeGMs = game.users
    .filter(user => user.active && user.isGM)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));

  return activeGMs[0]?.id === game.user?.id;
}















const publicApi = {
  ensureJournal,
  getJournal: getJournalFromWorld,
  activateJournal: async (journalOrId, options = {}) => {
    const journal = typeof journalOrId === "string"
      ? game.journal?.get(journalOrId)
      : journalOrId;
    if (!journal) throw new Error(i18n("ERRORS.JOURNAL_NOT_FOUND"));
    await game.settings.set(NS, SETTINGS.journalId, journal.id);
    await activateStickerJournal(journal, options);
    await ensureStickerTemplates();
    await runMaintenance();
    await renderStickers();
    await refreshSceneControls();
    return journal;
  },
  createJournal: async () => {
    const journal = await createStickerJournal();
    await ensureStickerTemplates();
    await renderStickers();
    await refreshSceneControls();
    return journal;
  },
  transferJournalStickers: transferStickerPages,
  getPages: getStickerPages,
  getJournalOrganization,
  configureJournalOrganization,
  create: createSticker,
  createFromTemplate: createStickerFromTemplate,
  chooseTemplate: chooseStickerTemplate,
  getTemplates: getStickerTemplates,
  ensureTemplates: ensureStickerTemplates,
  saveAsTemplate: saveStickerAsTemplate,
  manageTemplates: openTemplateManager,
  addChecklist: addChecklistToSticker,
  update: updateSticker,
  delete: deleteSticker,
  duplicate: duplicateSticker,
  showAllHidden: showAllHiddenStickers,
  isStickerPage,
  render: renderStickers,
  refresh: renderStickers,
  show: () => setStickersVisible(true),
  hide: () => setStickersVisible(false),
  toggle: toggleStickers,
  refreshVisibility: refreshStickerVisibility,
  collectOnScreen,
  autoLayout: applyAutomaticLayout,
  chooseAutoLayout: openAutomaticLayoutDialog,
  openCatalog: openStickerCatalog,
  closeCatalog: closeStickerCatalog,
  assignScenes: openStickerSceneDialog,
  placeOnCanvas: placeStickerOnCanvas,
  returnToScreen: returnStickerToScreen,
  refreshCanvasPlacement: () => {
    if (isGM()) scheduleCanvasStickerTransformRefresh();
    else schedulePlayerCanvasStickerTransformRefresh();
  },
  assignTokens: openStickerTokenDialog,
  getTokenConnectorMode: pageOrId => {
    const page = resolveStickerPage(pageOrId);
    return page ? getStickerTokenConnectorMode(page.getFlag(NS, FLAGS.page) || {}) : "hover";
  },
  setTokenConnectorMode: (pageOrId, mode) => updateSticker(pageOrId, {
    tokenConnectorMode: sanitizeTokenConnectorMode(mode)
  }),
  showTokenConnectors: () => setTokenConnectorsVisible(true),
  hideTokenConnectors: () => setTokenConnectorsVisible(false),
  toggleTokenConnectors: () => setTokenConnectorsVisible(!areTokenConnectorsVisible()),
  refreshTokenConnectors,
  bindControlledTokens: bindControlledTokensToSticker,
  goToToken: goToLinkedToken,
  getTokenBinding: pageOrId => {
    const page = resolveStickerPage(pageOrId);
    return page ? getStickerTokenBinding(page.getFlag(NS, FLAGS.page) || {}) : sanitizeTokenBinding(null);
  },
  share: openStickerShareDialog,
  stopShare: stopStickerShare,
  reshowShare: reshowStickerShare,
  broadcastShares: broadcastAllSharedStickers,
  getPlayerClickedToken: getPlayerClickedTokenDocument,
  clearPlayerClickedToken: () => setPlayerClickedTokenDocument(null, { animate: false }),
  getSceneIds: pageOrId => {
    const page = resolveStickerPage(pageOrId);
    return page ? getStickerSceneIds(page.getFlag(NS, FLAGS.page) || {}) : [];
  },
  getSelected: () => [...moduleState.selection.ids]
    .map(pageId => resolveStickerPage(pageId))
    .filter(Boolean),
  clearSelection: clearStickerSelection,
  maintenance: runMaintenance,
  collapse: async (pageOrId, collapsed = true) => {
    const page = resolveStickerPage(pageOrId);
    const element = page ? getStickerElement(page.id) : null;
    if (!element) return false;
    return setStickerCollapsed(element, collapsed !== false);
  },
  lock: (pageOrId, locked = true) => updateSticker(pageOrId, { locked: locked !== false }),
  edit: pageOrId => {
    const page = resolveStickerPage(pageOrId);
    const element = page ? getStickerElement(page.id) : null;
    if (!element) return false;
    enterEditMode(element);
    return true;
  },
  addContentLink: async (pageOrId, eventData, { label = "" } = {}) => {
    const page = resolveStickerPage(pageOrId);
    const EditorClass = getTextEditorClass();
    if (!page || !EditorClass?.getContentLink) return null;
    const options = { relativeTo: page };
    if (String(label).trim()) options.label = String(label).trim();
    const link = await EditorClass.getContentLink(eventData, options);
    if (!link) return null;
    const current = String(page.text?.content ?? "").trim();
    const escapedLink = escapeHTML(link);
    const content = current
      ? `${current}<p>${escapedLink}</p>`
      : `<p>${escapedLink}</p>`;
    await updateSticker(page, { content });
    return link;
  },
  constants: Object.freeze({
    NS,
    JOURNAL_NAME: i18n("JOURNAL.NAME"),
    SETTINGS: Object.freeze({ ...SETTINGS }),
    FLAGS: Object.freeze({ ...FLAGS }),
    COLORS: Object.freeze([...ALLOWED_COLORS]),
    FONT_SIZES: Object.freeze([...ALLOWED_FONT_SIZES]),
    PLACEMENT_MODES: Object.freeze([...PLACEMENT_MODES]),
    CANVAS_STICKER_SIZES,
    LABELS: Object.freeze([...ALLOWED_LABELS]),
    LABEL_ICONS: STICKER_LABEL_ICONS,
    TEMPLATES: STICKER_TEMPLATE_KEYS,
    TOKEN_BINDING_MODES: Object.freeze([...TOKEN_BINDING_MODES]),
    TOKEN_CONNECTOR_MODES: Object.freeze([...TOKEN_CONNECTOR_MODES]),
    TOKEN_TARGET_KINDS: Object.freeze([...TOKEN_TARGET_KINDS]),
    UI_MODES: Object.freeze([...ALLOWED_UI_MODES]),
    EDGE_SNAP_DISTANCE,
    MIN_WIDTH,
    MIN_WIDTH_COMPACT,
    MIN_HEIGHT,
    MIN_HEIGHT_COMPACT
  })
};

globalThis.GinzzzuStickers = publicApi;
// Compatibility alias for macros written for the system-integrated build.
globalThis.ThreeOStickers = publicApi;

Hooks.on("getSceneControlButtons", registerStickerSceneControls);
Hooks.on("renderSceneControls", bindPlayerStickerPrimaryControl);

Hooks.once("ready", async () => {
  console.info("Ginzzzu's Stickers | build 1.7.0");
  registerShareSocket();

  if (!isGM()) {
    ensurePlayerShareLayers();
    applyPlayerStickerLayerVisibility();
    bindPlayerTokenClickTracking({ reset: true });
    requestSharedStickers();
    window.setTimeout(requestSharedStickers, 1500);
    window.setTimeout(requestSharedStickers, 5000);
    window.addEventListener("resize", () => {
      renderPlayerSharedStickers().catch(error => console.error(i18n("LOG.PLAYER_RENDER_FAILED"), error));
    }, { passive: true });
    return;
  }

  moduleState.canvas.lastSceneId = getCurrentSceneId();

  try {
    bindEditorOutsideSave();
    initializeTokenConnectors();
    if (shouldBootstrapJournal()) {
      await ensureJournal();
      await ensureStickerTemplates();
    } else {
      await ensureJournal({ create: false });
    }
    await runMaintenance();
    await renderStickers({ animate: consumeSceneEntranceAnimation() });
    scheduleTokenConnectorRefresh();
    window.addEventListener("resize", scheduleViewportRefresh, { passive: true });
    document.addEventListener("pointerdown", handleGlobalStickerSelectionPointer, true);
    document.addEventListener("keydown", handleGlobalStickerSelectionKeydown, true);
    scheduleShareBroadcast();
  } catch (error) {
    console.error(i18n("LOG.PREPARE_FAILED"), error);
    ui.notifications?.error?.(i18n("ERRORS.PREPARE_FAILED"));
  }
});

Hooks.on("canvasReady", () => {
  if (!isGM()) {
    bindPlayerTokenClickTracking({ reset: true });
    applyPlayerStickerLayerVisibility();
    refreshSceneControls();
    renderPlayerSharedStickers({ animate: true }).catch(error => {
      console.error(i18n("LOG.PLAYER_RENDER_FAILED"), error);
    });
    return;
  }
  refreshStickerCatalog();
  const sceneChanged = consumeSceneChange();
  const shouldAutoShow = sceneChanged
    && game.settings.get(NS, SETTINGS.autoShowOnSceneChange) === true
    && game.settings.get(NS, SETTINGS.visible) === false;

  const renderPromise = shouldAutoShow
    ? renderStickers({ animate: false }).then(() => setStickersVisible(true, { animate: true }))
    : renderStickers({ animate: consumeSceneEntranceAnimation() });

  renderPromise.then(() => {
    scheduleCanvasStickerTransformRefresh();
    scheduleTokenConnectorRefresh();
  }).catch(error => {
    console.error(i18n("LOG.SCENE_REFRESH_FAILED"), error);
  });
});

for (const hook of ["createLevel", "updateLevel", "deleteLevel"]) {
  Hooks.on(hook, level => {
    if (isGM()) refreshStickerCatalog();
    if (level.parent?.id !== globalThis.canvas?.scene?.id) return;
    const refresh = isGM() ? renderStickers() : renderPlayerSharedStickers();
    refresh.catch(error => console.error(i18n("LOG.SCENE_REFRESH_FAILED"), error));
  });
}

Hooks.on("canvasPan", () => {
  if (isGM()) {
    scheduleCanvasStickerTransformRefresh();
    scheduleTokenConnectorRefresh();
  }
  else schedulePlayerCanvasStickerTransformRefresh();
});

Hooks.on("canvasTearDown", () => {
  if (isGM()) {
    cancelCanvasStickerPlacement();
    clearTokenConnectors();
    document.getElementById(CANVAS_LAYER_ID)?.replaceChildren();
    return;
  }
  window.cancelAnimationFrame(moduleState.player.canvasTransformFrame);
  moduleState.player.canvasTransformFrame = 0;
  document.getElementById(PLAYER_CANVAS_LAYER_ID)?.replaceChildren();
});

Hooks.on("controlToken", () => {
  scheduleTokenDependentRefresh({ broadcast: isGM() });
  if (isGM()) scheduleTokenConnectorRefresh();
});

Hooks.on("createToken", () => {
  scheduleTokenDependentRefresh({ broadcast: isGM() });
  if (isGM()) scheduleTokenConnectorRefresh();
});

Hooks.on("updateToken", (_token, changes) => {
  if (Object.hasOwn(changes || {}, "actorId")) {
    if (isGM()) runMaintenance().catch(error => console.error(i18n("LOG.TOKEN_MAINTENANCE_FAILED"), error));
  }
  scheduleTokenDependentRefresh({ broadcast: isGM() });
  if (isGM()) scheduleTokenConnectorRefresh();
});

Hooks.on("deleteToken", () => {
  if (isGM()) scheduleTokenConnectorRefresh();
  if (isGM()) {
    runMaintenance()
      .then(() => scheduleTokenDependentRefresh({ broadcast: true }))
      .catch(error => console.error(i18n("LOG.TOKEN_MAINTENANCE_FAILED"), error));
  } else scheduleTokenDependentRefresh({ broadcast: false });
});

Hooks.on("deleteActor", () => {
  if (!isGM()) return;
  runMaintenance()
    .then(() => {
      scheduleTokenDependentRefresh({ broadcast: true });
      scheduleTokenConnectorRefresh();
    })
    .catch(error => console.error(i18n("LOG.TOKEN_MAINTENANCE_FAILED"), error));
});

Hooks.on("deleteScene", () => {
  if (!isGM()) return;
  runMaintenance()
    .then(() => renderStickers())
    .then(() => scheduleTokenConnectorRefresh())
    .catch(error => {
      console.error(i18n("LOG.SCENE_REPAIR_FAILED"), error);
    });
});

Hooks.on("createJournalEntryPage", page => {
  if (!isGM() || !isStickerPage(page)) return;
  refreshStickerElement(page, { animate: true }).then(() => {
    refreshStickerCatalog();
    scheduleTokenConnectorRefresh();
  }).catch(error => {
    console.error(i18n("LOG.SHOW_CREATED_FAILED"), error);
  });
});

Hooks.on("updateJournalEntryPage", page => {
  if (!isGM()) return;
  const existing = getStickerElement(page.id);
  if (!isStickerPage(page) && !existing) return;
  if (moduleState.editor.locallyUpdatingPageIds.has(page.id)) return;

  refreshStickerElement(page).then(() => {
    refreshStickerCatalog();
    scheduleTokenConnectorRefresh();
  }).catch(error => {
    console.error(i18n("LOG.REFRESH_STICKER_FAILED"), error);
  });
  scheduleShareBroadcast();
});

Hooks.on("deleteJournalEntryPage", page => {
  if (!isGM()) return;
  const existingElements = getStickerElements(page?.id);
  if (!isStickerPage(page) && !existingElements.length) return;
  invalidatePageRefresh(page.id);
  moduleState.selection.ids.delete(page.id);
  if (moduleState.menu.activePageId === page.id) closeStickerMenu();
  disposeEditorState(page.id);
  for (const element of existingElements) element.remove();
  refreshStickerCatalog();
  scheduleTokenConnectorRefresh();
  if (!moduleState.data.transferringPageIds.has(page.id)) {
    removePageLayout(page.id).catch(error => {
      console.error(i18n("LOG.REMOVE_LAYOUT_FAILED"), error);
    });
  }
  scheduleShareBroadcast();
});

Hooks.on("deleteJournalEntry", journal => {
  if (!isGM() || !isStickerJournal(journal)) return;
  const activeJournalId = String(game.settings.get(NS, SETTINGS.journalId) || "");
  const templateJournalId = String(game.settings.get(NS, SETTINGS.templateJournalId) || "");
  const deletedActiveJournal = activeJournalId === journal.id;
  const deletedTemplateJournal = templateJournalId === journal.id;

  if (deletedActiveJournal) {
    closeStickerMenu();
    clearStickerSelection();
    disposeAllEditorStates();
    document.getElementById(LAYER_ID)?.replaceChildren();
    document.getElementById(CANVAS_LAYER_ID)?.replaceChildren();
    clearTokenConnectors();
    game.settings.set(NS, SETTINGS.journalId, "").catch(error => {
      console.error(i18n("LOG.CLEAR_JOURNAL_ID_FAILED"), error);
    });
    scheduleShareBroadcast();
  }

  if (deletedTemplateJournal) {
    game.settings.set(NS, SETTINGS.templateJournalId, "").catch(error => {
      console.error(i18n("LOG.CLEAR_JOURNAL_ID_FAILED"), error);
    });
  }
});
