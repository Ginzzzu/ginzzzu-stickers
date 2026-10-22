import {
  CHECKLIST_CLASS,
  COLLAPSED_HEIGHT,
  FLAGS,
  NS,
  PLAYER_CANVAS_LAYER_ID,
  PLAYER_DISMISS_STORAGE_PREFIX,
  PLAYER_LAYER_ID,
  PLAYER_VISIBILITY_STORAGE_PREFIX,
  SAFE_MARGIN,
  SHARE_BROADCAST_DELAY,
  SHARE_SOCKET,
  STICKER_LABEL_ICONS
} from "../core/constants.js";
import { isStickerLevelVisible, sanitizeSceneLevels } from "../data/scene-levels.js";
import { moduleState } from "../core/state.js";
import {
  clamp,
  escapeHTML,
  getCanvasSizes,
  getCanvasPlacements,
  getStickerLabelName,
  getStickerSceneIds,
  getStickerTokenBinding,
  getTextEditorClass,
  getWorldKey,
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
  sanitizeShareDismissedUserIds,
  sanitizeShareMode,
  sanitizeShareRevision
} from "../core/utils.js";

export function createPlayerSharing({
  isStickerPage,
  resolveStickerPage,
  updateSticker,
  refreshStickerCatalog,
  getStickerPages,
  getCanvasStickerSize,
  getFirstVisibleInterfaceRect,
  canvasPointToClient,
  getCanvasStickerScale,
  prepareStickerEntrance,
  prepareChecklistInteractions,
  isTokenBindingVisibleForPlayerPayload,
  getTokenBindingModeLabel,
  tokenBindingMatchesDocuments,
  getControlledTokenDocuments,
  refreshSceneControls,
  getPublicSharedContent
}) {
  function getStickerShare(meta) {
    return sanitizeShareConfig(meta?.share);
  }
  
  function isStickerShared(pageOrMeta) {
    const meta = isStickerPage(pageOrMeta)
      ? (pageOrMeta.getFlag(NS, FLAGS.page) || {})
      : (pageOrMeta || {});
    return getStickerShare(meta).enabled;
  }
  
  function isShareVisibleToUser(share, userId) {
    const normalized = sanitizeShareConfig(share);
    if (!normalized.enabled) return false;
    return normalized.mode === "all" || normalized.userIds.includes(String(userId || ""));
  }
  
  function getShareRecipientUserIds(share) {
    const normalized = sanitizeShareConfig(share);
    if (!normalized.enabled) return [];
    return normalized.mode === "all"
      ? getPlayerUsers().map(user => String(user.id))
      : normalized.userIds.map(userId => String(userId));
  }
  
  function hasUndismissedShareRecipients(share) {
    const normalized = sanitizeShareConfig(share);
    if (!normalized.enabled) return false;
    const dismissed = new Set(normalized.dismissedUserIds.map(userId => String(userId)));
    return getShareRecipientUserIds(normalized).some(userId => !dismissed.has(userId));
  }
  
  function getShareDismissedCount(share) {
    const normalized = sanitizeShareConfig(share);
    if (!normalized.enabled) return 0;
    const recipients = normalized.mode === "all"
      ? new Set(getPlayerUsers().map(user => user.id))
      : new Set(normalized.userIds);
    return normalized.dismissedUserIds.filter(userId => recipients.has(userId)).length;
  }
  
  function getPlayerDismissStorageKey() {
    return `${PLAYER_DISMISS_STORAGE_PREFIX}.${getWorldKey()}.${game.user?.id || "user"}`;
  }
  
  function getPlayerDismissedShares() {
    if (isGM()) return {};
    try {
      const raw = localStorage.getItem(getPlayerDismissStorageKey());
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (_error) {
      return {};
    }
  }
  
  function setPlayerDismissedShares(value) {
    if (isGM()) return;
    try {
      localStorage.setItem(getPlayerDismissStorageKey(), JSON.stringify(value || {}));
    } catch (error) {
      console.warn(i18n("LOG.PLAYER_DISMISS_SAVE_FAILED"), error);
    }
  }
  
  function getPlayerVisibilityStorageKey() {
    return `${PLAYER_VISIBILITY_STORAGE_PREFIX}.${getWorldKey()}.${game.user?.id || "user"}`;
  }
  
  function getPlayerSceneVisibilityMap() {
    if (isGM()) return {};
    try {
      const raw = localStorage.getItem(getPlayerVisibilityStorageKey());
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (_error) {
      return {};
    }
  }
  
  function getPlayerSceneVisibilityKey(sceneId = canvas?.scene?.id) {
    return String(sceneId || "__no_scene__");
  }
  
  function arePlayerStickersVisible(sceneId = canvas?.scene?.id) {
    if (isGM()) return true;
    const visibility = getPlayerSceneVisibilityMap();
    const key = getPlayerSceneVisibilityKey(sceneId);
    return visibility[key] !== false;
  }
  
  function setPlayerStickersVisible(visible, sceneId = canvas?.scene?.id) {
    if (isGM()) return true;
    const visibility = getPlayerSceneVisibilityMap();
    visibility[getPlayerSceneVisibilityKey(sceneId)] = visible !== false;
    try {
      localStorage.setItem(getPlayerVisibilityStorageKey(), JSON.stringify(visibility));
    } catch (error) {
      console.warn(i18n("LOG.PLAYER_DISMISS_SAVE_FAILED"), error);
    }
    applyPlayerStickerLayerVisibility();
    refreshSceneControls();
    return visible !== false;
  }
  
  function applyPlayerStickerLayerVisibility() {
    if (isGM()) return;
    const visible = arePlayerStickersVisible();
    for (const layerId of [PLAYER_LAYER_ID, PLAYER_CANVAS_LAYER_ID]) {
      document.getElementById(layerId)?.classList.toggle("is-hidden", !visible);
    }
  }
  
  function isPlayerShareDismissed(payload) {
    if (isGM() || !payload?.id) return false;
    const shareId = String(payload.id);
    const dismissed = getPlayerDismissedShares();
    if (!Object.hasOwn(dismissed, shareId)) return false;
    return sanitizeShareRevision(dismissed[shareId]) === sanitizeShareRevision(payload.revision);
  }
  
  function reconcilePlayerDismissedShares(payloads) {
    if (isGM()) return;
    const incoming = new Map((payloads || []).filter(payload => payload?.id).map(payload => [String(payload.id), sanitizeShareRevision(payload.revision)]));
    const dismissed = getPlayerDismissedShares();
    let changed = false;
    for (const [shareId, revision] of Object.entries(dismissed)) {
      if (!incoming.has(shareId) || sanitizeShareRevision(revision) !== incoming.get(shareId)) {
        delete dismissed[shareId];
        changed = true;
      }
    }
    if (changed) setPlayerDismissedShares(dismissed);
  }
  
  function dismissPlayerShare(payload) {
    if (isGM() || !payload?.id) return false;
    const shareId = String(payload.id);
    const revision = sanitizeShareRevision(payload.revision);
    const dismissed = getPlayerDismissedShares();
    dismissed[shareId] = revision;
    setPlayerDismissedShares(dismissed);
    emitShareSocket({
      type: "dismissed",
      shareId,
      revision,
      userId: game.user?.id
    });
    for (const layerId of [PLAYER_LAYER_ID, PLAYER_CANVAS_LAYER_ID]) {
      document.querySelector(`#${layerId} [data-share-id="${CSS.escape(shareId)}"]`)?.remove();
    }
    ui.notifications?.info?.(i18n("PLAYER.DISMISSED"));
    return true;
  }
  
  function getPlayerUsers() {
    return [...(game.users || [])]
      .filter(user => !user.isGM)
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), game.i18n?.lang || undefined));
  }
  
  function getShareRecipientCount(share) {
    const normalized = sanitizeShareConfig(share);
    if (!normalized.enabled) return 0;
    return normalized.mode === "all" ? getPlayerUsers().length : normalized.userIds.length;
  }
  
  function buildStickerShareDialogContent(page) {
    const meta = page?.getFlag?.(NS, FLAGS.page) || {};
    const share = getStickerShare(meta);
    const selected = new Set(share.userIds);
    const users = getPlayerUsers();
    const mode = share.enabled ? share.mode : "all";
    const tokenBinding = getStickerTokenBinding(meta);
    const conditional = tokenBinding.enabled && tokenBinding.mode !== "manual";
    const shareHint = conditional
      ? i18n("DIALOG.SHARE_CONTENT_CONDITIONAL", { mode: getTokenBindingModeLabel(tokenBinding.mode) })
      : i18n("DIALOG.SHARE_CONTENT");
    const rows = users.map(user => `
      <label class="threeo-sticker-share__user">
        <input type="checkbox" name="userIds" value="${escapeHTML(user.id)}" ${selected.has(user.id) ? "checked" : ""}>
        <span>${escapeHTML(user.name || i18n("DIALOG.SHARE_UNNAMED_USER"))}</span>
        <span class="threeo-sticker-share__status ${user.active ? "is-online" : ""}">${escapeHTML(i18n(user.active ? "DIALOG.SHARE_ONLINE" : "DIALOG.SHARE_OFFLINE"))}</span>
      </label>
    `).join("");
  
    return `
      <div class="threeo-sticker-share">
        <section class="threeo-sticker-share__content-settings">
          <h3>${escapeHTML(i18n("DIALOG.SHARE_VISIBILITY_LABEL"))}</h3>
          <div class="threeo-sticker-share__content-modes">
            <label class="threeo-sticker-share__content-mode">
              <input type="radio" name="contentMode" value="full" ${share.contentMode !== "partial" ? "checked" : ""}>
              <span><i class="fa-solid fa-file-lines" aria-hidden="true"></i>${escapeHTML(i18n("CONTENT_VISIBILITY.MODE_FULL"))}</span>
            </label>
            <label class="threeo-sticker-share__content-mode">
              <input type="radio" name="contentMode" value="partial" ${share.contentMode === "partial" ? "checked" : ""}>
              <span><i class="fa-solid fa-eye-low-vision" aria-hidden="true"></i>${escapeHTML(i18n("CONTENT_VISIBILITY.MODE_PARTIAL"))}</span>
            </label>
          </div>
          <p class="threeo-sticker-share__content-hint">${escapeHTML(i18n("DIALOG.SHARE_VISIBILITY_HINT"))}</p>
        </section>
        <h3 class="threeo-sticker-share__section-title">${escapeHTML(i18n("DIALOG.SHARE_RECIPIENTS_LABEL"))}</h3>
        <p class="threeo-sticker-share__hint">${escapeHTML(shareHint)}</p>
        <label class="threeo-sticker-share__mode">
          <input type="radio" name="shareMode" value="all" ${mode === "all" ? "checked" : ""}>
          <span><i class="fa-solid fa-users" aria-hidden="true"></i>${escapeHTML(i18n("DIALOG.SHARE_ALL"))}</span>
        </label>
        <label class="threeo-sticker-share__mode">
          <input type="radio" name="shareMode" value="selected" ${mode === "selected" ? "checked" : ""}>
          <span><i class="fa-solid fa-user-check" aria-hidden="true"></i>${escapeHTML(i18n("DIALOG.SHARE_SELECTED"))}</span>
        </label>
        <div class="threeo-sticker-share__list">
          ${rows || `<div class="threeo-sticker-share__empty">${escapeHTML(i18n("DIALOG.SHARE_EMPTY"))}</div>`}
        </div>
        <p class="threeo-sticker-share__note"><i class="fa-solid fa-eye" aria-hidden="true"></i>${escapeHTML(i18n("DIALOG.SHARE_READ_ONLY"))}</p>
      </div>
    `;
  }
  
  function handleShareDialogAutoMode(event) {
    const root = event.target?.closest?.(".threeo-sticker-share");
    if (!root) return;
    const allRadio = root.querySelector('input[name="shareMode"][value="all"]');
    const selectedRadio = root.querySelector('input[name="shareMode"][value="selected"]');
    const userChecks = [...root.querySelectorAll('input[name="userIds"]')];
    const checked = userChecks.filter(input => input.checked);
  
    if (event.target.matches('input[name="userIds"]')) {
      if (checked.length) selectedRadio.checked = true;
      else allRadio.checked = true;
      return;
    }
  
    if (event.target === allRadio && allRadio.checked) {
      for (const input of userChecks) input.checked = false;
      return;
    }
  
    if (event.target === selectedRadio && selectedRadio.checked && !checked.length) {
      const preferred = userChecks.find(input => {
        const user = game.users?.get(input.value);
        return user?.active;
      }) || userChecks[0];
      if (preferred) preferred.checked = true;
    }
  }
  
  function readStickerShareForm(form) {
    if (!form) return null;
    const userIds = [...form.querySelectorAll('input[name="userIds"]:checked')]
      .map(input => input.value)
      .filter(Boolean);
    const checkedShareMode = form.querySelector('input[name="shareMode"]:checked');
    const mode = sanitizeShareMode(checkedShareMode?.value);
    const checkedContentMode = form.querySelector('input[name="contentMode"]:checked');
    const contentMode = checkedContentMode?.value === "partial" ? "partial" : "full";
    if (mode === "selected" && !userIds.length) return { invalid: true };
    return sanitizeShareConfig({
      enabled: true,
      mode,
      userIds: mode === "selected" ? userIds : [],
      contentMode
    });
  }
  
  async function openStickerShareDialog(pageOrId) {
    if (!isGM()) return null;
    const page = resolveStickerPage(pageOrId);
    if (!page) throw new Error(i18n("ERRORS.PAGE_NOT_FOUND"));
    if (!getPlayerUsers().length) {
      ui.notifications?.warn?.(i18n("ERRORS.NO_PLAYERS"));
      return null;
    }
  
    const content = buildStickerShareDialogContent(page);
    const binding = getStickerTokenBinding(page.getFlag(NS, FLAGS.page) || {});
    const shareActionLabel = binding.enabled && binding.mode !== "manual"
      ? i18n("DIALOG.SHARE_ASSIGN")
      : i18n("DIALOG.SHARE_SAVE");
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    let result = null;
    document.addEventListener("change", handleShareDialogAutoMode, true);
    try {
      if (DialogV2?.wait) {
        result = await DialogV2.wait({
          classes: ["threeo-sticker-share-dialog"],
          window: { title: i18n("DIALOG.SHARE_TITLE", { name: page.name || i18n("DEFAULTS.UNTITLED") }) },
          content,
          buttons: [{
            action: "save",
            label: shareActionLabel,
            icon: "fa-solid fa-eye",
            default: true,
            callback: (_event, button) => readStickerShareForm(button.form)
          }, {
            action: "cancel",
            label: i18n("DIALOG.SHARE_CANCEL"),
            icon: "fa-solid fa-xmark"
          }],
          rejectClose: false,
          modal: true
        });
      } else if (globalThis.Dialog) {
        result = await new Promise(resolve => {
          new Dialog({
            title: i18n("DIALOG.SHARE_TITLE", { name: page.name || i18n("DEFAULTS.UNTITLED") }),
            content,
            buttons: {
              save: {
                icon: '<i class="fa-solid fa-eye"></i>',
                label: shareActionLabel,
                callback: html => resolve(readStickerShareForm(html?.[0]?.querySelector("form") || html?.[0]))
              },
              cancel: {
                icon: '<i class="fa-solid fa-xmark"></i>',
                label: i18n("DIALOG.SHARE_CANCEL"),
                callback: () => resolve(null)
              }
            },
            default: "save",
            close: () => resolve(null)
          }).render(true);
        });
      }
    } finally {
      document.removeEventListener("change", handleShareDialogAutoMode, true);
    }
  
    if (!result || typeof result !== "object") return null;
    if (result.invalid) {
      ui.notifications?.warn?.(i18n("ERRORS.SELECT_PLAYERS"));
      return null;
    }
  
    const previousShare = getStickerShare(page.getFlag(NS, FLAGS.page) || {});
    const sameRecipients = previousShare.enabled
      && previousShare.mode === result.mode
      && JSON.stringify([...previousShare.userIds].sort()) === JSON.stringify([...result.userIds].sort());
    result = sanitizeShareConfig({
      ...previousShare,
      enabled: true,
      mode: result.mode,
      userIds: result.userIds,
      contentMode: result.contentMode,
      revision: sameRecipients ? previousShare.revision : previousShare.revision + 1,
      dismissedUserIds: sameRecipients ? previousShare.dismissedUserIds : []
    });
    await updateSticker(page, { share: result });
    const count = getShareRecipientCount(result);
    ui.notifications?.info?.(i18n(result.mode === "all" ? "NOTIFICATIONS.SHARED_ALL" : "NOTIFICATIONS.SHARED_SELECTED", { count }));
    refreshStickerCatalog();
    return result;
  }
  
  async function stopStickerShare(pageOrId) {
    if (!isGM()) return false;
    const page = resolveStickerPage(pageOrId);
    if (!page) return false;
    const current = getStickerShare(page.getFlag(NS, FLAGS.page) || {});
    await updateSticker(page, {
      share: {
        ...current,
        enabled: false,
        mode: "all",
        userIds: [],
        revision: current.revision,
        dismissedUserIds: []
      }
    });
    ui.notifications?.info?.(i18n("NOTIFICATIONS.SHARE_STOPPED"));
    refreshStickerCatalog();
    return true;
  }
  
  async function reshowStickerShare(pageOrId) {
    if (!isGM()) return false;
    const page = resolveStickerPage(pageOrId);
    if (!page) return false;
    const current = getStickerShare(page.getFlag(NS, FLAGS.page) || {});
    if (!current.enabled) return false;
    const next = sanitizeShareConfig({
      ...current,
      revision: current.revision + 1,
      dismissedUserIds: []
    });
    await updateSticker(page, { share: next });
    ui.notifications?.info?.(i18n("NOTIFICATIONS.SHARE_RESHOWN"));
    refreshStickerCatalog();
    return true;
  }
  
  function getPrimaryActiveGMId() {
    return game.users
      .filter(user => user.active && user.isGM)
      .sort((a, b) => String(a.id).localeCompare(String(b.id)))[0]?.id || null;
  }
  
  function shouldAnswerShareRequests() {
    return isGM() && getPrimaryActiveGMId() === game.user?.id;
  }
  
  function getSafeSharedContent(page) {
    if (typeof getPublicSharedContent === "function") return getPublicSharedContent(page);
    const container = document.createElement("div");
    const raw = globalThis.foundry?.utils?.cleanHTML
      ? foundry.utils.cleanHTML(String(page?.text?.content ?? ""))
      : String(page?.text?.content ?? "");
    container.innerHTML = normalizeStickerContentMarkup(raw);
    for (const secret of container.querySelectorAll("section.secret, .secret, [data-visibility=\"gm\"], script, style")) {
      secret.remove();
    }
    for (const editable of container.querySelectorAll("[contenteditable]")) editable.removeAttribute("contenteditable");
    return container.innerHTML;
  }
  
  function buildSharedStickerPayload(page) {
    const meta = page?.getFlag?.(NS, FLAGS.page) || {};
    const canvasSize = getCanvasStickerSize();
    const canvasSizes = getCanvasSizes(meta);
    const placementMode = sanitizePlacementMode(meta.placementMode);
    const canvasPlacements = getCanvasPlacements(meta);
    return {
      id: String(page.id),
      title: String(page.name || i18n("DEFAULTS.UNTITLED")),
      content: getSafeSharedContent(page),
      color: sanitizeColor(meta.color),
      fontSize: sanitizeFontSize(meta.fontSize),
      highlightColor: sanitizeHighlightColor(meta.highlightColor),
      labels: sanitizeLabels(meta.labels),
      placementMode,
      canvasAnchored: placementMode === "canvas",
      canvasPlacements,
      placement: {
        mode: placementMode,
        positions: canvasPlacements,
        sizes: canvasSizes
      },
      canvasSizes,
      canvasSize: { width: canvasSize.width, height: canvasSize.height },
      scope: sanitizeScope(meta.scope),
      sceneIds: getStickerSceneIds(meta),
      sceneLevels: sanitizeSceneLevels(meta.sceneLevels, getStickerSceneIds(meta)),
      tokenBinding: getStickerTokenBinding(meta),
      gmSelectedActive: tokenBindingMatchesDocuments(getStickerTokenBinding(meta), getControlledTokenDocuments()),
      revision: getStickerShare(meta).revision,
      updatedAt: Date.now()
    };
  }
  
  function getSharedPayloadPlacementMode(payload) {
    if (payload?.canvasAnchored === true) return "canvas";
    const nestedMode = payload?.placement?.mode;
    if (nestedMode === "canvas") return "canvas";
    return sanitizePlacementMode(payload?.placementMode);
  }
  
  function getSharedPayloadCanvasPlacements(payload) {
    const nested = sanitizeCanvasPlacements(payload?.placement?.positions);
    if (Object.keys(nested).length) return nested;
    return sanitizeCanvasPlacements(payload?.canvasPlacements);
  }

  function getSharedPayloadCanvasSizes(payload) {
    const nested = sanitizeCanvasSizes(payload?.placement?.sizes);
    if (Object.keys(nested).length) return nested;
    return sanitizeCanvasSizes(payload?.canvasSizes);
  }
  
  function normalizeSharedStickerPayload(payload) {
    if (!payload || typeof payload !== "object") return null;
    const placementMode = getSharedPayloadPlacementMode(payload);
    const canvasPlacements = getSharedPayloadCanvasPlacements(payload);
    const canvasSizes = getSharedPayloadCanvasSizes(payload);
    return {
      ...payload,
      sceneLevels: sanitizeSceneLevels(payload.sceneLevels, sanitizeSceneIds(payload.sceneIds)),
      placementMode,
      canvasAnchored: placementMode === "canvas",
      canvasPlacements,
      canvasSizes,
      placement: {
        mode: placementMode,
        positions: canvasPlacements,
        sizes: canvasSizes
      }
    };
  }
  
  function getSharedPayloadsForUser(userId) {
    return getStickerPages()
      .filter(page => isShareVisibleToUser(getStickerShare(page.getFlag(NS, FLAGS.page) || {}), userId))
      .map(buildSharedStickerPayload);
  }
  
  function emitShareSocket(message) {
    if (!game.socket) return;
    game.socket.emit(SHARE_SOCKET, { ...message, worldId: getWorldKey() });
  }
  
  function sendSharedStickersToUser(userId) {
    if (!isGM() || !userId) return;
    emitShareSocket({
      type: "sync",
      targetUserId: String(userId),
      shares: getSharedPayloadsForUser(userId)
    });
  }
  
  function broadcastAllSharedStickers() {
    if (!isGM()) return;
    for (const user of getPlayerUsers().filter(user => user.active)) sendSharedStickersToUser(user.id);
  }
  
  function scheduleShareBroadcast() {
    if (!isGM()) return;
    window.clearTimeout(moduleState.sharing.broadcastTimer);
    moduleState.sharing.broadcastTimer = window.setTimeout(() => {
      moduleState.sharing.broadcastTimer = 0;
      broadcastAllSharedStickers();
    }, SHARE_BROADCAST_DELAY);
  }
  
  function requestSharedStickers() {
    if (isGM() || !game.user?.id) return;
    emitShareSocket({ type: "request", requesterId: game.user.id });
  }
  
  function isSharedPayloadVisibleForCurrentScene(payload) {
    const sceneId = canvas?.scene?.id;
    if (sanitizeScope(payload?.scope) === "scene") {
      if (!sceneId || !sanitizeSceneIds(payload?.sceneIds).includes(sceneId)) return false;
    }
    if (getSharedPayloadPlacementMode(payload) === "canvas") {
      if (!sceneId || !getSharedPayloadCanvasPlacements(payload)[sceneId]) return false;
    }
    return isStickerLevelVisible(payload) && isTokenBindingVisibleForPlayerPayload(payload);
  }
  
  function ensurePlayerShareLayer() {
    if (isGM()) return null;
    let layer = document.getElementById(PLAYER_LAYER_ID);
    if (layer) return layer;
    layer = document.createElement("section");
    layer.id = PLAYER_LAYER_ID;
    layer.className = "threeo-shared-stickers-layer";
    layer.setAttribute("aria-label", i18n("ARIA.PLAYER_LAYER"));
    document.body.append(layer);
    return layer;
  }
  
  function ensurePlayerCanvasShareLayer() {
    if (isGM()) return null;
    let layer = document.getElementById(PLAYER_CANVAS_LAYER_ID);
    if (layer) return layer;
    layer = document.createElement("section");
    layer.id = PLAYER_CANVAS_LAYER_ID;
    layer.className = "threeo-shared-stickers-layer threeo-shared-stickers-layer--canvas";
    layer.setAttribute("aria-label", i18n("ARIA.PLAYER_LAYER"));
    document.body.append(layer);
    return layer;
  }
  
  function ensurePlayerShareLayers() {
    return {
      screen: ensurePlayerShareLayer(),
      canvas: ensurePlayerCanvasShareLayer()
    };
  }
  
  function getPlayerShareWorkspace() {
    const sidebar = getFirstVisibleInterfaceRect(["#sidebar", "#ui-right #sidebar"]);
    return {
      left: SAFE_MARGIN,
      top: 72,
      right: sidebar?.left && sidebar.left > window.innerWidth * 0.4
        ? sidebar.left - 12
        : window.innerWidth - SAFE_MARGIN,
      bottom: window.innerHeight - SAFE_MARGIN
    };
  }
  
  function getPlayerShareDefaultState(payload, index) {
    const workspace = getPlayerShareWorkspace();
    const availableWidth = Math.max(1, workspace.right - workspace.left);
    const width = clamp(320, Math.min(240, availableWidth), availableWidth);
    const left = Math.max(workspace.left, workspace.right - width);
    const top = clamp(workspace.top + index * 46, workspace.top, Math.max(workspace.top, workspace.bottom - 180));
    return { left, top, width, collapsed: false };
  }
  
  function clampPlayerShareState(state, height = 180) {
    const workspace = getPlayerShareWorkspace();
    const availableWidth = Math.max(1, workspace.right - workspace.left);
    const width = clamp(Number(state.width) || 320, Math.min(240, availableWidth), availableWidth);
    return {
      ...state,
      width,
      left: clamp(Number(state.left), workspace.left, Math.max(workspace.left, workspace.right - width)),
      top: clamp(Number(state.top), workspace.top, Math.max(workspace.top, workspace.bottom - height))
    };
  }
  
  function getPlayerSharedStickerRenderKey(payload) {
    return JSON.stringify({
      title: String(payload?.title || ""),
      content: String(payload?.content || ""),
      color: sanitizeColor(payload?.color),
      fontSize: sanitizeFontSize(payload?.fontSize),
      highlightColor: sanitizeHighlightColor(payload?.highlightColor),
      labels: sanitizeLabels(payload?.labels),
      placementMode: getSharedPayloadPlacementMode(payload)
    });
  }
  
  function getPlayerCanvasStickerSize(payload = null, sceneId = canvas?.scene?.id) {
    const custom = sceneId ? getSharedPayloadCanvasSizes(payload)[sceneId] : null;
    if (custom) return custom;

    const legacyWidth = Number(payload?.canvasSize?.width);
    const legacyHeight = Number(payload?.canvasSize?.height);
    if (Number.isFinite(legacyWidth) && Number.isFinite(legacyHeight)) {
      return { width: legacyWidth, height: legacyHeight };
    }

    const configured = getCanvasStickerSize();
    return {
      width: configured.width,
      height: configured.height
    };
  }
  
  function getPlayerCanvasPlacement(payload, sceneId = canvas?.scene?.id) {
    if (!sceneId) return null;
    return getSharedPayloadCanvasPlacements(payload)[sceneId] || null;
  }
  
  function updatePlayerCanvasStickerDataset(element, payload) {
    const placement = getPlayerCanvasPlacement(payload);
    element.dataset.placementMode = "canvas";
    element.classList.add("is-canvas-anchored");
    if (!placement) {
      delete element.dataset.canvasX;
      delete element.dataset.canvasY;
      element.hidden = true;
      return false;
    }
    element.dataset.canvasX = String(placement.x);
    element.dataset.canvasY = String(placement.y);
    const custom = getSharedPayloadCanvasSizes(payload)[canvas?.scene?.id] || null;
    const size = getPlayerCanvasStickerSize(payload);
    element.dataset.canvasWidth = String(size.width);
    element.dataset.canvasHeight = String(size.height);
    element.dataset.canvasSizeCustom = custom ? "true" : "false";
    return true;
  }
  
  function applyPlayerCanvasStickerTransform(element) {
    if (!element?.classList?.contains("is-canvas-anchored")) return;
    const x = Number(element.dataset.canvasX);
    const y = Number(element.dataset.canvasY);
    const client = canvasPointToClient({ x, y });
    if (!client) {
      element.hidden = true;
      return;
    }
    const configured = getCanvasStickerSize();
    const custom = element.dataset.canvasSizeCustom === "true";
    const width = custom ? Number(element.dataset.canvasWidth) : configured.width;
    const expandedHeight = custom ? Number(element.dataset.canvasHeight) : configured.height;
    const collapsed = element.classList.contains("is-collapsed");
    const displayHeight = collapsed ? COLLAPSED_HEIGHT : expandedHeight;
    element.dataset.canvasWidth = String(width);
    element.dataset.canvasHeight = String(expandedHeight);
    const scale = getCanvasStickerScale();
    element.hidden = false;
    element.style.width = `${width}px`;
    element.style.height = `${displayHeight}px`;
    element.style.left = `${Math.round(client.x - ((width * scale) / 2))}px`;
    element.style.top = `${Math.round(client.y - (16 * scale))}px`;
    element.style.transform = `scale(${scale})`;
  }
  
  function refreshPlayerCanvasStickerTransforms() {
    const layer = document.getElementById(PLAYER_CANVAS_LAYER_ID);
    if (!layer) return;
    for (const element of layer.querySelectorAll(".threeo-player-sticker.is-canvas-anchored")) {
      applyPlayerCanvasStickerTransform(element);
    }
  }
  
  function schedulePlayerCanvasStickerTransformRefresh() {
    window.cancelAnimationFrame(moduleState.player.canvasTransformFrame);
    moduleState.player.canvasTransformFrame = window.requestAnimationFrame(() => {
      moduleState.player.canvasTransformFrame = 0;
      refreshPlayerCanvasStickerTransforms();
    });
  }
  
  async function enrichPlayerSharedContent(payload) {
    const content = normalizeStickerContentMarkup(String(payload?.content || ""));
    if (!content.trim()) return `<p class="threeo-sticker__empty">${escapeHTML(i18n("DEFAULTS.EMPTY"))}</p>`;
    const EditorClass = getTextEditorClass();
    if (!EditorClass?.enrichHTML) return content;
    try {
      return await EditorClass.enrichHTML(content, {
        documents: true,
        embeds: true,
        links: true,
        rolls: true,
        secrets: false
      });
    } catch (error) {
      console.error(i18n("LOG.PLAYER_ENRICH_FAILED"), error);
      return content;
    }
  }
  
  function bindPlayerShareMove(element, header) {
    header.addEventListener("pointerdown", event => {
      if (event.button !== 0 || event.target.closest("button, a")) return;
      event.preventDefault();
      header.setPointerCapture?.(event.pointerId);
      const rect = element.getBoundingClientRect();
      const startX = event.clientX;
      const startY = event.clientY;
      element.classList.add("is-moving");
  
      const onMove = moveEvent => {
        const state = clampPlayerShareState({
          left: rect.left + moveEvent.clientX - startX,
          top: rect.top + moveEvent.clientY - startY,
          width: rect.width,
          collapsed: element.classList.contains("is-collapsed")
        }, element.offsetHeight);
        element.style.left = `${Math.round(state.left)}px`;
        element.style.top = `${Math.round(state.top)}px`;
      };
      const onEnd = endEvent => {
        header.releasePointerCapture?.(endEvent.pointerId);
        header.removeEventListener("pointermove", onMove);
        header.removeEventListener("pointerup", onEnd);
        header.removeEventListener("pointercancel", onEnd);
        element.classList.remove("is-moving");
        const current = element.getBoundingClientRect();
        moduleState.sharing.uiState.set(element.dataset.shareId, {
          left: current.left,
          top: current.top,
          width: current.width,
          collapsed: element.classList.contains("is-collapsed")
        });
      };
      header.addEventListener("pointermove", onMove);
      header.addEventListener("pointerup", onEnd);
      header.addEventListener("pointercancel", onEnd);
    });
  }
  
  function togglePlayerShareCollapsed(element) {
    const collapsed = !element.classList.contains("is-collapsed");
    element.classList.toggle("is-collapsed", collapsed);
    const state = moduleState.sharing.uiState.get(element.dataset.shareId) || {};
    moduleState.sharing.uiState.set(element.dataset.shareId, { ...state, collapsed });
    const button = element.querySelector('[data-action="collapse"] i');
    if (button) button.className = collapsed ? "fa-solid fa-chevron-down" : "fa-solid fa-chevron-up";
    if (element.classList.contains("is-canvas-anchored")) applyPlayerCanvasStickerTransform(element);
  }
  
  async function createPlayerSharedStickerElement(payload, index) {
    const placementMode = getSharedPayloadPlacementMode(payload);
    const canvasAnchored = placementMode === "canvas";
    const element = document.createElement("article");
    element.className = "threeo-player-sticker";
    element.dataset.shareId = payload.id;
    element.dataset.color = sanitizeColor(payload.color);
    element.dataset.fontSize = sanitizeFontSize(payload.fontSize);
    element.dataset.highlightColor = sanitizeHighlightColor(payload.highlightColor);
    element.dataset.placementMode = placementMode;
    element.dataset.renderKey = getPlayerSharedStickerRenderKey(payload);
    element.classList.toggle("is-canvas-anchored", canvasAnchored);
  
    const header = document.createElement("header");
    header.className = "threeo-player-sticker__header";
    const icon = document.createElement("i");
    icon.className = `fa-solid ${canvasAnchored ? "fa-thumbtack" : "fa-note-sticky"}`;
    icon.setAttribute("aria-hidden", "true");
    const labels = document.createElement("span");
    labels.className = "threeo-player-sticker__labels";
    for (const label of sanitizeLabels(payload.labels)) {
      const marker = document.createElement("i");
      marker.className = STICKER_LABEL_ICONS[label];
      marker.title = getStickerLabelName(label);
      labels.append(marker);
    }
    const title = document.createElement("strong");
    title.textContent = payload.title || i18n("DEFAULTS.UNTITLED");
    const readonly = document.createElement("span");
    readonly.className = "threeo-player-sticker__readonly";
    readonly.textContent = i18n("PLAYER.READ_ONLY");
    const collapse = document.createElement("button");
    collapse.type = "button";
    collapse.dataset.action = "collapse";
    collapse.title = i18n("PLAYER.COLLAPSE");
    collapse.setAttribute("aria-label", collapse.title);
    collapse.innerHTML = '<i class="fa-solid fa-chevron-up" aria-hidden="true"></i>';
    const dismiss = document.createElement("button");
    dismiss.type = "button";
    dismiss.dataset.action = "dismiss";
    dismiss.className = "threeo-player-sticker__dismiss";
    dismiss.title = i18n("PLAYER.DISMISS");
    dismiss.setAttribute("aria-label", dismiss.title);
    dismiss.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
    header.append(icon, labels, title, readonly, collapse, dismiss);
  
    const content = document.createElement("div");
    content.className = "threeo-player-sticker__content";
    content.innerHTML = await enrichPlayerSharedContent(payload);
    prepareChecklistInteractions(content);
    for (const item of content.querySelectorAll(`.${CHECKLIST_CLASS} > li`)) {
      item.removeAttribute("tabindex");
      item.setAttribute("aria-disabled", "true");
      item.title = i18n("PLAYER.READ_ONLY");
    }
  
    element.append(header, content);
    const saved = moduleState.sharing.uiState.get(payload.id) || {};
    const collapsed = saved.collapsed === true;
    element.classList.toggle("is-collapsed", collapsed);
    if (collapsed) collapse.querySelector("i").className = "fa-solid fa-chevron-down";
  
    if (canvasAnchored) {
      updatePlayerCanvasStickerDataset(element, payload);
      applyPlayerCanvasStickerTransform(element);
    } else {
      const initial = Object.keys(saved).length ? saved : getPlayerShareDefaultState(payload, index);
      const state = clampPlayerShareState(initial, collapsed ? COLLAPSED_HEIGHT : 220);
      element.style.left = `${Math.round(state.left)}px`;
      element.style.top = `${Math.round(state.top)}px`;
      element.style.width = `${Math.round(state.width)}px`;
      bindPlayerShareMove(element, header);
    }
  
    collapse.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      togglePlayerShareCollapsed(element);
    });
    dismiss.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      dismissPlayerShare(payload);
    });
    header.addEventListener("dblclick", event => {
      if (event.target.closest("button, a")) return;
      event.preventDefault();
      togglePlayerShareCollapsed(element);
    });
    return element;
  }
  
  async function renderPlayerSharedStickers({ animate = false } = {}) {
    if (isGM()) return;
    const layers = ensurePlayerShareLayers();
    if (!layers.screen || !layers.canvas) return;
  
    const shares = [...moduleState.sharing.receivedShares.values()]
      .filter(isSharedPayloadVisibleForCurrentScene)
      .filter(payload => !isPlayerShareDismissed(payload));
    const existing = new Map();
    for (const layer of [layers.screen, layers.canvas]) {
      for (const element of layer.querySelectorAll(".threeo-player-sticker[data-share-id]")) {
        existing.set(String(element.dataset.shareId), element);
      }
    }
  
    const screenFragment = document.createDocumentFragment();
    const canvasFragment = document.createDocumentFragment();
    const desiredIds = new Set();
    let screenIndex = 0;
  
    for (const payload of shares) {
      const shareId = String(payload.id);
      desiredIds.add(shareId);
      const placementMode = getSharedPayloadPlacementMode(payload);
      const canvasAnchored = placementMode === "canvas";
      const targetFragment = canvasAnchored ? canvasFragment : screenFragment;
      const previous = existing.get(shareId) || null;
      const renderKey = getPlayerSharedStickerRenderKey(payload);
      let element = previous;
  
      if (!element || element.dataset.renderKey !== renderKey) {
        if (previous && !previous.classList.contains("is-canvas-anchored")) {
          const rect = previous.getBoundingClientRect();
          moduleState.sharing.uiState.set(shareId, {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            collapsed: previous.classList.contains("is-collapsed")
          });
        }
        element = await createPlayerSharedStickerElement(payload, screenIndex);
        if (previous) previous.remove();
        if (animate && !previous && !canvasAnchored) prepareStickerEntrance(element, Math.min(screenIndex, 6) * 35);
      } else if (canvasAnchored) {
        updatePlayerCanvasStickerDataset(element, payload);
        applyPlayerCanvasStickerTransform(element);
      } else {
        const rect = element.getBoundingClientRect();
        const saved = moduleState.sharing.uiState.get(shareId) || {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          collapsed: element.classList.contains("is-collapsed")
        };
        const state = clampPlayerShareState(saved, element.offsetHeight || 220);
        element.style.left = `${Math.round(state.left)}px`;
        element.style.top = `${Math.round(state.top)}px`;
        element.style.width = `${Math.round(state.width)}px`;
        moduleState.sharing.uiState.set(shareId, state);
      }
  
      if (!canvasAnchored) screenIndex += 1;
      targetFragment.append(element);
    }
  
    for (const [shareId, element] of existing) {
      if (!desiredIds.has(shareId)) element.remove();
    }
    layers.screen.replaceChildren(screenFragment);
    layers.canvas.replaceChildren(canvasFragment);
    applyPlayerStickerLayerVisibility();
    schedulePlayerCanvasStickerTransformRefresh();
  }
  
  async function processPlayerShareDismissal(message) {
    if (!shouldAnswerShareRequests()) return;
    const userId = String(message.userId || "");
    const page = resolveStickerPage(message.shareId);
    if (!userId || !page) return;
  
    const share = getStickerShare(page.getFlag(NS, FLAGS.page) || {});
    if (!share.enabled || share.revision !== sanitizeShareRevision(message.revision)) return;
    if (!isShareVisibleToUser(share, userId)) return;
  
    const dismissedUserIds = sanitizeShareDismissedUserIds([...share.dismissedUserIds, userId]);
    if (dismissedUserIds.length === share.dismissedUserIds.length) return;
  
    const updatedShare = sanitizeShareConfig({ ...share, dismissedUserIds });
    const hasRecipients = hasUndismissedShareRecipients(updatedShare);
    const nextShare = hasRecipients
      ? updatedShare
      : sanitizeShareConfig({
          enabled: false,
          mode: share.mode,
          userIds: share.userIds,
          revision: share.revision,
          dismissedUserIds: []
        });
  
    await updateSticker(page, { share: nextShare });
    refreshStickerCatalog();
    scheduleShareBroadcast();
    if (!hasRecipients) {
      ui.notifications?.info?.(i18n("NOTIFICATIONS.SHARE_AUTO_STOPPED"));
    }
  }
  
  function queuePlayerShareDismissal(message) {
    const shareId = String(message?.shareId || "");
    if (!shareId) return;
    const previous = moduleState.sharing.dismissQueues.get(shareId) || Promise.resolve();
    const queued = previous
      .catch(() => undefined)
      .then(() => processPlayerShareDismissal(message))
      .catch(error => console.error(i18n("LOG.PLAYER_DISMISS_ACK_FAILED"), error))
      .finally(() => {
        if (moduleState.sharing.dismissQueues.get(shareId) === queued) moduleState.sharing.dismissQueues.delete(shareId);
      });
    moduleState.sharing.dismissQueues.set(shareId, queued);
  }
  
  function handleShareSocket(message) {
    if (!message || message.worldId !== getWorldKey()) return;
    if (message.type === "request") {
      if (!shouldAnswerShareRequests()) return;
      const requester = game.users?.get(message.requesterId);
      if (!requester || requester.isGM) return;
      sendSharedStickersToUser(requester.id);
      return;
    }
    if (message.type === "sync") {
      if (isGM() || message.targetUserId !== game.user?.id) return;
      const shares = Array.isArray(message.shares) ? message.shares : [];
      reconcilePlayerDismissedShares(shares);
      moduleState.sharing.receivedShares.clear();
      for (const rawPayload of shares) {
        const payload = normalizeSharedStickerPayload(rawPayload);
        if (payload?.id) moduleState.sharing.receivedShares.set(String(payload.id), payload);
      }
      renderPlayerSharedStickers({ animate: true }).catch(error => {
        console.error(i18n("LOG.PLAYER_RENDER_FAILED"), error);
      });
      return;
    }
    if (message.type === "dismissed") {
      queuePlayerShareDismissal(message);
    }
  }
  
  function registerShareSocket() {
    if (moduleState.sharing.socketRegistered || !game.socket) return;
    moduleState.sharing.socketRegistered = true;
    game.socket.on(SHARE_SOCKET, handleShareSocket);
  }

  return {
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
    getSharedPayloadCanvasSizes,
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
  };
}
