import {
  ALLOWED_LABELS,
  CANVAS_LAYER_ID,
  FLAGS,
  LAYER_ID,
  NS,
  MAX_STICKER_LABELS,
  SETTINGS,
  STICKER_LABEL_ICONS,
  STICKER_CLASS,
  TOKEN_BIND_DRAG_MIME
} from "../core/constants.js";
import { moduleState as stickerModuleState } from "../core/state.js";
import {
  getCanvasPlacement,
  getStickerLabelName,
  getStickerSceneIds,
  getStickerTokenBinding,
  i18n,
  isGM,
  sanitizeColor,
  sanitizeFontSize,
  sanitizeHighlightColor,
  sanitizeLabels,
  sanitizePlacementMode,
  sanitizeScope,
  sanitizeUiMode
} from "../core/utils.js";
import { getWorldLayout, writeWorldLayout } from "../data/layout-store.js";

export function createStickerRenderer({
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
  refreshStickerCatalog,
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
}) {
  const LABEL_POPOVER_ID = "threeo-sticker-label-popover";
  let labelPopoverTrigger = null;

  function closeStickerLabelPopover() {
    document.getElementById(LABEL_POPOVER_ID)?.remove();
    document.removeEventListener("pointerdown", handleStickerLabelPopoverOutsidePointer, true);
    document.removeEventListener("keydown", handleStickerLabelPopoverKeydown, true);
    labelPopoverTrigger = null;
  }

  function handleStickerLabelPopoverOutsidePointer(event) {
    const popover = document.getElementById(LABEL_POPOVER_ID);
    if (!popover) return;
    if (popover.contains(event.target)) return;
    if (labelPopoverTrigger?.contains?.(event.target)) return;
    closeStickerLabelPopover();
  }

  function handleStickerLabelPopoverKeydown(event) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    closeStickerLabelPopover();
  }

  function positionStickerLabelPopover(popover, trigger) {
    if (!popover || !trigger) return;
    const margin = 8;
    const gap = 5;
    const triggerRect = trigger.getBoundingClientRect();
    const popoverRect = popover.getBoundingClientRect();
    let left = triggerRect.right - popoverRect.width;
    let top = triggerRect.bottom + gap;

    if (top + popoverRect.height > window.innerHeight - margin) {
      top = triggerRect.top - popoverRect.height - gap;
    }

    left = Math.max(margin, Math.min(left, window.innerWidth - popoverRect.width - margin));
    top = Math.max(margin, Math.min(top, window.innerHeight - popoverRect.height - margin));
    popover.style.left = `${Math.round(left)}px`;
    popover.style.top = `${Math.round(top)}px`;
  }

  function refreshLabelPopoverControls(popover, currentLabels) {
    for (const button of popover.querySelectorAll("[data-sticker-label]")) {
      const selected = currentLabels.includes(button.dataset.stickerLabel);
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", selected ? "true" : "false");
    }
    const clearButton = popover.querySelector('[data-action="clear-labels"]');
    if (clearButton) clearButton.disabled = currentLabels.length === 0;
  }

  async function openStickerLabelPopover(page, element, trigger) {
    const existing = document.getElementById(LABEL_POPOVER_ID);
    if (existing?.dataset.pageId === page.id) {
      closeStickerLabelPopover();
      return;
    }

    closeStickerMenu();
    closeStickerLabelPopover();
    let currentLabels = sanitizeLabels(page.getFlag(NS, FLAGS.page)?.labels);

    const popover = document.createElement("section");
    popover.id = LABEL_POPOVER_ID;
    popover.className = "threeo-sticker-label-popover";
    popover.dataset.pageId = page.id;
    popover.setAttribute("role", "dialog");
    popover.setAttribute("aria-label", i18n("MENU.LABELS_LABEL"));

    const heading = document.createElement("div");
    heading.className = "threeo-sticker-label-popover__heading";
    heading.textContent = i18n("MENU.LABELS_LABEL");

    const grid = document.createElement("div");
    grid.className = "threeo-sticker-label-popover__grid";
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", i18n("MENU.LABELS_LABEL"));

    for (const [label, iconClass] of Object.entries(STICKER_LABEL_ICONS)) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "threeo-sticker-label-popover__chip";
      button.dataset.stickerLabel = label;
      const labelName = getStickerLabelName(label);
      button.title = labelName;
      button.setAttribute("aria-label", labelName);
      button.innerHTML = `<i class="${iconClass}" aria-hidden="true"></i><span>${labelName}</span>`;
      grid.append(button);
    }

    const clearButton = document.createElement("button");
    clearButton.type = "button";
    clearButton.className = "threeo-sticker-label-popover__clear";
    clearButton.dataset.action = "clear-labels";
    clearButton.innerHTML = `<i class="fa-solid fa-eraser" aria-hidden="true"></i><span>${i18n("MENU.LABELS_CLEAR")}</span>`;

    popover.append(heading, grid, clearButton);
    document.body.append(popover);
    labelPopoverTrigger = trigger;
    refreshLabelPopoverControls(popover, currentLabels);
    positionStickerLabelPopover(popover, trigger);

    document.addEventListener("pointerdown", handleStickerLabelPopoverOutsidePointer, true);
    document.addEventListener("keydown", handleStickerLabelPopoverKeydown, true);
    popover.addEventListener("pointerdown", event => event.stopPropagation());
    popover.addEventListener("click", async event => {
      const labelButton = event.target.closest("[data-sticker-label]");
      const clear = event.target.closest('[data-action="clear-labels"]');
      if (!labelButton && !clear) return;
      event.preventDefault();
      event.stopPropagation();
      if (popover.classList.contains("is-busy")) return;

      let nextLabels;
      if (clear) nextLabels = [];
      else {
        const label = String(labelButton.dataset.stickerLabel || "");
        if (!ALLOWED_LABELS.has(label)) return;
        const removing = currentLabels.includes(label);
        if (!removing && currentLabels.length >= MAX_STICKER_LABELS) {
          ui.notifications?.warn?.(i18n("ERRORS.LABEL_LIMIT", { count: MAX_STICKER_LABELS }));
          return;
        }
        nextLabels = removing
          ? currentLabels.filter(item => item !== label)
          : sanitizeLabels([...currentLabels, label]);
      }

      popover.classList.add("is-busy");
      stickerModuleState.editor.locallyUpdatingPageIds.add(page.id);
      try {
        await updateSticker(page, { labels: nextLabels });
        currentLabels = sanitizeLabels(nextLabels);
        element.dataset.labels = currentLabels.join(" ");
        renderStickerLabelMarkers(trigger, currentLabels);
        refreshLabelPopoverControls(popover, currentLabels);
        refreshStickerCatalog?.();
        positionStickerLabelPopover(popover, trigger);
      } catch (error) {
        console.error(i18n("LOG.ACTION_FAILED"), error);
        ui.notifications?.error?.(i18n("ERRORS.ACTION_FAILED"));
      } finally {
        stickerModuleState.editor.locallyUpdatingPageIds.delete(page.id);
        popover.classList.remove("is-busy");
      }
    });
  }

  async function refreshStickerElement(page, { animate = false } = {}) {
    if (!isGM() || !page?.id) return;
    const refresh = beginPageRefresh(page.id);
    if (stickerModuleState.menu.activePageId === page.id) closeStickerMenu();
    if (document.getElementById(LABEL_POPOVER_ID)?.dataset.pageId === page.id) closeStickerLabelPopover();
    const screenLayer = ensureLayer();
    const canvasLayer = ensureCanvasLayer();
    if (!screenLayer || !canvasLayer) return;

    const existing = getStickerElement(page.id);
    if (!isStickerPage(page)) {
      stickerModuleState.selection.ids.delete(page.id);
      disposeEditorState(page.id);
      removeStickerElements(page.id);
      await removePageLayout(page.id);
      return;
    }

    if (!isPageVisibleForCurrentScene(page)) {
      stickerModuleState.selection.ids.delete(page.id);
      disposeEditorState(page.id);
      removeStickerElements(page.id);
      return;
    }

    if (existing?.classList.contains("is-editing")) {
      const state = stickerModuleState.editor.states.get(page.id);
      if (state?.dirty || state?.saving) {
        setEditorStatus(existing, "warning", i18n("EDITOR.EXTERNAL_CHANGE"));
        return;
      }
    }

    disposeEditorState(page.id);
    const meta = page.getFlag(NS, FLAGS.page) || {};
    const placementMode = sanitizePlacementMode(meta.placementMode);
    const targetLayer = placementMode === "canvas" ? canvasLayer : screenLayer;
    const worldLayout = getWorldLayout();
    let layout = worldLayout[page.id];
    let layoutChanged = false;

    if (placementMode === "screen" && (!layout || typeof layout !== "object")) {
      const visibleCount = screenLayer.querySelectorAll(`.${STICKER_CLASS}`).length;
      layout = createDefaultLayout(visibleCount);
      worldLayout[page.id] = layout;
      layoutChanged = true;
    }

    const replacement = await createStickerElement(page, layout);
    if (!isCurrentPageRefresh(page.id, refresh)) return;

    const currentElements = getStickerElements(page.id);
    const current = currentElements[0] ?? null;
    const previousZ = Number(current?.style?.zIndex ?? existing?.style?.zIndex);
    replacement.style.zIndex = String(Number.isFinite(previousZ) ? previousZ : ++stickerModuleState.ui.topZIndex);
    if (animate && !current) prepareStickerEntrance(replacement);

    if (current && current.parentElement === targetLayer) current.replaceWith(replacement);
    else {
      for (const item of currentElements) item.remove();
      targetLayer.append(replacement);
    }

    for (const duplicate of getStickerElements(page.id).filter(item => item !== replacement)) duplicate.remove();
    if (layoutChanged) await writeWorldLayout(worldLayout);
    if (placementMode === "canvas") applyCanvasStickerTransform(replacement);
  }

  async function createStickerElement(page, layout) {
    const meta = page.getFlag(NS, FLAGS.page) || {};
    const element = document.createElement("article");
    element.className = STICKER_CLASS;
    element.dataset.pageId = page.id;
    element.dataset.color = sanitizeColor(meta.color);
    element.dataset.fontSize = sanitizeFontSize(meta.fontSize);
    element.dataset.highlightColor = sanitizeHighlightColor(meta.highlightColor);
    element.dataset.labels = sanitizeLabels(meta.labels).join(" ");
    const uiMode = sanitizeUiMode(meta.uiMode);
    element.dataset.uiMode = uiMode;
    element.classList.toggle("is-compact", uiMode === "compact");
    const placementMode = sanitizePlacementMode(meta.placementMode);
    const canvasPlacement = placementMode === "canvas" ? getCanvasPlacement(meta) : null;
    element.dataset.placementMode = placementMode;
    element.classList.toggle("is-canvas-anchored", placementMode === "canvas");
    if (canvasPlacement) {
      element.dataset.canvasX = String(canvasPlacement.x);
      element.dataset.canvasY = String(canvasPlacement.y);
    }
    if (placementMode === "canvas") setCanvasStickerSizeDataset(element, meta);
    element.classList.toggle("is-locked", meta.locked === true);
    element.classList.toggle("is-selected", stickerModuleState.selection.ids.has(page.id));
    element.setAttribute("aria-selected", stickerModuleState.selection.ids.has(page.id) ? "true" : "false");
    element.tabIndex = -1;

    const header = document.createElement("header");
    header.className = "threeo-sticker__header";
    header.title = i18n(
      placementMode === "canvas" ? "TOOLTIPS.HEADER_MOVE_CANVAS" : "TOOLTIPS.HEADER_MOVE",
      { action: i18n("TOOLTIPS.DOUBLE_COLLAPSE") }
    );

    const headerMain = document.createElement("div");
    headerMain.className = "threeo-sticker__header-main";

    const icon = document.createElement("button");
    icon.type = "button";
    icon.className = "threeo-sticker__icon threeo-sticker__placement-toggle";
    icon.dataset.action = "placement";
    const currentPlacementLabel = i18n(`PLACEMENT_MODES.${placementMode.toUpperCase()}`);
    const targetPlacementMode = placementMode === "canvas" ? "screen" : "canvas";
    const targetPlacementLabel = i18n(`PLACEMENT_MODES.${targetPlacementMode.toUpperCase()}`);
    icon.title = `${i18n("MENU.PLACEMENT_LABEL")}: ${currentPlacementLabel} → ${targetPlacementLabel}`;
    icon.setAttribute("aria-label", icon.title);
    icon.innerHTML = `<i class="fa-solid ${placementMode === "canvas" ? "fa-note-sticky" : "fa-thumbtack"}" aria-hidden="true"></i>`;

    const title = document.createElement("div");
    title.className = "threeo-sticker__title";
    title.textContent = page.name || i18n("DEFAULTS.NEW_TITLE");
    title.title = `${title.textContent} — ${i18n("TOOLTIPS.DOUBLE_COLLAPSE")}`;

    const titleInput = document.createElement("input");
    titleInput.type = "text";
    titleInput.className = "threeo-sticker__title-input";
    titleInput.value = page.name || i18n("DEFAULTS.NEW_TITLE");
    titleInput.autocomplete = "off";
    titleInput.setAttribute("aria-label", i18n("ARIA.TITLE"));
    titleInput.setAttribute("hidden", "");

    const status = document.createElement("span");
    status.className = "threeo-sticker__status";
    status.setAttribute("aria-live", "polite");

    const actions = document.createElement("div");
    actions.className = "threeo-sticker__actions";

    const saveButton = createHeaderButton({
      action: "save",
      title: i18n("TOOLTIPS.SAVE_EXIT"),
      icon: "fa-solid fa-check"
    });
    const cancelButton = createHeaderButton({
      action: "cancel",
      title: i18n("TOOLTIPS.CANCEL"),
      icon: "fa-solid fa-xmark"
    });
    const lockButton = createHeaderButton({
      action: "lock",
      title: meta.locked === true ? i18n("TOOLTIPS.UNLOCK") : i18n("TOOLTIPS.LOCK"),
      icon: meta.locked === true ? "fa-solid fa-lock" : "fa-solid fa-lock-open"
    });
    const menuButton = createHeaderButton({
      action: "menu",
      title: i18n("TOOLTIPS.MANAGE"),
      icon: "fa-solid fa-ellipsis-vertical"
    });
    actions.append(saveButton, cancelButton, lockButton, menuButton);
    headerMain.append(icon, title, titleInput, status, actions);

    const quickbar = document.createElement("div");
    quickbar.className = "threeo-sticker__quickbar";

    const quickActions = document.createElement("div");
    quickActions.className = "threeo-sticker__quick-actions";

    const shared = isStickerShared(meta);
    const shareMarker = document.createElement("button");
    shareMarker.type = "button";
    shareMarker.className = "threeo-sticker__quick-action threeo-sticker__share-marker";
    shareMarker.classList.toggle("is-active", shared);
    shareMarker.dataset.action = "share";
    shareMarker.title = shared
      ? i18n("TOOLTIPS.SHARE_QUICK_ACTIVE")
      : i18n("MENU.SHARE_PLAYERS");
    shareMarker.setAttribute("aria-label", shareMarker.title);
    shareMarker.setAttribute("aria-pressed", shared ? "true" : "false");
    shareMarker.innerHTML = '<i class="fa-solid fa-eye" aria-hidden="true"></i>';

    const tokenBinding = getStickerTokenBinding(meta);
    const tokenMarker = document.createElement("button");
    tokenMarker.type = "button";
    tokenMarker.className = "threeo-sticker__quick-action threeo-sticker__token-marker";
    tokenMarker.classList.toggle("is-active", tokenBinding.enabled);
    tokenMarker.dataset.action = "tokens";
    tokenMarker.title = tokenBinding.enabled
      ? i18n("TOOLTIPS.TOKEN_QUICK_ACTIVE", {
        summary: getTokenBindingSummary(tokenBinding, { compact: true })
      })
      : i18n("TOOLTIPS.TOKEN_BINDING");
    tokenMarker.setAttribute("aria-label", tokenMarker.title);
    tokenMarker.setAttribute("aria-pressed", tokenBinding.enabled ? "true" : "false");
    tokenMarker.innerHTML = '<i class="fa-solid fa-link" aria-hidden="true"></i>';

    const sceneIds = getStickerSceneIds(meta);
    const sceneScoped = sanitizeScope(meta.scope) === "scene" && sceneIds.length > 0;
    const sceneMarker = document.createElement("button");
    sceneMarker.type = "button";
    sceneMarker.className = "threeo-sticker__quick-action threeo-sticker__scene-marker";
    sceneMarker.classList.toggle("is-active", sceneScoped);
    sceneMarker.dataset.action = "scenes";
    sceneMarker.title = sceneScoped
      ? i18n("MENU.MANAGE_SCENES_COUNT", { count: sceneIds.length })
      : i18n("MENU.MANAGE_SCENES");
    sceneMarker.setAttribute("aria-label", sceneMarker.title);
    sceneMarker.setAttribute("aria-pressed", sceneScoped ? "true" : "false");
    sceneMarker.innerHTML = '<i class="fa-solid fa-map-location-dot" aria-hidden="true"></i>';

    quickActions.append(shareMarker, tokenMarker, sceneMarker);

    const labelMarkers = document.createElement("button");
    labelMarkers.type = "button";
    labelMarkers.className = "threeo-sticker__label-markers";
    labelMarkers.dataset.action = "labels";
    labelMarkers.setAttribute("aria-label", i18n("MENU.LABELS_LABEL"));
    renderStickerLabelMarkers(labelMarkers, meta.labels);

    quickbar.append(quickActions, labelMarkers);
    header.append(headerMain, quickbar);

    const content = document.createElement("div");
    content.className = "threeo-sticker__content";
    content.title = i18n("TOOLTIPS.DOUBLE_EDIT");
    content.dataset.placeholder = i18n("EDITOR.PLACEHOLDER");
    content.innerHTML = await enrichStickerContent(page);
    prepareChecklistInteractions(content);

    const dropHint = document.createElement("div");
    dropHint.className = "threeo-sticker__drop-hint";
    dropHint.setAttribute("aria-hidden", "true");
    const dropIcon = document.createElement("i");
    dropIcon.className = "fa-solid fa-link";
    dropIcon.setAttribute("aria-hidden", "true");
    const dropText = document.createElement("span");
    dropText.textContent = i18n("DROP.ADD_LINK");
    dropHint.append(dropIcon, dropText);

    const resizeHandle = document.createElement("div");
    resizeHandle.className = "threeo-sticker__resize";
    resizeHandle.title = i18n("TOOLTIPS.RESIZE");
    resizeHandle.setAttribute("aria-label", i18n("ARIA.RESIZE"));

    const resizeCorner = document.createElement("div");
    resizeCorner.className = "threeo-sticker__resize-corner";
    resizeCorner.title = i18n("TOOLTIPS.RESIZE_BOTH");
    resizeCorner.setAttribute("aria-label", i18n("ARIA.RESIZE_BOTH"));

    element.append(header, content, dropHint, resizeHandle, resizeCorner);
    decorateMasterContentVisibility?.(element, page);
    if (placementMode === "canvas") {
      const savedLayout = getWorldLayout()[page.id] || {};
      element.classList.toggle("is-collapsed", savedLayout.collapsed === true);
      applyCanvasStickerTransform(element);
      bindCanvasMove(element, header, page);
      bindCanvasSizeResize(element, resizeCorner, page);
    } else {
      applyLayoutToElement(element, layout);
      bindMove(element, header);
      bindHeightResize(element, resizeHandle);
      bindSizeResize(element, resizeCorner);
    }
    bindDocumentDrop(element);
    bindChecklistInteractions(element, content);
    bindTokenBindingDrop(element, tokenMarker, page);
    icon.addEventListener("click", async event => {
      event.preventDefault();
      event.stopPropagation();
      if (icon.disabled) return;

      icon.disabled = true;
      try {
        if (placementMode === "canvas") await returnStickerToScreen(page);
        else await placeStickerOnCanvas(page);
      } catch (error) {
        console.error(i18n("LOG.ACTION_FAILED"), error);
        ui.notifications?.error?.(i18n("ERRORS.ACTION_FAILED"));
      } finally {
        if (icon.isConnected) icon.disabled = false;
      }
    });
    shareMarker.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      closeStickerLabelPopover();
      openStickerShareDialog(page).catch(error => {
        console.error(i18n("LOG.SHARE_UPDATE_FAILED"), error);
        ui.notifications?.error?.(i18n("ERRORS.SHARE_UPDATE_FAILED"));
      });
    });
    shareMarker.addEventListener("contextmenu", async event => {
      event.preventDefault();
      event.stopPropagation();
      if (!shared || shareMarker.disabled) return;

      try {
        const confirmed = await confirmStopStickerShare(page);
        if (!confirmed) return;
        shareMarker.disabled = true;
        await stopStickerShare(page);
      } catch (error) {
        console.error(i18n("LOG.SHARE_UPDATE_FAILED"), error);
        ui.notifications?.error?.(i18n("ERRORS.SHARE_UPDATE_FAILED"));
      } finally {
        shareMarker.disabled = false;
      }
    });
    tokenMarker.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      closeStickerLabelPopover();
      openStickerTokenDialog(page).catch(error => {
        console.error(i18n("LOG.TOKEN_DIALOG_FAILED"), error);
        ui.notifications?.error?.(i18n("ERRORS.TOKEN_BIND_FAILED"));
      });
    });
    tokenMarker.addEventListener("contextmenu", async event => {
      event.preventDefault();
      event.stopPropagation();
      if (!tokenBinding.enabled || tokenMarker.disabled) return;

      try {
        const confirmed = await confirmClearStickerTokenBindings(page);
        if (!confirmed) return;
        tokenMarker.disabled = true;
        await updateSticker(page, {
          tokenBinding: {
            enabled: false,
            mode: tokenBinding.mode,
            targets: []
          }
        });
        ui.notifications?.info?.(i18n("NOTIFICATIONS.TOKENS_CLEARED"));
      } catch (error) {
        console.error(i18n("LOG.TOKEN_DIALOG_FAILED"), error);
        ui.notifications?.error?.(i18n("ERRORS.TOKEN_BIND_FAILED"));
      } finally {
        tokenMarker.disabled = false;
      }
    });
    sceneMarker.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      closeStickerLabelPopover();
      openStickerSceneDialog(page).catch(error => {
        console.error(i18n("LOG.SCENES_UPDATE_FAILED"), error);
        ui.notifications?.error?.(i18n("ERRORS.SCENES_UPDATE_FAILED"));
      });
    });
    labelMarkers.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      bringToFront(element);
      openStickerLabelPopover(page, element, labelMarkers).catch(error => {
        console.error(i18n("LOG.OPEN_MENU_FAILED"), error);
      });
    });
    updateStickerControlStates(element);

    element.addEventListener("pointerdown", () => bringToFront(element));
    saveButton.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      saveStickerEditor(element, { exit: true }).catch(error => {
        console.error(i18n("LOG.SAVE_FAILED"), error);
      });
    });
    cancelButton.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      cancelStickerEditor(element).catch(error => {
        console.error(i18n("LOG.CANCEL_FAILED"), error);
      });
    });
    lockButton.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      const nextLocked = !element.classList.contains("is-locked");
      updateSticker(page, { locked: nextLocked }).catch(error => {
        console.error(i18n("LOG.LOCK_FAILED"), error);
      });
    });
    menuButton.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      closeStickerLabelPopover();
      bringToFront(element);
      openStickerMenu(element, menuButton).catch(error => {
        console.error(i18n("LOG.OPEN_MENU_FAILED"), error);
      });
    });

    header.addEventListener("dblclick", event => {
      if (event.target.closest("button, input, [contenteditable=\"true\"], [draggable=\"true\"]")) return;
      event.preventDefault();
      event.stopPropagation();

      const toggleCollapsed = () => setStickerCollapsed(
        element,
        !element.classList.contains("is-collapsed")
      );

      if (element.classList.contains("is-editing")) {
        saveStickerEditor(element, { exit: true })
          .then(toggleCollapsed)
          .catch(error => {
            console.error(i18n("LOG.COLLAPSE_DBLCLICK_FAILED"), error);
          });
        return;
      }

      toggleCollapsed().catch(error => {
        console.error(i18n("LOG.TOGGLE_COLLAPSE_FAILED"), error);
      });
    });
    content.addEventListener("dblclick", event => {
      if (element.classList.contains("is-editing")) return;
      if (event.target.closest("a, button")) return;
      event.preventDefault();
      enterEditMode(element);
    });

    titleInput.addEventListener("input", () => markEditorChanged(element));
    content.addEventListener("input", () => markEditorChanged(element));

    element.addEventListener("focusout", () => {
      window.setTimeout(() => {
        const state = stickerModuleState.editor.states.get(element.dataset.pageId);
        if (!state?.dirty || !element.classList.contains("is-editing")) return;
        if (element.contains(document.activeElement)) return;
        saveStickerEditor(element).catch(error => {
          console.error(i18n("LOG.SAVE_ON_BLUR_FAILED"), error);
        });
      }, 0);
    });

    element.addEventListener("keydown", event => {
      if (!element.classList.contains("is-editing")) return;

      // Do not let Foundry's global keyboard shortcuts react while the user
      // is typing inside a sticker. In particular, Ctrl/Cmd+A must select
      // sticker text instead of controlling every Token on the Scene.
      event.stopPropagation();

      if (event.key === "Escape") {
        event.preventDefault();
        cancelStickerEditor(element).catch(error => {
          console.error(i18n("LOG.CANCEL_FAILED"), error);
        });
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.code === "KeyS") {
        event.preventDefault();
        saveStickerEditor(element).catch(error => {
          console.error(i18n("LOG.SAVE_FAILED"), error);
        });
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        saveStickerEditor(element, { exit: true }).catch(error => {
          console.error(i18n("LOG.SAVE_FAILED"), error);
        });
      }
    });

    element.addEventListener("keyup", event => {
      if (element.classList.contains("is-editing")) event.stopPropagation();
    });

    return element;
  }

  async function renderStickers({ animate = false } = {}) {
    stickerModuleState.render.pageRefreshEpoch += 1;
    closeStickerMenu();
    closeStickerLabelPopover();
    closeStickerCatalog();
    clearStickerSelection();
    if (!isGM()) {
      document.getElementById(LAYER_ID)?.remove();
      document.getElementById(CANVAS_LAYER_ID)?.remove();
      return;
    }

    if (stickerModuleState.editor.states.size) {
      const editingElements = [...stickerModuleState.editor.states.keys()]
        .map(getStickerElement)
        .filter(Boolean);
      for (const element of editingElements) {
        await saveStickerEditor(element, { exit: true });
      }
    }
    disposeAllEditorStates();

    const generation = ++stickerModuleState.render.generation;
    const screenLayer = ensureLayer();
    const canvasLayer = ensureCanvasLayer();
    if (!screenLayer || !canvasLayer) return;

    const visible = game.settings.get(NS, SETTINGS.visible) !== false;
    for (const layer of [screenLayer, canvasLayer]) {
      layer.classList.toggle("is-hidden", !visible);
      layer.setAttribute("aria-hidden", visible ? "false" : "true");
    }

    const pages = getStickerPages().filter(isPageVisibleForCurrentScene);
    const worldLayout = getWorldLayout();
    let layoutChanged = false;
    const screenFragment = document.createDocumentFragment();
    const canvasFragment = document.createDocumentFragment();
    let screenIndex = 0;
    stickerModuleState.ui.topZIndex = 1;

    for (let index = 0; index < pages.length; index += 1) {
      const page = pages[index];
      const meta = page.getFlag(NS, FLAGS.page) || {};
      const placementMode = sanitizePlacementMode(meta.placementMode);
      let layout = worldLayout[page.id];
      if (placementMode === "screen" && (!layout || typeof layout !== "object")) {
        layout = createDefaultLayout(screenIndex);
        worldLayout[page.id] = layout;
        layoutChanged = true;
      }

      const element = await createStickerElement(page, layout);
      if (generation !== stickerModuleState.render.generation) return;
      element.style.zIndex = String(++stickerModuleState.ui.topZIndex);
      if (animate) prepareStickerEntrance(element, Math.min(index, 6) * 35);
      if (placementMode === "canvas") canvasFragment.append(element);
      else {
        screenFragment.append(element);
        screenIndex += 1;
      }
    }

    if (generation !== stickerModuleState.render.generation) return;
    screenLayer.replaceChildren(screenFragment);
    canvasLayer.replaceChildren(canvasFragment);
    refreshCanvasStickerTransforms();

    if (layoutChanged) {
      try {
        await writeWorldLayout(worldLayout);
      } catch (error) {
        console.error(i18n("LOG.SAVE_INITIAL_LAYOUT_FAILED"), error);
      }
    }
  }

  return {
    refreshStickerElement,
    createStickerElement,
    renderStickers
  };
}
