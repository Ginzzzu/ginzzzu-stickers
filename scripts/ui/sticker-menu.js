import {
  ALLOWED_COLORS,
  ALLOWED_FONT_SIZES,
  ALLOWED_HIGHLIGHT_COLORS,
  ALLOWED_UI_MODES,
  COLLAPSED_HEIGHT,
  DEFAULT_HEIGHT,
  FLAGS,
  MENU_ID,
  MENU_WIDTH,
  MIN_HEIGHT,
  MIN_HEIGHT_COMPACT,
  NS,
  SAFE_MARGIN,
  SETTINGS,
  TOKEN_CONNECTOR_MODES
} from "../core/constants.js";
import { moduleState } from "../core/state.js";
import {
  clamp,
  getLayoutAnchorState,
  getStickerSceneIds,
  getStickerTokenBinding,
  getStickerTokenConnectorMode,
  i18n,
  sanitizeColor,
  sanitizeFontSize,
  sanitizeHighlightColor,
  sanitizeScope,
  sanitizeTokenConnectorMode,
  sanitizeUiMode
} from "../core/utils.js";
import { getWorldLayout, waitForLayoutWrites, writeWorldLayout } from "../data/layout-store.js";

export function createStickerMenu({
  resolveStickerPage,
  createDefaultLayout,
  applyCanvasStickerTransform,
  getElementRect,
  normalizeLayout,
  applyLayoutToElement,
  updateSticker,
  refreshStickerCatalog,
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
  addChecklistToSticker,
  duplicateSticker,
  saveStickerAsTemplate,
  confirmStickerDeletion,
  deleteSticker
}) {
  function closeStickerMenu() {
    moduleState.menu.activePageId = null;
    document.getElementById(MENU_ID)?.remove();
    document.removeEventListener("pointerdown", handleStickerMenuOutsidePointer, true);
    document.removeEventListener("keydown", handleStickerMenuKeydown, true);
  }

  function handleStickerMenuOutsidePointer(event) {
    const menu = document.getElementById(MENU_ID);
    if (!menu || menu.contains(event.target)) return;
    if (event.target.closest?.('[data-action="menu"]')) return;
    closeStickerMenu();
  }

  function handleStickerMenuKeydown(event) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    closeStickerMenu();
  }

  function positionStickerMenu(menu, trigger) {
    const rect = trigger.getBoundingClientRect();
    const measuredHeight = menu.offsetHeight || 330;
    const left = clamp(
      rect.right - MENU_WIDTH,
      SAFE_MARGIN,
      Math.max(SAFE_MARGIN, window.innerWidth - MENU_WIDTH - SAFE_MARGIN)
    );
    const preferredTop = rect.bottom + 6;
    const top = preferredTop + measuredHeight <= window.innerHeight - SAFE_MARGIN
      ? preferredTop
      : Math.max(SAFE_MARGIN, rect.top - measuredHeight - 6);
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
  }

  function createMenuButton({ action, icon, label, danger = false, disabled = false }) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "threeo-sticker-menu__item";
    if (danger) button.classList.add("is-danger");
    button.dataset.action = action;
    button.disabled = disabled;

    const iconElement = document.createElement("i");
    iconElement.className = icon;
    iconElement.setAttribute("aria-hidden", "true");
    const text = document.createElement("span");
    text.textContent = label;
    button.append(iconElement, text);
    return button;
  }

  async function setStickerCollapsed(element, collapsed) {
    const pageId = element?.dataset?.pageId;
    if (!pageId) return false;

    if (element.classList.contains("is-canvas-anchored")) {
      await waitForLayoutWrites();
      const worldLayout = getWorldLayout();
      const layout = worldLayout[pageId] && typeof worldLayout[pageId] === "object"
        ? { ...worldLayout[pageId] }
        : createDefaultLayout(0);
      layout.collapsed = collapsed === true;
      worldLayout[pageId] = layout;
      element.classList.toggle("is-collapsed", layout.collapsed);
      await writeWorldLayout(worldLayout);
      applyCanvasStickerTransform(element);
      updateStickerControlStates(element);
      refreshStickerCatalog();
      return layout.collapsed;
    }

    await waitForLayoutWrites();
    const worldLayout = getWorldLayout();
    let layout = worldLayout[pageId];
    if (!layout || typeof layout !== "object") {
      const rect = getElementRect(element);
      const currentCollapsed = element.classList.contains("is-collapsed");
      const expandedHeight = currentCollapsed
        ? (Number(element.dataset.expandedHeight) || DEFAULT_HEIGHT)
        : rect.height;
      layout = {
        ...normalizeLayout(
          rect.left,
          rect.top,
          rect.width,
          currentCollapsed ? COLLAPSED_HEIGHT : rect.height,
          expandedHeight,
          currentCollapsed ? "collapsed" : "expanded"
        ),
        collapsed: currentCollapsed
      };
    }

    const minH = element.classList.contains("is-compact") ? MIN_HEIGHT_COMPACT : MIN_HEIGHT;
    const expandedHeight = clamp(
      Number(element.dataset.expandedHeight) || Number(layout.height) || DEFAULT_HEIGHT,
      Math.min(minH, Math.max(1, window.innerHeight - SAFE_MARGIN * 2)),
      Math.max(1, window.innerHeight - SAFE_MARGIN * 2)
    );
    layout = {
      ...layout,
      width: Math.round(Number(layout.width) || getElementRect(element).width),
      height: Math.round(expandedHeight),
      collapsed: collapsed === true,
      anchorState: getLayoutAnchorState(layout)
    };

    element.dataset.expandedHeight = String(expandedHeight);
    element.classList.toggle("is-collapsed", layout.collapsed);
    applyLayoutToElement(element, layout);

    worldLayout[pageId] = layout;
    await writeWorldLayout(worldLayout);
    updateStickerControlStates(element);
    refreshStickerCatalog();
    return layout.collapsed === true;
  }

  function updateStickerControlStates(element) {
    const locked = element.classList.contains("is-locked");
    const collapsed = element.classList.contains("is-collapsed");
    const lockButton = element.querySelector('[data-action="lock"]');
    const resizeHandles = element.querySelectorAll(".threeo-sticker__resize, .threeo-sticker__resize-corner");
    const header = element.querySelector(".threeo-sticker__header");

    if (lockButton) {
      lockButton.title = locked ? i18n("TOOLTIPS.UNLOCK") : i18n("TOOLTIPS.LOCK");
      lockButton.setAttribute("aria-label", lockButton.title);
      lockButton.classList.toggle("is-active", locked);
      const icon = lockButton.querySelector("i");
      if (icon) icon.className = locked ? "fa-solid fa-lock" : "fa-solid fa-lock-open";
    }

    const canvasAnchored = element.classList.contains("is-canvas-anchored");
    for (const resizeHandle of resizeHandles) {
      resizeHandle.setAttribute("aria-hidden", locked || collapsed || canvasAnchored ? "true" : "false");
    }
    if (header) {
      const collapseHint = collapsed ? i18n("TOOLTIPS.DOUBLE_EXPAND") : i18n("TOOLTIPS.DOUBLE_COLLAPSE");
      header.title = locked
        ? i18n("TOOLTIPS.HEADER_LOCKED", { action: collapseHint })
        : i18n(
          canvasAnchored ? "TOOLTIPS.HEADER_MOVE_CANVAS" : "TOOLTIPS.HEADER_MOVE",
          { action: collapseHint }
        );
      const title = header.querySelector(".threeo-sticker__title");
      if (title) title.title = `${title.textContent || ""} — ${collapseHint}`;
    }
  }

  async function openStickerMenu(element, trigger) {
    const page = resolveStickerPage(element?.dataset?.pageId);
    if (!page) return;

    if (moduleState.menu.activePageId === page.id && document.getElementById(MENU_ID)) {
      closeStickerMenu();
      return;
    }

    closeStickerMenu();
    moduleState.menu.activePageId = page.id;
    const meta = page.getFlag(NS, FLAGS.page) || {};
    const menu = document.createElement("div");
    menu.id = MENU_ID;
    menu.className = "threeo-sticker-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", i18n("ARIA.MANAGE_STICKER", { name: page.name || "" }));

    const heading = document.createElement("div");
    heading.className = "threeo-sticker-menu__heading";
    heading.textContent = page.name || i18n("DEFAULTS.UNTITLED");

    const colorLabel = document.createElement("div");
    colorLabel.className = "threeo-sticker-menu__label";
    colorLabel.textContent = i18n("MENU.COLOR_LABEL");

    const palette = document.createElement("div");
    palette.className = "threeo-sticker-menu__palette";
    palette.setAttribute("role", "group");
    palette.setAttribute("aria-label", i18n("MENU.COLOR_LABEL"));
    const colorNames = Object.fromEntries(
      [...ALLOWED_COLORS].map(color => [color, i18n(`COLORS.${color.toUpperCase()}`)])
    );
    const currentColor = sanitizeColor(meta.color);
    for (const color of ALLOWED_COLORS) {
      const swatch = document.createElement("button");
      swatch.type = "button";
      swatch.className = "threeo-sticker-menu__swatch";
      swatch.dataset.color = color;
      swatch.title = colorNames[color] || color;
      swatch.setAttribute("aria-label", swatch.title);
      swatch.setAttribute("aria-pressed", color === currentColor ? "true" : "false");
      if (color === currentColor) swatch.classList.add("is-selected");
      palette.append(swatch);
    }

    const highlightLabel = document.createElement("div");
    highlightLabel.className = "threeo-sticker-menu__label";
    highlightLabel.textContent = i18n("MENU.HIGHLIGHT_COLOR_LABEL");

    const highlightPalette = document.createElement("div");
    highlightPalette.className = "threeo-sticker-menu__palette";
    highlightPalette.setAttribute("role", "group");
    highlightPalette.setAttribute("aria-label", i18n("MENU.HIGHLIGHT_COLOR_LABEL"));
    const highlightColorNames = Object.fromEntries(
      [...ALLOWED_HIGHLIGHT_COLORS].map(color => [color, i18n(`HIGHLIGHT_COLORS.${color.toUpperCase()}`)])
    );
    const currentHighlightColor = sanitizeHighlightColor(meta.highlightColor);
    for (const highlightColor of ALLOWED_HIGHLIGHT_COLORS) {
      const swatch = document.createElement("button");
      swatch.type = "button";
      swatch.className = "threeo-sticker-menu__swatch";
      swatch.dataset.highlightColor = highlightColor;
      swatch.title = highlightColorNames[highlightColor] || highlightColor;
      swatch.setAttribute("aria-label", swatch.title);
      swatch.setAttribute("aria-pressed", highlightColor === currentHighlightColor ? "true" : "false");
      if (highlightColor === currentHighlightColor) swatch.classList.add("is-selected");
      highlightPalette.append(swatch);
    }

    const fontLabel = document.createElement("div");
    fontLabel.className = "threeo-sticker-menu__label";
    fontLabel.textContent = i18n("MENU.FONT_SIZE_LABEL");

    const fontSizeGroup = document.createElement("div");
    fontSizeGroup.className = "threeo-sticker-menu__font-sizes";
    fontSizeGroup.setAttribute("role", "group");
    fontSizeGroup.setAttribute("aria-label", i18n("MENU.FONT_SIZE_LABEL"));
    const currentFontSize = sanitizeFontSize(meta.fontSize);
    for (const fontSize of ALLOWED_FONT_SIZES) {
      const fontButton = document.createElement("button");
      fontButton.type = "button";
      fontButton.className = "threeo-sticker-menu__font-size";
      fontButton.dataset.fontSize = fontSize;
      fontButton.textContent = i18n(`FONT_SIZES.${fontSize.toUpperCase()}`);
      fontButton.setAttribute("aria-pressed", fontSize === currentFontSize ? "true" : "false");
      if (fontSize === currentFontSize) fontButton.classList.add("is-selected");
      fontSizeGroup.append(fontButton);
    }

    const uiModeLabel = document.createElement("div");
    uiModeLabel.className = "threeo-sticker-menu__label";
    uiModeLabel.textContent = i18n("MENU.UI_MODE_LABEL");

    const uiModeGroup = document.createElement("div");
    uiModeGroup.className = "threeo-sticker-menu__ui-modes";
    uiModeGroup.setAttribute("role", "group");
    uiModeGroup.setAttribute("aria-label", i18n("MENU.UI_MODE_LABEL"));
    const currentUiMode = sanitizeUiMode(meta.uiMode);
    for (const mode of ALLOWED_UI_MODES) {
      const modeButton = document.createElement("button");
      modeButton.type = "button";
      modeButton.className = "threeo-sticker-menu__ui-mode";
      modeButton.dataset.uiMode = mode;
      modeButton.textContent = i18n(`UI_MODES.${mode.toUpperCase()}`);
      modeButton.setAttribute("aria-pressed", mode === currentUiMode ? "true" : "false");
      if (mode === currentUiMode) modeButton.classList.add("is-selected");
      uiModeGroup.append(modeButton);
    }

    const divider = document.createElement("div");
    divider.className = "threeo-sticker-menu__divider";

    const sceneIds = getStickerSceneIds(meta);
    const sceneScoped = sanitizeScope(meta.scope) === "scene" && sceneIds.length > 0;
    const scopeButton = sceneScoped
      ? createMenuButton({
        action: "scenes",
        icon: "fa-solid fa-map-location-dot",
        label: i18n("MENU.MANAGE_SCENES_COUNT", { count: sceneIds.length })
      })
      : null;
    const tokenBinding = getStickerTokenBinding(meta);
    const tokenBindingButton = tokenBinding.enabled
      ? createMenuButton({
        action: "tokens",
        icon: "fa-solid fa-link",
        label: i18n("MENU.MANAGE_TOKENS_COUNT", { count: tokenBinding.targets.length })
      })
      : null;
    const connectorModeLabel = document.createElement("div");
    connectorModeLabel.className = "threeo-sticker-menu__label";
    connectorModeLabel.textContent = i18n("MENU.TOKEN_CONNECTOR_LABEL");

    const connectorModeGroup = document.createElement("div");
    connectorModeGroup.className = "threeo-sticker-menu__connector-modes";
    connectorModeGroup.setAttribute("role", "group");
    connectorModeGroup.setAttribute("aria-label", i18n("MENU.TOKEN_CONNECTOR_LABEL"));
    const currentConnectorMode = getStickerTokenConnectorMode(meta);
    const connectorModeIcons = {
      hidden: "fa-solid fa-eye-slash",
      hover: "fa-solid fa-arrow-pointer",
      always: "fa-solid fa-link"
    };
    for (const mode of TOKEN_CONNECTOR_MODES) {
      const modeButton = document.createElement("button");
      modeButton.type = "button";
      modeButton.className = "threeo-sticker-menu__connector-mode";
      modeButton.dataset.connectorMode = mode;
      modeButton.disabled = !tokenBinding.enabled;
      const modeLabel = i18n(`TOKEN_CONNECTOR.MODES.${mode.toUpperCase()}`);
      modeButton.title = modeLabel;
      modeButton.setAttribute("aria-label", modeLabel);
      modeButton.setAttribute("aria-pressed", mode === currentConnectorMode ? "true" : "false");
      if (mode === currentConnectorMode) modeButton.classList.add("is-selected");
      const modeIcon = document.createElement("i");
      modeIcon.className = connectorModeIcons[mode];
      modeIcon.setAttribute("aria-hidden", "true");
      modeButton.append(modeIcon);
      connectorModeGroup.append(modeButton);
    }
    const bindControlledButton = tokenBinding.enabled && getControlledTokenDocuments().length
      ? createMenuButton({ action: "bind-controlled", icon: "fa-solid fa-object-group", label: i18n("MENU.BIND_CONTROLLED_TOKENS") })
      : null;
    const goTokenButton = tokenBinding.enabled
      ? createMenuButton({ action: "go-token", icon: "fa-solid fa-location-crosshairs", label: i18n("MENU.GO_TO_TOKEN") })
      : null;
    const clearTokensButton = tokenBinding.enabled
      ? createMenuButton({ action: "clear-tokens", icon: "fa-solid fa-link-slash", label: i18n("MENU.CLEAR_TOKENS") })
      : null;
    const share = getStickerShare(meta);
    const shareButton = share.enabled
      ? createMenuButton({
        action: "share",
        icon: "fa-solid fa-users-viewfinder",
        label: i18n("MENU.SHARE_PLAYERS_COUNT", { count: getShareRecipientCount(share) })
      })
      : null;
    const dismissedCount = getShareDismissedCount(share);
    const reshowButton = share.enabled
      ? createMenuButton({
        action: "reshow",
        icon: "fa-solid fa-rotate-right",
        label: dismissedCount
          ? i18n("MENU.RESHOW_PLAYERS_COUNT", { count: dismissedCount })
          : i18n("MENU.RESHOW_PLAYERS")
      })
      : null;
    const unshareButton = share.enabled
      ? createMenuButton({
        action: "unshare",
        icon: "fa-solid fa-eye-slash",
        label: i18n("MENU.STOP_SHARE")
      })
      : null;
    const checklistButton = createMenuButton({
      action: "checklist",
      icon: "fa-solid fa-list-check",
      label: i18n("MENU.ADD_CHECKLIST")
    });
    const journalButton = createMenuButton({
      action: "journal-menu",
      icon: "fa-solid fa-book-open",
      label: i18n("MENU.OPEN_PAGE")
    });
    const duplicateButton = createMenuButton({
      action: "duplicate",
      icon: "fa-solid fa-copy",
      label: i18n("MENU.DUPLICATE")
    });
    const saveTemplateButton = createMenuButton({
      action: "save-template",
      icon: "fa-solid fa-bookmark",
      label: i18n("MENU.SAVE_AS_TEMPLATE")
    });
    const hideButton = createMenuButton({
      action: "hide",
      icon: "fa-solid fa-eye-slash",
      label: i18n("MENU.HIDE")
    });
    const deleteButton = createMenuButton({
      action: "delete",
      icon: "fa-solid fa-trash",
      label: i18n("MENU.DELETE"),
      danger: true
    });

    menu.append(
      heading,
      colorLabel,
      palette,
      highlightLabel,
      highlightPalette,
      fontLabel,
      fontSizeGroup,
      uiModeLabel,
      uiModeGroup,
      divider,
      ...(scopeButton ? [scopeButton] : []),
      ...(tokenBindingButton ? [tokenBindingButton] : []),
      ...(tokenBinding.enabled ? [connectorModeLabel, connectorModeGroup] : []),
      ...(bindControlledButton ? [bindControlledButton] : []),
      ...(goTokenButton ? [goTokenButton] : []),
      ...(clearTokensButton ? [clearTokensButton] : []),
      ...(shareButton ? [shareButton] : []),
      ...(reshowButton ? [reshowButton] : []),
      ...(unshareButton ? [unshareButton] : []),
      checklistButton,
      journalButton,
      duplicateButton,
      saveTemplateButton,
      hideButton,
      deleteButton
    );
    document.body.append(menu);
    positionStickerMenu(menu, trigger);
    document.addEventListener("pointerdown", handleStickerMenuOutsidePointer, true);
    document.addEventListener("keydown", handleStickerMenuKeydown, true);

    menu.addEventListener("pointerdown", event => event.stopPropagation());
    menu.addEventListener("click", async event => {
      const swatch = event.target.closest(".threeo-sticker-menu__swatch");
      const fontButton = event.target.closest(".threeo-sticker-menu__font-size[data-font-size]");
      const uiModeButton = event.target.closest(".threeo-sticker-menu__ui-mode[data-ui-mode]");
      const connectorModeButton = event.target.closest(".threeo-sticker-menu__connector-mode");
      const actionButton = event.target.closest(".threeo-sticker-menu__item");
      if (!swatch && !fontButton && !uiModeButton && !connectorModeButton && !actionButton) return;
      event.preventDefault();
      event.stopPropagation();

      try {
        if (swatch) {
          closeStickerMenu();
          if (swatch.dataset.highlightColor) {
            const highlightColor = sanitizeHighlightColor(swatch.dataset.highlightColor);
            await updateSticker(page, { highlightColor });
            return;
          }
          const color = sanitizeColor(swatch.dataset.color);
          await game.settings.set(NS, SETTINGS.lastColor, color);
          await updateSticker(page, { color });
          return;
        }

        if (fontButton) {
          const fontSize = sanitizeFontSize(fontButton.dataset.fontSize);
          closeStickerMenu();
          await updateSticker(page, { fontSize });
          return;
        }

        if (uiModeButton) {
          const uiMode = sanitizeUiMode(uiModeButton.dataset.uiMode);
          closeStickerMenu();
          await updateSticker(page, { uiMode });
          return;
        }

        if (connectorModeButton) {
          if (!tokenBinding.enabled) return;
          const tokenConnectorMode = sanitizeTokenConnectorMode(connectorModeButton.dataset.connectorMode, currentConnectorMode);
          closeStickerMenu();
          await updateSticker(page, { tokenConnectorMode });
          return;
        }

        const action = actionButton.dataset.action;
        closeStickerMenu();
        if (action === "scenes") {
          await openStickerSceneDialog(page);
        } else if (action === "tokens") {
          await openStickerTokenDialog(page);
        } else if (action === "bind-controlled") {
          await bindControlledTokensToSticker(page);
        } else if (action === "go-token") {
          await goToLinkedToken(page);
        } else if (action === "clear-tokens") {
          await updateSticker(page, {
            tokenBinding: { enabled: false, mode: tokenBinding.mode, targets: [] }
          });
          ui.notifications?.info?.(i18n("NOTIFICATIONS.TOKENS_CLEARED"));
        } else if (action === "share") {
          await openStickerShareDialog(page);
        } else if (action === "reshow") {
          await reshowStickerShare(page);
        } else if (action === "unshare") {
          await stopStickerShare(page);
        } else if (action === "checklist") {
          await addChecklistToSticker(page);
        } else if (action === "journal-menu") {
          page.sheet?.render?.(true);
        } else if (action === "duplicate") {
          await duplicateSticker(page);
        } else if (action === "save-template") {
          await saveStickerAsTemplate(page);
        } else if (action === "hide") {
          await updateSticker(page, { visible: false });
          ui.notifications?.info?.(i18n("NOTIFICATIONS.HIDDEN"));
        } else if (action === "delete") {
          const confirmed = await confirmStickerDeletion(page);
          if (confirmed) await deleteSticker(page);
        }
      } catch (error) {
        console.error(i18n("LOG.ACTION_FAILED"), error);
        ui.notifications?.error?.(i18n("ERRORS.ACTION_FAILED"));
      }
    });
  }

  return {
    closeStickerMenu,
    handleStickerMenuOutsidePointer,
    handleStickerMenuKeydown,
    positionStickerMenu,
    createMenuButton,
    setStickerCollapsed,
    updateStickerControlStates,
    openStickerMenu
  };
}
