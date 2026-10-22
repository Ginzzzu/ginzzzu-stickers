import { CATALOG_ID, FLAGS, NS, STICKER_LABEL_ICONS } from "../core/constants.js";
import { getSceneLevelLabel, isStickerLevelVisible } from "../data/scene-levels.js";
import { moduleState } from "../core/state.js";
import {
  clamp,
  escapeHTML,
  getCanvasPlacement,
  getCanvasPlacements,
  getStickerLabelName,
  getStickerSceneIds,
  getStickerTokenBinding,
  i18n,
  isGM,
  sanitizeColor,
  sanitizeLabels,
  sanitizePlacementMode,
  sanitizeScope
} from "../core/utils.js";
import { getWorldLayout } from "../data/layout-store.js";

export function createStickerCatalog({
  isPageVisibleForCurrentScene,
  getStickerPages,
  getTokenTargetLabel,
  getStickerShare,
  getShareDismissedCount,
  getTokenBindingSummary,
  resolveStickerPage,
  createStickerFromSceneControls,
  placeStickerOnCanvas,
  openStickerTokenDialog,
  goToLinkedToken,
  openStickerShareDialog,
  openStickerSceneDialog,
  updateSticker,
  waitForCanvasScene,
  setStickersVisible,
  refreshStickerElement,
  scheduleCanvasStickerTransformRefresh,
  getStickerElement,
  bringToFront,
  getCanvasViewElement,
  canvasPointToClient,
  clientPointToCanvas
}) {
  function stripStickerHTML(content) {
    const container = document.createElement("div");
    container.innerHTML = String(content ?? "");
    return String(container.textContent || container.innerText || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function getCatalogFilterMatch(page, filter) {
    const meta = page.getFlag(NS, FLAGS.page) || {};
    const layout = getWorldLayout()[page.id] || {};
    if (filter === "current") return isPageVisibleForCurrentScene(page);
    if (filter === "global") return sanitizeScope(meta.scope) === "global";
    if (filter === "hidden") return meta.visible === false;
    if (filter === "collapsed") return layout.collapsed === true;
    if (filter === "bound") return getStickerTokenBinding(meta).enabled;
    return true;
  }

  function getCatalogPlacementFilterMatch(page, placementFilter) {
    if (!placementFilter || placementFilter === "all") return true;
    const placementMode = sanitizePlacementMode(page.getFlag(NS, FLAGS.page)?.placementMode);
    return placementMode === placementFilter;
  }

  function getCatalogScopeLabel(page) {
    const meta = page.getFlag(NS, FLAGS.page) || {};
    if (sanitizeScope(meta.scope) !== "scene") return i18n("CATALOG.SCOPE_GLOBAL");
    const scenes = getStickerSceneIds(meta)
      .map(sceneId => game.scenes?.get(sceneId))
      .filter(Boolean);
    if (!scenes.length) return i18n("CATALOG.SCOPE_UNKNOWN");
    const labels = scenes.map(scene => i18n("CATALOG.SCENE_LEVELS", { scene: scene.name, levels: getSceneLevelLabel(meta, scene) }));
    if (scenes.length === 1) return i18n("CATALOG.SCOPE_SCENE", { scene: labels[0] });
    return i18n("CATALOG.SCOPE_SCENES", { scenes: labels.join("; ") });
  }

  function getCatalogSceneFilterMatch(page, sceneFilter) {
    if (!sceneFilter || sceneFilter === "all") return true;
    const meta = page.getFlag(NS, FLAGS.page) || {};
    if (sceneFilter === "global") return sanitizeScope(meta.scope) === "global";
    return sanitizeScope(meta.scope) === "scene" && getStickerSceneIds(meta).includes(sceneFilter);
  }

  function closeStickerCatalog() {
    document.getElementById(CATALOG_ID)?.remove();
  }

  function refreshStickerCatalog() {
    const catalog = document.getElementById(CATALOG_ID);
    if (!catalog) return;
    renderStickerCatalogList(catalog);
  }

  function renderStickerCatalogList(catalog) {
    if (!catalog) return;
    const searchInput = catalog.querySelector('[data-role="search"]');
    const filterSelect = catalog.querySelector('[data-role="filter"]');
    const placementButton = catalog.querySelector('[data-role="placement-filter-button"][aria-pressed="true"]');
    const labelSelect = catalog.querySelector('[data-role="label-filter"]');
    const sceneSelect = catalog.querySelector('[data-role="scene-filter"]');
    const list = catalog.querySelector('[data-role="list"]');
    const count = catalog.querySelector('[data-role="count"]');
    if (!list) return;

    const query = String(searchInput?.value || "").trim().toLocaleLowerCase();
    const filter = String(filterSelect?.value || "all");
    const placementFilter = String(placementButton?.dataset?.value || "all");
    const labelFilter = String(labelSelect?.value || "all");
    const sceneFilter = String(sceneSelect?.value || "all");
    const pages = getStickerPages().filter(page => {
      if (!getCatalogFilterMatch(page, filter)) return false;
      if (!getCatalogPlacementFilterMatch(page, placementFilter)) return false;
      if (!getCatalogSceneFilterMatch(page, sceneFilter)) return false;
      const labels = sanitizeLabels(page.getFlag(NS, FLAGS.page)?.labels);
      if (labelFilter !== "all" && !labels.includes(labelFilter)) return false;
      if (!query) return true;
      const labelText = labels.map(getStickerLabelName).join(" ");
      const tokenText = getStickerTokenBinding(page.getFlag(NS, FLAGS.page) || {}).targets.map(getTokenTargetLabel).join(" ");
      const haystack = `${page.name || ""} ${stripStickerHTML(page.text?.content)} ${labelText} ${tokenText}`.toLocaleLowerCase();
      return haystack.includes(query);
    });

    if (count) count.textContent = i18n("CATALOG.COUNT", { count: pages.length });
    list.replaceChildren();

    if (!pages.length) {
      const empty = document.createElement("div");
      empty.className = "threeo-sticker-catalog__empty";
      empty.textContent = i18n("CATALOG.EMPTY");
      list.append(empty);
      return;
    }

    const worldLayout = getWorldLayout();
    for (const page of pages) {
      const meta = page.getFlag(NS, FLAGS.page) || {};
      const layout = worldLayout[page.id] || {};
      const row = document.createElement("article");
      row.className = "threeo-sticker-catalog__row";
      row.dataset.pageId = page.id;
      row.dataset.color = sanitizeColor(meta.color);

      const color = document.createElement("span");
      color.className = "threeo-sticker-catalog__color";
      color.setAttribute("aria-hidden", "true");

      const body = document.createElement("div");
      body.className = "threeo-sticker-catalog__body";
      const title = document.createElement("div");
      title.className = "threeo-sticker-catalog__title";
      title.textContent = page.name || i18n("DEFAULTS.UNTITLED");
      const excerpt = document.createElement("div");
      excerpt.className = "threeo-sticker-catalog__excerpt";
      excerpt.textContent = stripStickerHTML(page.text?.content) || i18n("DEFAULTS.EMPTY");
      const metaLine = document.createElement("div");
      metaLine.className = "threeo-sticker-catalog__meta";
      const scope = document.createElement("span");
      scope.textContent = getCatalogScopeLabel(page);
      metaLine.append(scope);
      if (sanitizePlacementMode(meta.placementMode) === "canvas") {
        const placementBadge = document.createElement("span");
        placementBadge.className = "threeo-sticker-catalog__badge";
        placementBadge.textContent = i18n("CATALOG.BADGE_CANVAS");
        metaLine.append(placementBadge);
      }
      if (meta.visible === false) {
        const hidden = document.createElement("span");
        hidden.className = "threeo-sticker-catalog__badge";
        hidden.textContent = i18n("CATALOG.BADGE_HIDDEN");
        metaLine.append(hidden);
      }
      if (layout.collapsed === true) {
        const collapsed = document.createElement("span");
        collapsed.className = "threeo-sticker-catalog__badge";
        collapsed.textContent = i18n("CATALOG.BADGE_COLLAPSED");
        metaLine.append(collapsed);
      }
      const share = getStickerShare(meta);
      if (share.enabled) {
        const shared = document.createElement("span");
        shared.className = "threeo-sticker-catalog__badge threeo-sticker-catalog__badge--shared";
        shared.textContent = share.mode === "all"
          ? i18n("CATALOG.BADGE_SHARED_ALL")
          : i18n("CATALOG.BADGE_SHARED_COUNT", { count: share.userIds.length });
        metaLine.append(shared);
        const dismissedCount = getShareDismissedCount(share);
        if (dismissedCount) {
          const dismissed = document.createElement("span");
          dismissed.className = "threeo-sticker-catalog__badge threeo-sticker-catalog__badge--dismissed";
          dismissed.textContent = i18n("CATALOG.BADGE_DISMISSED_COUNT", { count: dismissedCount });
          metaLine.append(dismissed);
        }
      }
      const tokenBinding = getStickerTokenBinding(meta);
      if (tokenBinding.enabled) {
        const tokenBadge = document.createElement("span");
        tokenBadge.className = "threeo-sticker-catalog__badge threeo-sticker-catalog__badge--tokens";
        tokenBadge.textContent = getTokenBindingSummary(tokenBinding, { compact: true });
        tokenBadge.title = getTokenBindingSummary(tokenBinding);
        metaLine.append(tokenBadge);
      }
      for (const label of sanitizeLabels(meta.labels)) {
        const badge = document.createElement("span");
        badge.className = "threeo-sticker-catalog__badge threeo-sticker-catalog__badge--label";
        const badgeIcon = document.createElement("i");
        badgeIcon.className = STICKER_LABEL_ICONS[label];
        badgeIcon.setAttribute("aria-hidden", "true");
        const badgeText = document.createElement("span");
        badgeText.textContent = getStickerLabelName(label);
        badge.append(badgeIcon, badgeText);
        metaLine.append(badge);
      }
      body.append(title, excerpt, metaLine);

      const actions = document.createElement("div");
      actions.className = "threeo-sticker-catalog__actions";
      const focusButton = document.createElement("button");
      focusButton.type = "button";
      focusButton.dataset.action = "focus";
      focusButton.title = i18n("CATALOG.FOCUS");
      focusButton.setAttribute("aria-label", focusButton.title);
      focusButton.innerHTML = '<i class="fa-solid fa-location-crosshairs" aria-hidden="true"></i>';
      const canvasPlacementButton = sanitizePlacementMode(meta.placementMode) === "canvas"
        ? document.createElement("button")
        : null;
      if (canvasPlacementButton) {
        const placedHere = !!getCanvasPlacement(meta);
        canvasPlacementButton.type = "button";
        canvasPlacementButton.dataset.action = "place-canvas";
        canvasPlacementButton.title = i18n(placedHere ? "CATALOG.RELOCATE_CANVAS" : "CATALOG.PLACE_CANVAS");
        canvasPlacementButton.setAttribute("aria-label", canvasPlacementButton.title);
        canvasPlacementButton.disabled = !canvas?.scene?.id;
        canvasPlacementButton.innerHTML = '<i class="fa-solid fa-thumbtack" aria-hidden="true"></i>';
      }
      const tokensButton = document.createElement("button");
      tokensButton.type = "button";
      tokensButton.dataset.action = "tokens";
      tokensButton.title = i18n("CATALOG.MANAGE_TOKENS");
      tokensButton.setAttribute("aria-label", tokensButton.title);
      tokensButton.innerHTML = '<i class="fa-solid fa-link" aria-hidden="true"></i>';
      const goTokenButton = document.createElement("button");
      goTokenButton.type = "button";
      goTokenButton.dataset.action = "go-token";
      goTokenButton.title = i18n("CATALOG.GO_TO_TOKEN");
      goTokenButton.setAttribute("aria-label", goTokenButton.title);
      goTokenButton.disabled = !getStickerTokenBinding(meta).enabled;
      goTokenButton.innerHTML = '<i class="fa-solid fa-chess-pawn" aria-hidden="true"></i>';
      const shareButton = document.createElement("button");
      shareButton.type = "button";
      shareButton.dataset.action = "share";
      shareButton.title = i18n("CATALOG.SHARE_PLAYERS");
      shareButton.setAttribute("aria-label", shareButton.title);
      shareButton.innerHTML = '<i class="fa-solid fa-eye" aria-hidden="true"></i>';
      const scenesButton = document.createElement("button");
      scenesButton.type = "button";
      scenesButton.dataset.action = "scenes";
      scenesButton.title = i18n("CATALOG.MANAGE_SCENES");
      scenesButton.setAttribute("aria-label", scenesButton.title);
      scenesButton.innerHTML = '<i class="fa-solid fa-map-location-dot" aria-hidden="true"></i>';
      const journalButton = document.createElement("button");
      journalButton.type = "button";
      journalButton.dataset.action = "journal";
      journalButton.title = i18n("CATALOG.OPEN_PAGE");
      journalButton.setAttribute("aria-label", journalButton.title);
      journalButton.innerHTML = '<i class="fa-solid fa-book-open" aria-hidden="true"></i>';
      actions.append(
        focusButton,
        ...(canvasPlacementButton ? [canvasPlacementButton] : []),
        tokensButton,
        goTokenButton,
        shareButton,
        scenesButton,
        journalButton
      );
      row.append(color, body, actions);
      list.append(row);
    }
  }

  function restartCatalogFocusAnimation(element) {
    if (!element) return;
    element.classList.remove("is-catalog-focus");
    void element.offsetWidth;
    element.classList.add("is-catalog-focus");
    window.setTimeout(() => element.classList.remove("is-catalog-focus"), 1200);
  }

  function restartCatalogRowFocus(pageId) {
    const catalog = document.getElementById(CATALOG_ID);
    const row = [...(catalog?.querySelectorAll?.(".threeo-sticker-catalog__row") || [])]
      .find(item => item.dataset.pageId === pageId);
    if (!row) return;
    row.classList.remove("is-catalog-focus");
    void row.offsetWidth;
    row.classList.add("is-catalog-focus");
    window.setTimeout(() => row.classList.remove("is-catalog-focus"), 760);
  }

  function getCatalogFocusWorkspace(element, position) {
    const view = getCanvasViewElement?.();
    const viewRect = view?.getBoundingClientRect?.();
    const catalogRect = document
      .getElementById(CATALOG_ID)
      ?.querySelector?.(".threeo-sticker-catalog__window")
      ?.getBoundingClientRect?.();
    if (!viewRect || !catalogRect) return null;

    const margin = 14;
    const gap = 18;
    const viewport = {
      left: Math.max(margin, viewRect.left + margin),
      top: Math.max(margin, viewRect.top + margin),
      right: Math.min(window.innerWidth - margin, viewRect.right - margin),
      bottom: Math.min(window.innerHeight - margin, viewRect.bottom - margin)
    };
    if (viewport.right <= viewport.left || viewport.bottom <= viewport.top) return null;

    const obstruction = {
      left: Math.max(viewport.left, catalogRect.left - gap),
      top: Math.max(viewport.top, catalogRect.top - gap),
      right: Math.min(viewport.right, catalogRect.right + gap),
      bottom: Math.min(viewport.bottom, catalogRect.bottom + gap)
    };
    const overlaps = obstruction.right > obstruction.left && obstruction.bottom > obstruction.top;
    if (!overlaps) return null;

    const candidates = [
      { side: "left", left: viewport.left, top: viewport.top, right: obstruction.left, bottom: viewport.bottom },
      { side: "right", left: obstruction.right, top: viewport.top, right: viewport.right, bottom: viewport.bottom },
      { side: "top", left: viewport.left, top: viewport.top, right: viewport.right, bottom: obstruction.top },
      { side: "bottom", left: viewport.left, top: obstruction.bottom, right: viewport.right, bottom: viewport.bottom }
    ].map(candidate => ({
      ...candidate,
      width: Math.max(0, candidate.right - candidate.left),
      height: Math.max(0, candidate.bottom - candidate.top)
    })).filter(candidate => candidate.width >= 48 && candidate.height >= 36);
    if (!candidates.length) return null;

    const elementRect = element.getBoundingClientRect();
    const width = Math.max(1, elementRect.width);
    const height = Math.max(1, elementRect.height);
    const chosen = candidates
      .map(candidate => {
        const fits = candidate.width >= width && candidate.height >= height;
        const visibleArea = Math.min(width, candidate.width) * Math.min(height, candidate.height);
        return {
          ...candidate,
          score: (fits ? 1_000_000_000 : 0) + visibleArea + (candidate.width * candidate.height * 0.001)
        };
      })
      .sort((a, b) => b.score - a.score)[0];

    let left = chosen.left + ((chosen.width - width) / 2);
    let top = chosen.top + ((chosen.height - height) / 2);
    if (chosen.width < width) {
      if (chosen.side === "left") left = chosen.right - width;
      else if (chosen.side === "right") left = chosen.left;
    }
    if (chosen.height < height) {
      if (chosen.side === "top") top = chosen.bottom - height;
      else if (chosen.side === "bottom") top = chosen.top;
    }
    left = clamp(left, viewport.left, Math.max(viewport.left, viewport.right - width));
    top = clamp(top, viewport.top, Math.max(viewport.top, viewport.bottom - height));

    const currentAnchorClient = canvasPointToClient?.(position);
    if (!currentAnchorClient) return null;
    const desiredAnchorClient = {
      x: left + (currentAnchorClient.x - elementRect.left),
      y: top + (currentAnchorClient.y - elementRect.top)
    };
    const viewCenterClient = {
      x: viewRect.left + (viewRect.width / 2),
      y: viewRect.top + (viewRect.height / 2)
    };
    const currentCenter = clientPointToCanvas?.(viewCenterClient);
    const desiredOffsetPoint = clientPointToCanvas?.(desiredAnchorClient);
    if (!currentCenter || !desiredOffsetPoint) return null;

    return {
      x: position.x - (desiredOffsetPoint.x - currentCenter.x),
      y: position.y - (desiredOffsetPoint.y - currentCenter.y)
    };
  }

  async function ensureCatalogStickerElement(page) {
    let element = getStickerElement(page.id);
    if (element) return element;
    await refreshStickerElement(page);
    element = getStickerElement(page.id);
    return element || null;
  }

  async function focusCatalogSticker(page) {
    let meta = page.getFlag(NS, FLAGS.page) || {};
    const placementMode = sanitizePlacementMode(meta.placementMode);
    if (meta.visible === false) {
      page = await updateSticker(page, { visible: true }) || page;
      meta = page.getFlag(NS, FLAGS.page) || meta;
    }

    if (placementMode === "canvas") {
      const placements = getCanvasPlacements(meta);
      const currentSceneId = canvas?.scene?.id;
      const targetSceneId = currentSceneId && placements[currentSceneId]
        ? currentSceneId
        : Object.keys(placements)[0];
      if (!targetSceneId) {
        ui.notifications?.warn?.(i18n("CATALOG.CANVAS_UNPLACED"));
        return false;
      }
      if (currentSceneId !== targetSceneId) {
        const scene = game.scenes?.get(targetSceneId);
        if (!scene) {
          ui.notifications?.warn?.(i18n("CATALOG.CANVAS_UNPLACED"));
          return false;
        }
        await scene.view();
        await waitForCanvasScene(targetSceneId);
      }

      if (!isStickerLevelVisible(meta)) {
        ui.notifications?.warn?.(i18n("CATALOG.NOT_ON_CURRENT_LEVEL"));
        return false;
      }
      await setStickersVisible(true, { animate: false });
      const element = await ensureCatalogStickerElement(page);
      if (!element) return false;
      await new Promise(resolve => window.requestAnimationFrame(resolve));

      const position = placements[targetSceneId];
      const scale = Number(canvas?.stage?.scale?.x) || 1;
      const focusWorkspace = getCatalogFocusWorkspace(element, position);
      await canvas?.animatePan?.({
        x: focusWorkspace?.x ?? position.x,
        y: focusWorkspace?.y ?? position.y,
        scale
      });
      scheduleCanvasStickerTransformRefresh();
      await new Promise(resolve => window.requestAnimationFrame(resolve));
      bringToFront(element);
      element.focus({ preventScroll: true });
      restartCatalogFocusAnimation(element);
      restartCatalogRowFocus(page.id);
      return true;
    }

    if (!isPageVisibleForCurrentScene(page)) {
      ui.notifications?.warn?.(i18n("CATALOG.NOT_ON_CURRENT_SCENE"));
      return false;
    }

    await setStickersVisible(true, { animate: false });
    const element = await ensureCatalogStickerElement(page);
    if (!element) return false;
    bringToFront(element);
    element.focus({ preventScroll: true });
    restartCatalogFocusAnimation(element);
    restartCatalogRowFocus(page.id);
    return true;
  }

  function clampCatalogPosition(windowElement, left, top) {
    const margin = 8;
    const rect = windowElement.getBoundingClientRect();
    return {
      left: Math.round(clamp(left, margin, Math.max(margin, window.innerWidth - rect.width - margin))),
      top: Math.round(clamp(top, margin, Math.max(margin, window.innerHeight - rect.height - margin)))
    };
  }

  function positionStickerCatalogWindow(overlay, left, top) {
    const windowElement = overlay?.querySelector?.(".threeo-sticker-catalog__window");
    if (!windowElement) return;
    overlay.classList.add("is-positioned");
    const position = clampCatalogPosition(windowElement, left, top);
    windowElement.style.left = `${position.left}px`;
    windowElement.style.top = `${position.top}px`;
    moduleState.catalog.windowPosition = position;
  }

  function bindStickerCatalogMovement(overlay) {
    const windowElement = overlay?.querySelector?.(".threeo-sticker-catalog__window");
    const header = overlay?.querySelector?.(".threeo-sticker-catalog__header");
    if (!windowElement || !header) return;

    if (moduleState.catalog.windowPosition) {
      positionStickerCatalogWindow(overlay, moduleState.catalog.windowPosition.left, moduleState.catalog.windowPosition.top);
    }

    header.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      if (event.target.closest("button, input, select, a")) return;
      event.preventDefault();
      header.setPointerCapture?.(event.pointerId);

      const rect = windowElement.getBoundingClientRect();
      const startX = event.clientX;
      const startY = event.clientY;
      positionStickerCatalogWindow(overlay, rect.left, rect.top);
      windowElement.classList.add("is-moving");

      const onMove = moveEvent => {
        positionStickerCatalogWindow(
          overlay,
          rect.left + moveEvent.clientX - startX,
          rect.top + moveEvent.clientY - startY
        );
      };

      const onEnd = endEvent => {
        header.releasePointerCapture?.(endEvent.pointerId);
        header.removeEventListener("pointermove", onMove);
        header.removeEventListener("pointerup", onEnd);
        header.removeEventListener("pointercancel", onEnd);
        windowElement.classList.remove("is-moving");
      };

      header.addEventListener("pointermove", onMove);
      header.addEventListener("pointerup", onEnd);
      header.addEventListener("pointercancel", onEnd);
    });
  }

  function openStickerCatalog() {
    if (!isGM()) return null;
    closeStickerCatalog();

    const overlay = document.createElement("section");
    overlay.id = CATALOG_ID;
    overlay.className = "threeo-sticker-catalog";
    overlay.innerHTML = `
      <div class="threeo-sticker-catalog__backdrop" data-action="close"></div>
      <div class="threeo-sticker-catalog__window" role="dialog" aria-modal="true" aria-labelledby="threeo-sticker-catalog-title">
        <header class="threeo-sticker-catalog__header">
          <div>
            <h2 id="threeo-sticker-catalog-title">${escapeHTML(i18n("CATALOG.TITLE"))}</h2>
            <span data-role="count"></span>
          </div>
          <div class="threeo-sticker-catalog__header-actions">
            <button type="button" class="threeo-sticker-catalog__create" data-action="create">
              <i class="fa-solid fa-plus" aria-hidden="true"></i>
              <span>${escapeHTML(i18n("CATALOG.CREATE"))}</span>
            </button>
            <button type="button" data-action="close" title="${escapeHTML(i18n("CATALOG.CLOSE"))}" aria-label="${escapeHTML(i18n("CATALOG.CLOSE"))}">
              <i class="fa-solid fa-xmark" aria-hidden="true"></i>
            </button>
          </div>
        </header>
        <div class="threeo-sticker-catalog__toolbar">
          <label class="threeo-sticker-catalog__search">
            <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
            <input type="search" data-role="search" placeholder="${escapeHTML(i18n("CATALOG.SEARCH"))}" autocomplete="off">
          </label>
          <div class="threeo-sticker-catalog__placement" role="group" aria-label="${escapeHTML(i18n("CATALOG.PLACEMENT_FILTER"))}">
            <button type="button" class="threeo-sticker-catalog__placement-button is-selected" data-role="placement-filter-button" data-value="all" title="${escapeHTML(i18n("CATALOG.PLACEMENT_ALL"))}" aria-label="${escapeHTML(i18n("CATALOG.PLACEMENT_ALL"))}" aria-pressed="true">
              <i class="fa-solid fa-layer-group" aria-hidden="true"></i>
            </button>
            <button type="button" class="threeo-sticker-catalog__placement-button" data-role="placement-filter-button" data-value="screen" title="${escapeHTML(i18n("CATALOG.PLACEMENT_SCREEN"))}" aria-label="${escapeHTML(i18n("CATALOG.PLACEMENT_SCREEN"))}" aria-pressed="false">
              <i class="fa-solid fa-note-sticky" aria-hidden="true"></i>
            </button>
            <button type="button" class="threeo-sticker-catalog__placement-button" data-role="placement-filter-button" data-value="canvas" title="${escapeHTML(i18n("CATALOG.PLACEMENT_CANVAS"))}" aria-label="${escapeHTML(i18n("CATALOG.PLACEMENT_CANVAS"))}" aria-pressed="false">
              <i class="fa-solid fa-thumbtack" aria-hidden="true"></i>
            </button>
          </div>
          <select data-role="filter" aria-label="${escapeHTML(i18n("CATALOG.FILTER"))}">
            <option value="all">${escapeHTML(i18n("CATALOG.FILTER_ALL"))}</option>
            <option value="current">${escapeHTML(i18n("CATALOG.FILTER_CURRENT"))}</option>
            <option value="global">${escapeHTML(i18n("CATALOG.FILTER_GLOBAL"))}</option>
            <option value="hidden">${escapeHTML(i18n("CATALOG.FILTER_HIDDEN"))}</option>
            <option value="collapsed">${escapeHTML(i18n("CATALOG.FILTER_COLLAPSED"))}</option>
            <option value="bound">${escapeHTML(i18n("CATALOG.FILTER_BOUND"))}</option>
          </select>
          <select data-role="label-filter" aria-label="${escapeHTML(i18n("CATALOG.LABEL_FILTER"))}">
            <option value="all">${escapeHTML(i18n("CATALOG.LABEL_ALL"))}</option>
            ${Object.keys(STICKER_LABEL_ICONS).map(label => `<option value="${label}">${escapeHTML(getStickerLabelName(label))}</option>`).join("")}
          </select>
          <select data-role="scene-filter" aria-label="${escapeHTML(i18n("CATALOG.SCENE_FILTER"))}">
            <option value="all">${escapeHTML(i18n("CATALOG.SCENE_ALL"))}</option>
            <option value="global">${escapeHTML(i18n("CATALOG.SCENE_GLOBAL"))}</option>
            ${[...(game.scenes || [])].sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), game.i18n?.lang || undefined)).map(scene => `<option value="${escapeHTML(scene.id)}">${escapeHTML(scene.name)}</option>`).join("")}
          </select>
        </div>
        <div class="threeo-sticker-catalog__list" data-role="list"></div>
      </div>
    `;
    document.body.append(overlay);
    renderStickerCatalogList(overlay);
    bindStickerCatalogMovement(overlay);

    const searchInput = overlay.querySelector('[data-role="search"]');
    const filterSelect = overlay.querySelector('[data-role="filter"]');
    const placementButtons = [...overlay.querySelectorAll('[data-role="placement-filter-button"]')];
    const labelSelect = overlay.querySelector('[data-role="label-filter"]');
    const sceneSelect = overlay.querySelector('[data-role="scene-filter"]');
    searchInput?.addEventListener("input", () => renderStickerCatalogList(overlay));
    filterSelect?.addEventListener("change", () => renderStickerCatalogList(overlay));
    for (const placementButton of placementButtons) {
      placementButton.addEventListener("click", () => {
        for (const button of placementButtons) {
          const selected = button === placementButton;
          button.classList.toggle("is-selected", selected);
          button.setAttribute("aria-pressed", selected ? "true" : "false");
        }
        renderStickerCatalogList(overlay);
      });
    }
    labelSelect?.addEventListener("change", () => renderStickerCatalogList(overlay));
    sceneSelect?.addEventListener("change", () => renderStickerCatalogList(overlay));
    overlay.addEventListener("click", event => {
      const action = event.target.closest("[data-action]")?.dataset?.action;
      if (action === "close") {
        closeStickerCatalog();
        return;
      }
      if (action === "create") {
        createStickerFromSceneControls()
          .then(() => refreshStickerCatalog())
          .catch(error => console.error(i18n("LOG.CREATE_FAILED"), error));
        return;
      }

      const row = event.target.closest(".threeo-sticker-catalog__row");
      if (!row) return;
      const page = resolveStickerPage(row.dataset.pageId);
      if (!page) return;
      if (action === "journal") {
        page.sheet?.render?.(true);
        return;
      }
      if (action === "place-canvas") {
        closeStickerCatalog();
        placeStickerOnCanvas(page).catch(error => {
          console.error(i18n("LOG.ACTION_FAILED"), error);
          ui.notifications?.error?.(i18n("ERRORS.ACTION_FAILED"));
        });
        return;
      }
      if (action === "tokens") {
        openStickerTokenDialog(page).catch(error => {
          console.error(i18n("LOG.TOKEN_DIALOG_FAILED"), error);
          ui.notifications?.error?.(i18n("ERRORS.TOKEN_BIND_FAILED"));
        });
        return;
      }
      if (action === "go-token") {
        goToLinkedToken(page).catch(error => {
          console.error(i18n("LOG.TOKEN_NAVIGATE_FAILED"), error);
          ui.notifications?.error?.(i18n("ERRORS.TOKEN_NAVIGATE_FAILED"));
        });
        return;
      }
      if (action === "share") {
        openStickerShareDialog(page).catch(error => {
          console.error(i18n("LOG.SHARE_UPDATE_FAILED"), error);
          ui.notifications?.error?.(i18n("ERRORS.SHARE_UPDATE_FAILED"));
        });
        return;
      }
      if (action === "scenes") {
        openStickerSceneDialog(page).catch(error => {
          console.error(i18n("LOG.SCENES_UPDATE_FAILED"), error);
          ui.notifications?.error?.(i18n("ERRORS.SCENES_UPDATE_FAILED"));
        });
        return;
      }
      focusCatalogSticker(page).catch(error => {
        console.error(i18n("LOG.CATALOG_FOCUS_FAILED"), error);
      });
    });
    overlay.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeStickerCatalog();
    });
    searchInput?.focus();
    return overlay;
  }

  return {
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
  };
}
