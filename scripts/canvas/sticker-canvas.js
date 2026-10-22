import {
  AUTO_LAYOUT_SCENE_NAV_HEIGHT,
  AUTO_LAYOUT_UI_GAP,
  CANVAS_LAYER_ID,
  CANVAS_SCALE_MAX,
  CANVAS_SCALE_MIN,
  CANVAS_STICKER_MAX_HEIGHT,
  CANVAS_STICKER_MAX_WIDTH,
  CANVAS_STICKER_SIZES,
  COLLAPSED_HEIGHT,
  DEFAULT_HEIGHT,
  EDGE_SNAP_DISTANCE,
  FLAGS,
  LAYER_ID,
  MIN_HEIGHT,
  MIN_HEIGHT_COMPACT,
  MIN_WIDTH,
  MIN_WIDTH_COMPACT,
  NS,
  SAFE_MARGIN,
  SETTINGS,
  STICKER_CLASS
} from "../core/constants.js";
import { moduleState } from "../core/state.js";
import {
  clamp,
  getCanvasSize,
  getCanvasSizes,
  getCanvasPlacements,
  getLayoutAnchorState,
  getStickerSceneIds,
  i18n,
  isGM,
  sanitizePlacementMode,
  sanitizeSceneIds
} from "../core/utils.js";
import { getWorldLayout, writeWorldLayout } from "../data/layout-store.js";

export function createStickerCanvasController({
  resolveStickerPage,
  updateSticker,
  refreshStickerElement,
  refreshStickerCatalog
}) {
  function getBaseWidth() {
    const configured = Number(game.settings.get(NS, SETTINGS.baseWidth));
    return clamp(configured || 220, 220, 500);
  }

  function getCanvasStickerSize() {
    const key = String(game.settings.get(NS, SETTINGS.canvasSize) || "normal");
    return CANVAS_STICKER_SIZES[key] || CANVAS_STICKER_SIZES.normal;
  }

  function getCanvasStickerSizeForMeta(meta, sceneId = canvas?.scene?.id) {
    return getCanvasSize(meta, sceneId) || getCanvasStickerSize();
  }

  function setCanvasStickerSizeDataset(element, meta, sceneId = canvas?.scene?.id) {
    if (!element) return getCanvasStickerSizeForMeta(meta, sceneId);
    const customSize = getCanvasSize(meta, sceneId);
    const size = customSize || getCanvasStickerSize();
    element.dataset.canvasWidth = String(size.width);
    element.dataset.canvasHeight = String(size.height);
    element.dataset.canvasSizeCustom = customSize ? "true" : "false";
    return size;
  }

  function getCanvasStickerElementSize(element) {
    if (element?.dataset?.canvasSizeCustom !== "true") {
      const configured = getCanvasStickerSize();
      if (element) {
        element.dataset.canvasWidth = String(configured.width);
        element.dataset.canvasHeight = String(configured.height);
      }
      return configured;
    }

    const width = Number(element?.dataset?.canvasWidth);
    const height = Number(element?.dataset?.canvasHeight);
    return {
      width: clamp(width, MIN_WIDTH, CANVAS_STICKER_MAX_WIDTH),
      height: clamp(height, MIN_HEIGHT, CANVAS_STICKER_MAX_HEIGHT)
    };
  }

  function getViewportLimits(width, height) {
    return {
      maxLeft: Math.max(SAFE_MARGIN, window.innerWidth - width - SAFE_MARGIN),
      maxTop: Math.max(SAFE_MARGIN, window.innerHeight - height - SAFE_MARGIN)
    };
  }

  function isVisibleInterfaceElement(element) {
    if (!(element instanceof HTMLElement)) return false;
    const style = window.getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 2 && rect.height > 2;
  }

  function getFirstVisibleInterfaceRect(selectors) {
    for (const selector of selectors) {
      const element = document.querySelector(selector);
      if (!isVisibleInterfaceElement(element)) continue;
      return element.getBoundingClientRect();
    }
    return null;
  }

  function unionInterfaceRects(rects) {
    const valid = rects.filter(rect => rect && rect.width > 2 && rect.height > 2);
    if (!valid.length) return null;
    return valid.reduce((result, rect) => ({
      left: Math.min(result.left, rect.left),
      top: Math.min(result.top, rect.top),
      right: Math.max(result.right, rect.right),
      bottom: Math.max(result.bottom, rect.bottom),
      width: Math.max(result.right, rect.right) - Math.min(result.left, rect.left),
      height: Math.max(result.bottom, rect.bottom) - Math.min(result.top, rect.top)
    }), {
      left: valid[0].left,
      top: valid[0].top,
      right: valid[0].right,
      bottom: valid[0].bottom,
      width: valid[0].width,
      height: valid[0].height
    });
  }

  function getSceneControlsInterfaceRect() {
    const applicationElement = globalThis.foundry?.ui?.controls?.element
      || globalThis.ui?.controls?.element
      || null;
    const candidates = [];

    if (isVisibleInterfaceElement(applicationElement)) {
      const rootRect = applicationElement.getBoundingClientRect();
      if (rootRect.width < window.innerWidth * 0.5 && rootRect.height < window.innerHeight * 0.98) {
        candidates.push(rootRect);
      }

      const childSelectors = [
        "button",
        "[data-control]",
        "[data-tool]",
        ".scene-control",
        ".control-tool",
        ".control-tools"
      ];
      for (const child of applicationElement.querySelectorAll(childSelectors.join(","))) {
        if (!isVisibleInterfaceElement(child)) continue;
        const rect = child.getBoundingClientRect();
        if (rect.left > window.innerWidth * 0.5) continue;
        candidates.push(rect);
      }
    }

    for (const selector of ["#scene-controls", "#controls", "#ui-left #controls"]) {
      const element = document.querySelector(selector);
      if (!isVisibleInterfaceElement(element)) continue;
      const rect = element.getBoundingClientRect();
      if (rect.left <= window.innerWidth * 0.5) candidates.push(rect);
    }

    return unionInterfaceRects(candidates);
  }

  function getSceneNavigationInterfaceRect() {
    const applicationElement = globalThis.foundry?.ui?.nav?.element
      || globalThis.ui?.nav?.element
      || null;

    if (isVisibleInterfaceElement(applicationElement)) {
      return applicationElement.getBoundingClientRect();
    }

    return getFirstVisibleInterfaceRect([
      "#scene-navigation",
      ".scene-navigation",
      "#navigation",
      "#ui-top #navigation",
      "nav[aria-label*=\"Scene\"]",
      "nav[aria-label*=\"Сцен\"]"
    ]);
  }

  function getAutomaticLayoutWorkspace() {
    const workspace = {
      left: SAFE_MARGIN,
      top: SAFE_MARGIN,
      right: window.innerWidth - SAFE_MARGIN,
      bottom: window.innerHeight - SAFE_MARGIN
    };

    // Horizontally reserve only the standard tool buttons on the left.
    const controlsRect = getSceneControlsInterfaceRect();
    if (controlsRect && controlsRect.left < window.innerWidth * 0.45 && controlsRect.right < window.innerWidth * 0.6) {
      workspace.left = Math.max(workspace.left, Math.ceil(controlsRect.right + AUTO_LAYOUT_UI_GAP));
    }

    // The scene selector occupies only a short strip at the top. Do not use
    // its full width or the expanded scene list when calculating placement.
    const navigationRect = getSceneNavigationInterfaceRect();
    const navigationTop = navigationRect
      ? clamp(navigationRect.top, SAFE_MARGIN, SAFE_MARGIN + 64)
      : SAFE_MARGIN;
    const navigationBottom = navigationRect
      ? Math.min(navigationRect.bottom, navigationTop + AUTO_LAYOUT_SCENE_NAV_HEIGHT)
      : navigationTop + AUTO_LAYOUT_SCENE_NAV_HEIGHT;
    workspace.top = Math.max(
      workspace.top,
      Math.ceil(navigationBottom + AUTO_LAYOUT_UI_GAP)
    );

    const sidebarRect = getFirstVisibleInterfaceRect(["#sidebar", "#ui-right #sidebar"]);
    if (sidebarRect && sidebarRect.right >= window.innerWidth - SAFE_MARGIN - 64 && sidebarRect.left > window.innerWidth * 0.35) {
      workspace.right = Math.min(workspace.right, Math.floor(sidebarRect.left - AUTO_LAYOUT_UI_GAP));
    }

    const hotbarRect = getFirstVisibleInterfaceRect(["#hotbar"]);
    if (hotbarRect && hotbarRect.bottom >= window.innerHeight - SAFE_MARGIN - 48) {
      workspace.bottom = Math.min(workspace.bottom, Math.floor(hotbarRect.top - AUTO_LAYOUT_UI_GAP));
    }

    const minimumWidth = Math.min(MIN_WIDTH_COMPACT, Math.max(1, window.innerWidth - SAFE_MARGIN * 2));
    const minimumHeight = Math.min(COLLAPSED_HEIGHT, Math.max(1, window.innerHeight - SAFE_MARGIN * 2));
    if (workspace.right - workspace.left < minimumWidth) {
      workspace.left = SAFE_MARGIN;
      workspace.right = window.innerWidth - SAFE_MARGIN;
    }
    if (workspace.bottom - workspace.top < minimumHeight) {
      workspace.top = SAFE_MARGIN;
      workspace.bottom = window.innerHeight - SAFE_MARGIN;
    }

    workspace.width = Math.max(1, workspace.right - workspace.left);
    workspace.height = Math.max(1, workspace.bottom - workspace.top);
    return workspace;
  }

  function adjustAutomaticPlacementForSceneNavigation(placement) {
    // The scene selector is accounted for by workspace.top. It must never
    // shift stickers horizontally, even when its dropdown is open.
    return placement;
  }

  function getWorkspaceLimits(workspace, width, height) {
    return {
      maxLeft: Math.max(workspace.left, workspace.right - width),
      maxTop: Math.max(workspace.top, workspace.bottom - height)
    };
  }

  function normalizeLayout(
    left,
    top,
    width,
    displayHeight,
    storedHeight = displayHeight,
    anchorState = displayHeight <= COLLAPSED_HEIGHT ? "collapsed" : "expanded"
  ) {
    const normalizedAnchorState = anchorState === "collapsed" ? "collapsed" : "expanded";
    const anchorHeight = normalizedAnchorState === "collapsed"
      ? COLLAPSED_HEIGHT
      : storedHeight;
    const limits = getViewportLimits(width, anchorHeight);
    const availableX = Math.max(1, limits.maxLeft - SAFE_MARGIN);
    const availableY = Math.max(1, limits.maxTop - SAFE_MARGIN);

    return {
      x: clamp((left - SAFE_MARGIN) / availableX, 0, 1),
      y: clamp((top - SAFE_MARGIN) / availableY, 0, 1),
      width: Math.round(width),
      height: Math.round(storedHeight),
      collapsed: false,
      anchorState: normalizedAnchorState
    };
  }

  function denormalizeLayout(layout) {
    const viewportWidth = Math.max(1, window.innerWidth - (SAFE_MARGIN * 2));
    const viewportHeight = Math.max(1, window.innerHeight - (SAFE_MARGIN * 2));
    const width = clamp(
      Number(layout?.width) || getBaseWidth(),
      Math.min(MIN_WIDTH_COMPACT, viewportWidth),
      viewportWidth
    );
    const height = clamp(
      Number(layout?.height) || DEFAULT_HEIGHT,
      Math.min(MIN_HEIGHT_COMPACT, viewportHeight),
      viewportHeight
    );
    const collapsed = layout?.collapsed === true;
    const displayHeight = collapsed
      ? Math.min(COLLAPSED_HEIGHT, viewportHeight)
      : height;
    const anchorState = getLayoutAnchorState(layout);
    const anchorHeight = anchorState === "collapsed"
      ? Math.min(COLLAPSED_HEIGHT, viewportHeight)
      : height;
    const anchorLimits = getViewportLimits(width, anchorHeight);
    const anchorAvailableX = Math.max(1, anchorLimits.maxLeft - SAFE_MARGIN);
    const anchorAvailableY = Math.max(1, anchorLimits.maxTop - SAFE_MARGIN);
    const anchorLeft = SAFE_MARGIN + clamp(Number(layout?.x) || 0, 0, 1) * anchorAvailableX;
    const anchorTop = SAFE_MARGIN + clamp(Number(layout?.y) || 0, 0, 1) * anchorAvailableY;
    const displayLimits = getViewportLimits(width, displayHeight);

    return {
      left: Math.round(clamp(anchorLeft, SAFE_MARGIN, displayLimits.maxLeft)),
      top: Math.round(clamp(anchorTop, SAFE_MARGIN, displayLimits.maxTop)),
      width: Math.round(width),
      height: Math.round(height),
      displayHeight: Math.round(displayHeight),
      anchorState
    };
  }

  function createDefaultLayout(index) {
    const viewportWidth = Math.max(1, window.innerWidth - (SAFE_MARGIN * 2));
    const viewportHeight = Math.max(1, window.innerHeight - (SAFE_MARGIN * 2));
    const width = clamp(getBaseWidth(), Math.min(MIN_WIDTH_COMPACT, viewportWidth), viewportWidth);
    const height = clamp(DEFAULT_HEIGHT, Math.min(MIN_HEIGHT, viewportHeight), viewportHeight);
    const gap = 18;
    const columns = Math.max(1, Math.floor((viewportWidth + gap) / (width + gap)));
    const column = index % columns;
    const row = Math.floor(index / columns);
    const left = SAFE_MARGIN + column * (width + gap);
    const top = SAFE_MARGIN + row * (height + gap);
    const limits = getViewportLimits(width, height);

    return normalizeLayout(
      clamp(left, SAFE_MARGIN, limits.maxLeft),
      clamp(top, SAFE_MARGIN, limits.maxTop),
      width,
      height
    );
  }

  function createCenteredLayout({ width = null, height = null } = {}) {
    const base = denormalizeLayout(createDefaultLayout(0));
    const viewportWidth = Math.max(1, window.innerWidth - (SAFE_MARGIN * 2));
    const viewportHeight = Math.max(1, window.innerHeight - (SAFE_MARGIN * 2));
    const resolvedWidth = clamp(
      Number(width) || base.width,
      Math.min(MIN_WIDTH_COMPACT, viewportWidth),
      viewportWidth
    );
    const resolvedHeight = clamp(
      Number(height) || base.height,
      Math.min(MIN_HEIGHT_COMPACT, viewportHeight),
      viewportHeight
    );
    const workspace = getAutomaticLayoutWorkspace();
    const limits = getWorkspaceLimits(workspace, resolvedWidth, resolvedHeight);
    let placement = {
      left: clamp(
        workspace.left + ((workspace.width - resolvedWidth) / 2),
        workspace.left,
        limits.maxLeft
      ),
      top: clamp(
        workspace.top + ((workspace.height - resolvedHeight) / 2),
        workspace.top,
        limits.maxTop
      )
    };
    placement = adjustAutomaticPlacementForSceneNavigation(
      placement,
      resolvedWidth,
      resolvedHeight,
      workspace
    );

    return normalizeLayout(
      placement.left,
      placement.top,
      resolvedWidth,
      resolvedHeight
    );
  }

  function createLayoutAtClientPoint({ position = null, width = null, height = null } = {}) {
    const clientX = Number(position?.x);
    const clientY = Number(position?.y);
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) {
      return createCenteredLayout({ width, height });
    }

    const base = denormalizeLayout(createDefaultLayout(0));
    const viewportWidth = Math.max(1, window.innerWidth - (SAFE_MARGIN * 2));
    const viewportHeight = Math.max(1, window.innerHeight - (SAFE_MARGIN * 2));
    const resolvedWidth = clamp(
      Number(width) || base.width,
      Math.min(MIN_WIDTH_COMPACT, viewportWidth),
      viewportWidth
    );
    const resolvedHeight = clamp(
      Number(height) || base.height,
      Math.min(MIN_HEIGHT_COMPACT, viewportHeight),
      viewportHeight
    );
    const workspace = getAutomaticLayoutWorkspace();
    const limits = getWorkspaceLimits(workspace, resolvedWidth, resolvedHeight);
    let placement = {
      left: clamp(clientX - (resolvedWidth / 2), workspace.left, limits.maxLeft),
      top: clamp(clientY - 24, workspace.top, limits.maxTop)
    };
    placement = adjustAutomaticPlacementForSceneNavigation(
      placement,
      resolvedWidth,
      resolvedHeight,
      workspace
    );

    return normalizeLayout(
      placement.left,
      placement.top,
      resolvedWidth,
      resolvedHeight
    );
  }

  function ensureLayer() {
    if (!isGM()) return null;

    let layer = document.getElementById(LAYER_ID);
    if (layer) return layer;

    layer = document.createElement("section");
    layer.id = LAYER_ID;
    layer.className = "threeo-stickers-layer";
    layer.setAttribute("aria-label", i18n("ARIA.LAYER"));
    document.body.append(layer);
    return layer;
  }

  function ensureCanvasLayer() {
    if (!isGM()) return null;

    let layer = document.getElementById(CANVAS_LAYER_ID);
    if (layer) return layer;

    layer = document.createElement("section");
    layer.id = CANVAS_LAYER_ID;
    layer.className = "threeo-stickers-layer threeo-stickers-layer--canvas";
    layer.setAttribute("aria-label", i18n("ARIA.CANVAS_LAYER"));
    document.body.append(layer);
    return layer;
  }

  function getCanvasViewElement() {
    return canvas?.app?.view
      || canvas?.app?.canvas
      || document.querySelector("#board canvas")
      || document.getElementById("board")
      || null;
  }

  function canvasPointToClient(position) {
    const x = Number(position?.x);
    const y = Number(position?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (typeof canvas?.clientCoordinatesFromCanvas === "function") {
      const point = canvas.clientCoordinatesFromCanvas({ x, y });
      if (Number.isFinite(point?.x) && Number.isFinite(point?.y)) return { x: point.x, y: point.y };
    }
    const transform = canvas?.stage?.worldTransform;
    if (!transform?.apply) return null;
    const Point = globalThis.PIXI?.Point;
    const point = transform.apply(Point ? new Point(x, y) : { x, y });
    const rect = getCanvasViewElement()?.getBoundingClientRect?.() || { left: 0, top: 0 };
    return { x: point.x + rect.left, y: point.y + rect.top };
  }

  function clientPointToCanvas(position) {
    const x = Number(position?.x);
    const y = Number(position?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (typeof canvas?.canvasCoordinatesFromClient === "function") {
      const point = canvas.canvasCoordinatesFromClient({ x, y });
      if (Number.isFinite(point?.x) && Number.isFinite(point?.y)) return { x: point.x, y: point.y };
    }
    const transform = canvas?.stage?.worldTransform;
    if (!transform?.applyInverse) return null;
    const rect = getCanvasViewElement()?.getBoundingClientRect?.() || { left: 0, top: 0 };
    const Point = globalThis.PIXI?.Point;
    const point = transform.applyInverse(Point ? new Point(x - rect.left, y - rect.top) : { x: x - rect.left, y: y - rect.top });
    return { x: point.x, y: point.y };
  }

  function isCanvasGridless() {
    const gridType = Number(canvas?.scene?.grid?.type);
    const gridlessType = Number(globalThis.CONST?.GRID_TYPES?.GRIDLESS ?? 0);
    return !Number.isFinite(gridType) || gridType === gridlessType;
  }

  function snapCanvasStickerPoint(position, { free = false } = {}) {
    const point = {
      x: Number(position?.x),
      y: Number(position?.y)
    };
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || free || isCanvasGridless()) return point;

    const grid = canvas?.grid;
    try {
      const offset = grid?.getOffset?.(point);
      const center = offset ? grid?.getCenterPoint?.(offset) : null;
      if (Number.isFinite(center?.x) && Number.isFinite(center?.y)) {
        return { x: center.x, y: center.y };
      }
    } catch (_error) {
      // Try the direct snapping helper next.
    }

    try {
      const snapped = grid?.getSnappedPoint?.(point);
      if (Number.isFinite(snapped?.x) && Number.isFinite(snapped?.y)) {
        return { x: snapped.x, y: snapped.y };
      }
    } catch (_error) {
      // Fall through to the generic grid-size calculation.
    }

    const size = Number(grid?.size) || Number(canvas?.scene?.grid?.size);
    if (!Number.isFinite(size) || size <= 0) return point;
    const dimensions = canvas?.dimensions || canvas?.scene?.dimensions || {};
    const originX = Number(dimensions.sceneX) || 0;
    const originY = Number(dimensions.sceneY) || 0;
    return {
      x: originX + (Math.floor((point.x - originX) / size) + 0.5) * size,
      y: originY + (Math.floor((point.y - originY) / size) + 0.5) * size
    };
  }

  function getCanvasStickerScale() {
    const raw = Math.abs(Number(canvas?.stage?.scale?.x) || Number(canvas?.stage?.worldTransform?.a) || 1);
    const configured = Number(game?.settings?.get?.(NS, SETTINGS.canvasScale));
    const multiplier = Number.isFinite(configured) && configured > 0 ? clamp(configured, 0.2, 5) : 1;
    return clamp(raw, CANVAS_SCALE_MIN, CANVAS_SCALE_MAX) * multiplier;
  }

  function applyCanvasStickerTransform(element) {
    if (!element?.classList?.contains("is-canvas-anchored")) return;
    const x = Number(element.dataset.canvasX);
    const y = Number(element.dataset.canvasY);
    const client = canvasPointToClient({ x, y });
    if (!client) {
      element.hidden = true;
      return;
    }
    const size = getCanvasStickerElementSize(element);
    const scale = getCanvasStickerScale();
    element.hidden = false;
    element.style.width = `${size.width}px`;
    element.style.height = `${size.height}px`;
    element.dataset.expandedHeight = String(size.height);
    element.style.left = `${Math.round(client.x - ((size.width * scale) / 2))}px`;
    element.style.top = `${Math.round(client.y - (16 * scale))}px`;
    element.style.transform = `scale(${scale})`;
  }

  function refreshCanvasStickerTransforms() {
    const layer = document.getElementById(CANVAS_LAYER_ID);
    if (!layer) return;
    for (const element of layer.querySelectorAll(`.${STICKER_CLASS}.is-canvas-anchored`)) {
      applyCanvasStickerTransform(element);
    }
  }

  function scheduleCanvasStickerTransformRefresh() {
    window.cancelAnimationFrame(moduleState.canvas.transformFrame);
    moduleState.canvas.transformFrame = window.requestAnimationFrame(() => {
      moduleState.canvas.transformFrame = 0;
      refreshCanvasStickerTransforms();
    });
  }

  function cancelCanvasStickerPlacement() {
    moduleState.canvas.activePlacementCleanup?.();
    moduleState.canvas.activePlacementCleanup = null;
  }

  function isCanvasPointerTarget(event) {
    const view = getCanvasViewElement();
    if (!view || !(event?.target instanceof Element)) return false;
    return event.target === view || view.contains?.(event.target) || !!event.target.closest?.("#board");
  }

  function requestCanvasStickerPlacement(page) {
    cancelCanvasStickerPlacement();
    const sceneId = canvas?.scene?.id;
    if (!sceneId) {
      ui.notifications?.warn?.(i18n("ERRORS.CANVAS_SCENE_REQUIRED"));
      return Promise.resolve(null);
    }

    ui.notifications?.info?.(i18n("NOTIFICATIONS.CANVAS_PLACE_PROMPT"));
    document.body.classList.add("threeo-canvas-sticker-placement");

    return new Promise(resolve => {
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        document.removeEventListener("pointerdown", onPointerDown, true);
        document.removeEventListener("keydown", onKeyDown, true);
        document.body.classList.remove("threeo-canvas-sticker-placement");
        if (moduleState.canvas.activePlacementCleanup === cleanup) moduleState.canvas.activePlacementCleanup = null;
        resolve(value);
      };
      const cleanup = () => finish(null);
      const onKeyDown = event => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        finish(null);
      };
      const onPointerDown = event => {
        if (event.button !== 0 || !isCanvasPointerTarget(event)) return;
        const position = clientPointToCanvas({ x: event.clientX, y: event.clientY });
        if (!position) return;
        const snapped = snapCanvasStickerPoint(position, { free: event.shiftKey });
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        finish({ sceneId, x: snapped.x, y: snapped.y });
      };
      moduleState.canvas.activePlacementCleanup = cleanup;
      document.addEventListener("pointerdown", onPointerDown, true);
      document.addEventListener("keydown", onKeyDown, true);
    });
  }

  async function placeStickerOnCanvas(pageOrId) {
    const page = resolveStickerPage(pageOrId);
    if (!page) return null;
    const placement = await requestCanvasStickerPlacement(page);
    if (!placement) return null;
    const meta = page.getFlag(NS, FLAGS.page) || {};
    const canvasPlacements = {
      ...getCanvasPlacements(meta),
      [placement.sceneId]: { x: placement.x, y: placement.y }
    };
    const placementSceneIds = sanitizeSceneIds([
      ...getStickerSceneIds(meta),
      ...Object.keys(canvasPlacements),
      placement.sceneId
    ]);
    clearStickerSelection();
    moduleState.editor.locallyUpdatingPageIds.add(page.id);
    try {
      const updated = await updateSticker(page, {
        placementMode: "canvas",
        canvasPlacements,
        scope: "scene",
        sceneIds: placementSceneIds,
        sceneId: placementSceneIds[0] || placement.sceneId
      });
      await refreshStickerElement(updated, { animate: true });
      ui.notifications?.info?.(i18n("NOTIFICATIONS.CANVAS_PLACED"));
      return updated;
    } finally {
      moduleState.editor.locallyUpdatingPageIds.delete(page.id);
    }
  }

  async function returnStickerToScreen(pageOrId) {
    const page = resolveStickerPage(pageOrId);
    if (!page) return null;
    cancelCanvasStickerPlacement();
    clearStickerSelection();
    moduleState.editor.locallyUpdatingPageIds.add(page.id);
    try {
      const updated = await updateSticker(page, { placementMode: "screen" });
      await refreshStickerElement(updated, { animate: true });
      ui.notifications?.info?.(i18n("NOTIFICATIONS.RETURNED_TO_SCREEN"));
      return updated;
    } finally {
      moduleState.editor.locallyUpdatingPageIds.delete(page.id);
    }
  }

  function prepareStickerEntrance(element, delay = 0) {
    if (!element) return;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
    if (reducedMotion) return;

    const safeDelay = Math.max(0, Number(delay) || 0);
    element.style.setProperty("--threeo-sticker-enter-delay", `${safeDelay}ms`);
    element.classList.add("is-entering");

    const cleanup = () => {
      element.classList.remove("is-entering");
      element.style.removeProperty("--threeo-sticker-enter-delay");
    };

    element.addEventListener("animationend", cleanup, { once: true });
    window.setTimeout(cleanup, safeDelay + 600);
  }

  function consumeSceneEntranceAnimation() {
    const sceneId = canvas?.scene?.id ?? null;
    if (!sceneId || sceneId === moduleState.canvas.lastAnimatedSceneId) return false;
    moduleState.canvas.lastAnimatedSceneId = sceneId;
    return true;
  }

  function applyLayoutToElement(element, layout) {
    const rect = denormalizeLayout(layout);
    element.style.left = `${rect.left}px`;
    element.style.top = `${rect.top}px`;
    element.style.width = `${rect.width}px`;
    element.style.height = `${rect.height}px`;
    element.dataset.expandedHeight = String(rect.height);
    element.classList.toggle("is-collapsed", layout?.collapsed === true);
  }

  function getElementRect(element) {
    return {
      left: parseFloat(element.style.left) || element.offsetLeft || SAFE_MARGIN,
      top: parseFloat(element.style.top) || element.offsetTop || SAFE_MARGIN,
      width: element.offsetWidth,
      height: element.offsetHeight
    };
  }

  function serializeElementLayout(element, previous = {}) {
    const rect = getElementRect(element);
    const collapsed = element.classList.contains("is-collapsed");
    const expandedHeight = collapsed
      ? (Number(element.dataset.expandedHeight) || Number(previous.height) || DEFAULT_HEIGHT)
      : rect.height;
    const saved = normalizeLayout(
      rect.left,
      rect.top,
      rect.width,
      rect.height,
      expandedHeight,
      collapsed ? "collapsed" : "expanded"
    );
    saved.collapsed = collapsed;
    return saved;
  }

  async function saveElementLayouts(elements) {
    const unique = [...new Map(
      (elements || [])
        .filter(element => element?.dataset?.pageId)
        .map(element => [element.dataset.pageId, element])
    ).values()];
    if (!unique.length) return;

    const worldLayout = getWorldLayout();
    for (const element of unique) {
      const pageId = element.dataset.pageId;
      worldLayout[pageId] = serializeElementLayout(element, worldLayout[pageId] || {});
    }
    await writeWorldLayout(worldLayout);
    refreshStickerCatalog();
  }

  async function saveElementLayout(element) {
    return saveElementLayouts([element]);
  }

  function serializeElementSizePreservingAnchor(element, previous = {}) {
    if (!previous || typeof previous !== "object" || !Object.keys(previous).length) {
      return serializeElementLayout(element, previous);
    }

    const rect = getElementRect(element);
    const collapsed = element.classList.contains("is-collapsed");
    const expandedHeight = collapsed
      ? (Number(element.dataset.expandedHeight) || Number(previous.height) || DEFAULT_HEIGHT)
      : rect.height;
    const anchorState = getLayoutAnchorState(previous);
    const anchorRect = denormalizeLayout({
      ...previous,
      collapsed: anchorState === "collapsed"
    });
    const saved = normalizeLayout(
      anchorRect.left,
      anchorRect.top,
      rect.width,
      anchorState === "collapsed" ? COLLAPSED_HEIGHT : expandedHeight,
      expandedHeight,
      anchorState
    );
    saved.collapsed = collapsed;
    return saved;
  }

  async function saveElementSize(element) {
    const pageId = element?.dataset?.pageId;
    if (!pageId) return;
    const worldLayout = getWorldLayout();
    worldLayout[pageId] = serializeElementSizePreservingAnchor(
      element,
      worldLayout[pageId] || {}
    );
    await writeWorldLayout(worldLayout);
    applyLayoutToElement(element, worldLayout[pageId]);
    refreshStickerCatalog();
  }

  function getMovementDimensions(element) {
    return getElementRect(element);
  }

  function getLayerStickerElements() {
    const layer = document.getElementById(LAYER_ID);
    return layer ? Array.from(layer.querySelectorAll(`.${STICKER_CLASS}`)) : [];
  }

  function getAllStickerElements() {
    return [LAYER_ID, CANVAS_LAYER_ID].flatMap(layerId => {
      const layer = document.getElementById(layerId);
      return layer ? Array.from(layer.querySelectorAll(`.${STICKER_CLASS}`)) : [];
    });
  }

  function setStickerSelected(element, selected) {
    const pageId = element?.dataset?.pageId;
    if (!pageId) return false;
    if (selected) moduleState.selection.ids.add(pageId);
    else moduleState.selection.ids.delete(pageId);
    element.classList.toggle("is-selected", selected);
    element.setAttribute("aria-selected", selected ? "true" : "false");
    return selected;
  }

  function clearStickerSelection() {
    moduleState.selection.ids.clear();
    for (const element of getAllStickerElements()) {
      element.classList.remove("is-selected");
      element.setAttribute("aria-selected", "false");
    }
  }

  function toggleStickerSelection(element) {
    return setStickerSelected(element, !moduleState.selection.ids.has(element?.dataset?.pageId));
  }

  function getSelectedStickerElements({ movableOnly = false, placementMode = null } = {}) {
    const normalizedMode = placementMode ? sanitizePlacementMode(placementMode) : null;
    return getAllStickerElements().filter(element => {
      if (!moduleState.selection.ids.has(element.dataset.pageId)) return false;
      if (normalizedMode && sanitizePlacementMode(element.dataset.placementMode) !== normalizedMode) return false;
      if (movableOnly && element.classList.contains("is-locked")) return false;
      return true;
    });
  }

  function prepareStickerSelectionMode(element) {
    const placementMode = sanitizePlacementMode(element?.dataset?.placementMode);
    const hasOtherMode = getSelectedStickerElements().some(selected => (
      sanitizePlacementMode(selected.dataset.placementMode) !== placementMode
    ));
    if (hasOtherMode) clearStickerSelection();
    return placementMode;
  }

  function getGroupBounds(entries) {
    return entries.reduce((bounds, entry) => ({
      left: Math.min(bounds.left, entry.rect.left),
      top: Math.min(bounds.top, entry.rect.top),
      right: Math.max(bounds.right, entry.rect.left + entry.rect.width),
      bottom: Math.max(bounds.bottom, entry.rect.top + entry.rect.height)
    }), {
      left: Number.POSITIVE_INFINITY,
      top: Number.POSITIVE_INFINITY,
      right: Number.NEGATIVE_INFINITY,
      bottom: Number.NEGATIVE_INFINITY
    });
  }

  function clampAndSnapMovement(bounds, deltaX, deltaY) {
    const minDeltaX = SAFE_MARGIN - bounds.left;
    const maxDeltaX = window.innerWidth - SAFE_MARGIN - bounds.right;
    const minDeltaY = SAFE_MARGIN - bounds.top;
    const maxDeltaY = window.innerHeight - SAFE_MARGIN - bounds.bottom;
    let dx = clamp(deltaX, minDeltaX, maxDeltaX);
    let dy = clamp(deltaY, minDeltaY, maxDeltaY);

    const left = bounds.left + dx;
    const right = bounds.right + dx;
    const top = bounds.top + dy;
    const bottom = bounds.bottom + dy;
    const viewportRight = window.innerWidth - SAFE_MARGIN;
    const viewportBottom = window.innerHeight - SAFE_MARGIN;

    if (Math.abs(left - SAFE_MARGIN) <= EDGE_SNAP_DISTANCE) dx += SAFE_MARGIN - left;
    else if (Math.abs(right - viewportRight) <= EDGE_SNAP_DISTANCE) dx += viewportRight - right;

    if (Math.abs(top - SAFE_MARGIN) <= EDGE_SNAP_DISTANCE) dy += SAFE_MARGIN - top;
    else if (Math.abs(bottom - viewportBottom) <= EDGE_SNAP_DISTANCE) dy += viewportBottom - bottom;

    return {
      dx: clamp(dx, minDeltaX, maxDeltaX),
      dy: clamp(dy, minDeltaY, maxDeltaY)
    };
  }

  function bringToFront(element) {
    moduleState.ui.topZIndex += 1;
    element.style.zIndex = String(moduleState.ui.topZIndex);
  }

  function bindMove(element, handle) {
    handle.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      if (event.target.closest("a, button, input, select, textarea, [contenteditable=\"true\"]")) return;

      if (event.shiftKey) {
        event.preventDefault();
        event.stopPropagation();
        prepareStickerSelectionMode(element);
        toggleStickerSelection(element);
        bringToFront(element);
        return;
      }

      if (element.classList.contains("is-locked")) return;
      if (moduleState.selection.ids.size && !moduleState.selection.ids.has(element.dataset.pageId)) {
        clearStickerSelection();
      }

      event.preventDefault();
      bringToFront(element);
      handle.setPointerCapture?.(event.pointerId);

      const participants = moduleState.selection.ids.has(element.dataset.pageId)
        ? getSelectedStickerElements({ movableOnly: true, placementMode: "screen" })
        : [element];
      const movable = participants.length ? participants : [element];
      const entries = movable.map(item => ({ element: item, rect: getMovementDimensions(item) }));
      const bounds = getGroupBounds(entries);
      const startX = event.clientX;
      const startY = event.clientY;
      let didMove = false;

      for (const entry of entries) {
        bringToFront(entry.element);
        entry.element.classList.add("is-moving");
      }
      document.body.classList.add("threeo-sticker-interacting");
      if (entries.length > 1) document.body.classList.add("threeo-sticker-group-moving");

      const onMove = moveEvent => {
        const rawDeltaX = moveEvent.clientX - startX;
        const rawDeltaY = moveEvent.clientY - startY;
        if (Math.abs(rawDeltaX) >= 2 || Math.abs(rawDeltaY) >= 2) didMove = true;
        const movement = clampAndSnapMovement(bounds, rawDeltaX, rawDeltaY);

        for (const entry of entries) {
          entry.element.style.left = `${Math.round(entry.rect.left + movement.dx)}px`;
          entry.element.style.top = `${Math.round(entry.rect.top + movement.dy)}px`;
        }
      };

      const onEnd = async endEvent => {
        handle.releasePointerCapture?.(endEvent.pointerId);
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onEnd);
        handle.removeEventListener("pointercancel", onEnd);
        for (const entry of entries) entry.element.classList.remove("is-moving");
        document.body.classList.remove("threeo-sticker-interacting", "threeo-sticker-group-moving");

        if (!didMove) return;
        try {
          await saveElementLayouts(entries.map(entry => entry.element));
        } catch (error) {
          console.error(i18n(entries.length > 1 ? "LOG.SAVE_GROUP_FAILED" : "LOG.SAVE_POSITION_FAILED"), error);
        }
      };

      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onEnd);
      handle.addEventListener("pointercancel", onEnd);
    });
  }

  function bindCanvasMove(element, handle, page) {
    handle.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      if (event.target.closest("a, button, input, select, textarea, [contenteditable=\"true\"]")) return;

      const shiftSelectionIntent = event.shiftKey;
      if (element.classList.contains("is-locked")) {
        if (shiftSelectionIntent) {
          event.preventDefault();
          event.stopPropagation();
          prepareStickerSelectionMode(element);
          toggleStickerSelection(element);
          bringToFront(element);
        }
        return;
      }
      if (!shiftSelectionIntent && moduleState.selection.ids.size && !moduleState.selection.ids.has(element.dataset.pageId)) {
        clearStickerSelection();
      }

      const sceneId = canvas?.scene?.id;
      const startPointer = clientPointToCanvas({ x: event.clientX, y: event.clientY });
      if (!sceneId || !startPointer) return;

      const participants = moduleState.selection.ids.has(element.dataset.pageId)
        ? getSelectedStickerElements({ movableOnly: true, placementMode: "canvas" })
        : [element];
      const movable = participants.length ? participants : [element];
      const entries = movable.map(item => {
        const itemPage = resolveStickerPage(item.dataset.pageId);
        const startCanvas = {
          x: Number(item.dataset.canvasX),
          y: Number(item.dataset.canvasY)
        };
        if (!itemPage || !Number.isFinite(startCanvas.x) || !Number.isFinite(startCanvas.y)) return null;
        return { element: item, page: itemPage, startCanvas, latest: startCanvas };
      }).filter(Boolean);
      const primary = entries.find(entry => entry.element === element) || entries[0];
      if (!primary) return;

      event.preventDefault();
      event.stopPropagation();
      handle.setPointerCapture?.(event.pointerId);
      let didMove = false;

      for (const entry of entries) {
        bringToFront(entry.element);
        entry.element.classList.add("is-moving");
      }
      document.body.classList.add("threeo-sticker-interacting");
      if (entries.length > 1) document.body.classList.add("threeo-sticker-group-moving");

      const onMove = moveEvent => {
        const pointer = clientPointToCanvas({ x: moveEvent.clientX, y: moveEvent.clientY });
        if (!pointer) return;
        const rawDelta = {
          x: pointer.x - startPointer.x,
          y: pointer.y - startPointer.y
        };
        if (Math.abs(moveEvent.clientX - event.clientX) >= 2 || Math.abs(moveEvent.clientY - event.clientY) >= 2) {
          didMove = true;
        }

        const primaryTarget = snapCanvasStickerPoint({
          x: primary.startCanvas.x + rawDelta.x,
          y: primary.startCanvas.y + rawDelta.y
        }, { free: moveEvent.shiftKey });
        const appliedDelta = {
          x: primaryTarget.x - primary.startCanvas.x,
          y: primaryTarget.y - primary.startCanvas.y
        };

        for (const entry of entries) {
          const position = {
            x: entry.startCanvas.x + appliedDelta.x,
            y: entry.startCanvas.y + appliedDelta.y
          };
          entry.latest = position;
          entry.element.dataset.canvasX = String(position.x);
          entry.element.dataset.canvasY = String(position.y);
          applyCanvasStickerTransform(entry.element);
        }
      };

      const onEnd = async endEvent => {
        handle.releasePointerCapture?.(endEvent.pointerId);
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onEnd);
        handle.removeEventListener("pointercancel", onEnd);
        for (const entry of entries) entry.element.classList.remove("is-moving");
        document.body.classList.remove("threeo-sticker-interacting", "threeo-sticker-group-moving");
        if (!didMove) {
          if (shiftSelectionIntent) {
            prepareStickerSelectionMode(element);
            toggleStickerSelection(element);
            bringToFront(element);
          }
          return;
        }

        for (const entry of entries) moduleState.editor.locallyUpdatingPageIds.add(entry.page.id);
        try {
          await Promise.all(entries.map(entry => {
            const meta = entry.page.getFlag(NS, FLAGS.page) || {};
            return updateSticker(entry.page, {
              canvasPlacements: {
                ...getCanvasPlacements(meta),
                [sceneId]: { x: entry.latest.x, y: entry.latest.y }
              }
            });
          }));
          refreshStickerCatalog();
        } catch (error) {
          console.error(i18n(entries.length > 1 ? "LOG.SAVE_GROUP_FAILED" : "LOG.SAVE_CANVAS_POSITION_FAILED"), error);
        } finally {
          for (const entry of entries) moduleState.editor.locallyUpdatingPageIds.delete(entry.page.id);
        }
      };

      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onEnd);
      handle.addEventListener("pointercancel", onEnd);
    });
  }

  function bindCanvasSizeResize(element, handle, page) {
    handle.addEventListener("pointerdown", event => {
      if (event.button !== 0 || !isGM()) return;
      if (element.classList.contains("is-locked") || element.classList.contains("is-collapsed")) return;

      const sceneId = canvas?.scene?.id;
      const startCanvasX = Number(element.dataset.canvasX);
      const startCanvasY = Number(element.dataset.canvasY);
      if (!sceneId || !Number.isFinite(startCanvasX) || !Number.isFinite(startCanvasY)) return;

      event.preventDefault();
      event.stopPropagation();
      bringToFront(element);
      handle.setPointerCapture?.(event.pointerId);

      const scale = getCanvasStickerScale();
      const startWasCustom = element.dataset.canvasSizeCustom === "true";
      const startSize = getCanvasStickerElementSize(element);
      const startAnchorClient = canvasPointToClient({ x: startCanvasX, y: startCanvasY });
      const startX = event.clientX;
      const startY = event.clientY;
      let latest = {
        width: startSize.width,
        height: startSize.height,
        x: startCanvasX,
        y: startCanvasY
      };
      let didResize = false;

      element.classList.add("is-resizing");
      document.body.classList.add("threeo-sticker-interacting");

      const onMove = moveEvent => {
        const isCompact = element.classList.contains("is-compact");
        const minW = isCompact ? MIN_WIDTH_COMPACT : MIN_WIDTH;
        const minH = isCompact ? MIN_HEIGHT_COMPACT : MIN_HEIGHT;
        const deltaX = (moveEvent.clientX - startX) / scale;
        const deltaY = (moveEvent.clientY - startY) / scale;
        const nextWidth = clamp(
          startSize.width + deltaX,
          minW,
          CANVAS_STICKER_MAX_WIDTH
        );
        const nextHeight = clamp(
          startSize.height + deltaY,
          minH,
          CANVAS_STICKER_MAX_HEIGHT
        );
        const widthDelta = nextWidth - startSize.width;
        const shiftedAnchor = startAnchorClient
          ? clientPointToCanvas({
            x: startAnchorClient.x + ((widthDelta * scale) / 2),
            y: startAnchorClient.y
          })
          : null;
        const nextX = Number.isFinite(shiftedAnchor?.x)
          ? shiftedAnchor.x
          : startCanvasX + (widthDelta / 2);

        latest = {
          width: Math.round(nextWidth * 100) / 100,
          height: Math.round(nextHeight * 100) / 100,
          x: Math.round(nextX * 100) / 100,
          y: startCanvasY
        };
        didResize = Math.abs(latest.width - startSize.width) >= 0.5
          || Math.abs(latest.height - startSize.height) >= 0.5;

        element.dataset.canvasWidth = String(latest.width);
        element.dataset.canvasHeight = String(latest.height);
        element.dataset.canvasSizeCustom = "true";
        element.dataset.canvasX = String(latest.x);
        element.dataset.canvasY = String(latest.y);
        applyCanvasStickerTransform(element);
      };

      const onEnd = async endEvent => {
        handle.releasePointerCapture?.(endEvent.pointerId);
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onEnd);
        handle.removeEventListener("pointercancel", onEnd);
        element.classList.remove("is-resizing");
        document.body.classList.remove("threeo-sticker-interacting");

        if (!didResize) {
          element.dataset.canvasWidth = String(startSize.width);
          element.dataset.canvasHeight = String(startSize.height);
          element.dataset.canvasSizeCustom = startWasCustom ? "true" : "false";
          element.dataset.canvasX = String(startCanvasX);
          element.dataset.canvasY = String(startCanvasY);
          applyCanvasStickerTransform(element);
          return;
        }

        const stickerPage = resolveStickerPage(page || element.dataset.pageId);
        if (!stickerPage) {
          element.dataset.canvasWidth = String(startSize.width);
          element.dataset.canvasHeight = String(startSize.height);
          element.dataset.canvasSizeCustom = startWasCustom ? "true" : "false";
          element.dataset.canvasX = String(startCanvasX);
          element.dataset.canvasY = String(startCanvasY);
          applyCanvasStickerTransform(element);
          return;
        }
        const meta = stickerPage.getFlag(NS, FLAGS.page) || {};
        moduleState.editor.locallyUpdatingPageIds.add(stickerPage.id);
        try {
          await updateSticker(stickerPage, {
            canvasPlacements: {
              ...getCanvasPlacements(meta),
              [sceneId]: { x: latest.x, y: latest.y }
            },
            canvasSizes: {
              ...getCanvasSizes(meta),
              [sceneId]: { width: latest.width, height: latest.height }
            }
          });
          refreshStickerCatalog();
        } catch (error) {
          element.dataset.canvasWidth = String(startSize.width);
          element.dataset.canvasHeight = String(startSize.height);
          element.dataset.canvasSizeCustom = startWasCustom ? "true" : "false";
          element.dataset.canvasX = String(startCanvasX);
          element.dataset.canvasY = String(startCanvasY);
          applyCanvasStickerTransform(element);
          console.error(i18n("LOG.SAVE_SIZE_FAILED"), error);
        } finally {
          moduleState.editor.locallyUpdatingPageIds.delete(stickerPage.id);
        }
      };

      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onEnd);
      handle.addEventListener("pointercancel", onEnd);
    });
  }

  function bindHeightResize(element, handle) {
    handle.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      if (element.classList.contains("is-locked") || element.classList.contains("is-collapsed")) return;

      event.preventDefault();
      event.stopPropagation();
      bringToFront(element);
      handle.setPointerCapture?.(event.pointerId);

      const start = getElementRect(element);
      const startY = event.clientY;
      element.classList.add("is-resizing");
      document.body.classList.add("threeo-sticker-interacting");

      const onMove = moveEvent => {
        const isCompact = element.classList.contains("is-compact");
        const minH = isCompact ? MIN_HEIGHT_COMPACT : MIN_HEIGHT;
        const maxHeight = Math.max(minH, window.innerHeight - start.top - SAFE_MARGIN);
        let nextHeight = clamp(start.height + moveEvent.clientY - startY, minH, maxHeight);
        const bottom = start.top + nextHeight;
        const viewportBottom = window.innerHeight - SAFE_MARGIN;
        if (Math.abs(bottom - viewportBottom) <= EDGE_SNAP_DISTANCE) nextHeight = maxHeight;
        element.style.height = `${Math.round(nextHeight)}px`;
      };

      const onEnd = async endEvent => {
        handle.releasePointerCapture?.(endEvent.pointerId);
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onEnd);
        handle.removeEventListener("pointercancel", onEnd);
        element.classList.remove("is-resizing");
        document.body.classList.remove("threeo-sticker-interacting");

        try {
          await saveElementSize(element);
        } catch (error) {
          console.error(i18n("LOG.SAVE_HEIGHT_FAILED"), error);
        }
      };

      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onEnd);
      handle.addEventListener("pointercancel", onEnd);
    });
  }

  function bindSizeResize(element, handle) {
    handle.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      if (element.classList.contains("is-locked") || element.classList.contains("is-collapsed")) return;

      event.preventDefault();
      event.stopPropagation();
      bringToFront(element);
      handle.setPointerCapture?.(event.pointerId);

      const start = getElementRect(element);
      const startX = event.clientX;
      const startY = event.clientY;
      element.classList.add("is-resizing");
      document.body.classList.add("threeo-sticker-interacting");

      const onMove = moveEvent => {
        const isCompact = element.classList.contains("is-compact");
        const minW = isCompact ? MIN_WIDTH_COMPACT : MIN_WIDTH;
        const minH = isCompact ? MIN_HEIGHT_COMPACT : MIN_HEIGHT;
        const maxWidth = Math.max(minW, window.innerWidth - start.left - SAFE_MARGIN);
        const maxHeight = Math.max(minH, window.innerHeight - start.top - SAFE_MARGIN);
        let nextWidth = clamp(start.width + moveEvent.clientX - startX, minW, maxWidth);
        let nextHeight = clamp(start.height + moveEvent.clientY - startY, minH, maxHeight);
        const viewportRight = window.innerWidth - SAFE_MARGIN;
        const viewportBottom = window.innerHeight - SAFE_MARGIN;

        if (Math.abs(start.left + nextWidth - viewportRight) <= EDGE_SNAP_DISTANCE) nextWidth = maxWidth;
        if (Math.abs(start.top + nextHeight - viewportBottom) <= EDGE_SNAP_DISTANCE) nextHeight = maxHeight;

        element.style.width = `${Math.round(nextWidth)}px`;
        element.style.height = `${Math.round(nextHeight)}px`;
      };

      const onEnd = async endEvent => {
        handle.releasePointerCapture?.(endEvent.pointerId);
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onEnd);
        handle.removeEventListener("pointercancel", onEnd);
        element.classList.remove("is-resizing");
        document.body.classList.remove("threeo-sticker-interacting");

        try {
          await saveElementSize(element);
        } catch (error) {
          console.error(i18n("LOG.SAVE_SIZE_FAILED"), error);
        }
      };

      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onEnd);
      handle.addEventListener("pointercancel", onEnd);
    });
  }

  return {
    getBaseWidth,
    getCanvasStickerSize,
    getCanvasStickerSizeForMeta,
    setCanvasStickerSizeDataset,
    getCanvasStickerElementSize,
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
    createCenteredLayout,
    createLayoutAtClientPoint,
    ensureLayer,
    ensureCanvasLayer,
    getCanvasViewElement,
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
  };
}
