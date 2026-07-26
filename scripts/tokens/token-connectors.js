import {
  FLAGS,
  NS,
  SETTINGS,
  STICKER_CLASS
} from "../core/constants.js";
import {
  getStickerTokenBinding,
  getStickerTokenConnectorMode,
  i18n,
  isGM,
  sanitizeTokenBinding
} from "../core/utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const CONNECTOR_LAYER_ID = "ginzzzu-token-connectors-layer";

export function createTokenConnectors({
  getStickerPages,
  getStickerElement,
  canvasPointToClient
}) {
  let frame = 0;
  let initialized = false;
  let hoveredPageId = null;
  let hoveredTokenKey = "";
  let hoverHideTimer = 0;
  let resizeObserver = null;
  const observedElements = new Set();
  let previousVisibleKeys = new Set();
  let hasHoverModePages = false;

  function getSetting(key, fallback) {
    try {
      const value = game?.settings?.get?.(NS, key);
      return value ?? fallback;
    } catch (_error) {
      return fallback;
    }
  }

  function areTokenConnectorsVisible() {
    return isGM() && getSetting(SETTINGS.tokenConnectorsVisible, true) !== false;
  }

  async function setTokenConnectorsVisible(visible) {
    if (!isGM()) return false;
    const next = visible !== false;
    await game.settings.set(NS, SETTINGS.tokenConnectorsVisible, next);
    const layer = ensureLayer();
    layer?.classList.toggle("is-hidden", !next);
    scheduleTokenConnectorRefresh();
    return next;
  }

  function handleConnectorLayerClick(event) {
    const arrow = event.target?.closest?.(".ginzzzu-token-connector__offscreen-control[data-token-id]");
    if (!arrow) return;
    const token = canvas?.tokens?.get?.(String(arrow.dataset.tokenId || ""));
    if (!token) return;
    event.preventDefault();
    event.stopPropagation();
    const center = token.center || { x: token.document?.x, y: token.document?.y };
    if (!Number.isFinite(center?.x) || !Number.isFinite(center?.y)) return;
    canvas?.animatePan?.({
      x: center.x,
      y: center.y,
      scale: Math.max(Number(canvas?.stage?.scale?.x) || 1, 1)
    });
  }

  function ensureLayer() {
    let layer = document.getElementById(CONNECTOR_LAYER_ID);
    if (layer) return layer;
    layer = document.createElementNS(SVG_NS, "svg");
    layer.id = CONNECTOR_LAYER_ID;
    layer.classList.add("ginzzzu-token-connectors");
    layer.setAttribute("aria-hidden", "true");
    layer.setAttribute("focusable", "false");
    layer.setAttribute("width", "100%");
    layer.setAttribute("height", "100%");
    layer.addEventListener("click", handleConnectorLayerClick);
    document.body.append(layer);
    return layer;
  }

  function clearTokenConnectors() {
    window.cancelAnimationFrame(frame);
    window.clearTimeout(hoverHideTimer);
    frame = 0;
    hoverHideTimer = 0;
    hoveredPageId = null;
    hoveredTokenKey = "";
    previousVisibleKeys = new Set();
    hasHoverModePages = false;
    document.getElementById(CONNECTOR_LAYER_ID)?.replaceChildren();
  }

  function getCurrentSceneTokenPlaceables(binding) {
    const normalized = sanitizeTokenBinding(binding);
    if (!normalized.enabled || !canvas?.scene?.id) return [];
    const sceneId = String(canvas.scene.id);
    const result = [];
    const seen = new Set();

    for (const token of canvas?.tokens?.placeables || []) {
      const document = token?.document;
      if (!document?.id) continue;
      const actorId = String(document.actorId || document.actor?.id || token.actor?.id || "");
      const matches = normalized.targets.some(target => {
        if (target.kind === "token") {
          return String(target.sceneId) === sceneId && String(target.tokenId) === String(document.id);
        }
        return !!actorId && String(target.actorId) === actorId;
      });
      if (!matches) continue;
      const key = `${sceneId}:${document.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(token);
    }
    return result;
  }

  function isBindingTargetHovered(binding) {
    return getCurrentSceneTokenPlaceables(binding).some(token => token?.hover === true);
  }

  function getTokenClientRect(token) {
    const bounds = token?.bounds || token?.getBounds?.();
    if (bounds && Number.isFinite(bounds.x) && Number.isFinite(bounds.y)) {
      const topLeft = canvasPointToClient({ x: bounds.x, y: bounds.y });
      const bottomRight = canvasPointToClient({ x: bounds.x + bounds.width, y: bounds.y + bounds.height });
      if (topLeft && bottomRight) {
        return {
          left: Math.min(topLeft.x, bottomRight.x),
          top: Math.min(topLeft.y, bottomRight.y),
          right: Math.max(topLeft.x, bottomRight.x),
          bottom: Math.max(topLeft.y, bottomRight.y),
          width: Math.abs(bottomRight.x - topLeft.x),
          height: Math.abs(bottomRight.y - topLeft.y)
        };
      }
    }

    const center = token?.center;
    const clientCenter = center ? canvasPointToClient(center) : null;
    if (!clientCenter) return null;
    const size = Math.max(24, Number(canvas?.dimensions?.size) || 100) * (Number(canvas?.stage?.scale?.x) || 1);
    return {
      left: clientCenter.x - size / 2,
      top: clientCenter.y - size / 2,
      right: clientCenter.x + size / 2,
      bottom: clientCenter.y + size / 2,
      width: size,
      height: size
    };
  }

  function getRectCenter(rect) {
    return {
      x: (rect.left + rect.right) / 2,
      y: (rect.top + rect.bottom) / 2
    };
  }

  function getPointOnRectEdge(rect, toward, padding = 0) {
    const center = getRectCenter(rect);
    const dx = toward.x - center.x;
    const dy = toward.y - center.y;
    if (!dx && !dy) return center;
    const halfWidth = Math.max(1, rect.width / 2 + padding);
    const halfHeight = Math.max(1, rect.height / 2 + padding);
    const scaleX = dx ? halfWidth / Math.abs(dx) : Number.POSITIVE_INFINITY;
    const scaleY = dy ? halfHeight / Math.abs(dy) : Number.POSITIVE_INFINITY;
    const scale = Math.min(scaleX, scaleY);
    return {
      x: center.x + dx * scale,
      y: center.y + dy * scale
    };
  }

  function rectIntersectsViewport(rect) {
    return rect.right >= 0
      && rect.bottom >= 0
      && rect.left <= window.innerWidth
      && rect.top <= window.innerHeight;
  }

  function getStickerHighlightColor(element) {
    const value = getComputedStyle(element).getPropertyValue("--threeo-sticker-highlight").trim();
    return value || "rgba(255, 215, 82, 0.94)";
  }

  function createSvgElement(name, className = "") {
    const element = document.createElementNS(SVG_NS, name);
    if (className) element.setAttribute("class", className);
    return element;
  }

  function createConnectorGroup({ page, sticker, token, entering, endpoint }) {
    const stickerRect = sticker.getBoundingClientRect();
    const tokenRect = getTokenClientRect(token);
    if (!tokenRect || stickerRect.width <= 0 || stickerRect.height <= 0) return null;

    const stickerCenter = getRectCenter(stickerRect);
    const tokenCenter = getRectCenter(tokenRect);
    const start = getPointOnRectEdge(stickerRect, tokenCenter, 2);
    const color = getStickerHighlightColor(sticker);
    const group = createSvgElement("g", "ginzzzu-token-connector");
    group.dataset.pageId = page.id;
    group.dataset.tokenId = token.document?.id || token.id || "";
    group.style.setProperty("--ginzzzu-token-connector-color", color);
    if (entering) group.classList.add("is-entering");

    if (!rectIntersectsViewport(tokenRect)) {
      group.classList.add("is-offscreen");
      const arrowStart = getPointOnRectEdge(stickerRect, tokenCenter, 15);
      const angle = Math.atan2(tokenCenter.y - stickerCenter.y, tokenCenter.x - stickerCenter.x) * 180 / Math.PI;
      const tokenId = String(token.document?.id || token.id || "");
      const control = createSvgElement("g", "ginzzzu-token-connector__offscreen-control");
      control.dataset.pageId = String(page.id || "");
      control.dataset.tokenId = tokenId;
      control.setAttribute("transform", `translate(${arrowStart.x.toFixed(2)} ${arrowStart.y.toFixed(2)}) rotate(${angle.toFixed(2)})`);

      const hitArea = createSvgElement("circle", "ginzzzu-token-connector__offscreen-hit");
      hitArea.setAttribute("cx", "0");
      hitArea.setAttribute("cy", "0");
      hitArea.setAttribute("r", "18");

      const arrow = createSvgElement("path", "ginzzzu-token-connector__offscreen");
      arrow.setAttribute("d", "M -8 -10 L 11 0 L -8 10 Z");

      const title = createSvgElement("title");
      title.textContent = i18n("TOKEN_CONNECTOR.OFFSCREEN");
      control.append(title, hitArea, arrow);
      group.append(control);
      return group;
    }

    const end = getPointOnRectEdge(tokenRect, stickerCenter, 3);
    const pathData = `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} L ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
    const shadow = createSvgElement("path", "ginzzzu-token-connector__shadow");
    shadow.setAttribute("d", pathData);
    const line = createSvgElement("path", "ginzzzu-token-connector__line");
    line.setAttribute("d", pathData);
    group.append(shadow, line);

    if (endpoint) {
      const ring = createSvgElement("circle", "ginzzzu-token-connector__endpoint");
      ring.setAttribute("cx", end.x.toFixed(2));
      ring.setAttribute("cy", end.y.toFixed(2));
      ring.setAttribute("r", "5");
      group.append(ring);
    }
    return group;
  }

  function syncObservedStickers() {
    if (!resizeObserver) return;
    const current = new Set(document.querySelectorAll(`.${STICKER_CLASS}[data-page-id]`));
    for (const element of observedElements) {
      if (current.has(element) && element.isConnected) continue;
      resizeObserver.unobserve(element);
      observedElements.delete(element);
    }
    for (const element of current) {
      if (observedElements.has(element)) continue;
      observedElements.add(element);
      resizeObserver.observe(element);
    }
  }

  function renderTokenConnectors() {
    frame = 0;
    const layer = ensureLayer();
    const globallyVisible = areTokenConnectorsVisible()
      && getSetting(SETTINGS.visible, true) !== false
      && !!canvas?.ready;
    layer.classList.toggle("is-hidden", !globallyVisible);
    if (!globallyVisible) {
      layer.replaceChildren();
      previousVisibleKeys = new Set();
      hasHoverModePages = false;
      return;
    }

    syncObservedStickers();
    const width = Math.min(4, Math.max(1, Number(getSetting(SETTINGS.tokenConnectorWidth, 2)) || 2));
    const opacity = Math.min(1, Math.max(0.2, Number(getSetting(SETTINGS.tokenConnectorOpacity, 0.85)) || 0.85));
    const endpoint = getSetting(SETTINGS.tokenConnectorEndpoint, true) !== false;
    layer.style.setProperty("--ginzzzu-token-connector-width", `${width}px`);
    layer.style.setProperty("--ginzzzu-token-connector-opacity", String(opacity));

    const fragment = document.createDocumentFragment();
    const nextVisibleKeys = new Set();
    let nextHasHoverModePages = false;
    for (const page of getStickerPages()) {
      const sticker = getStickerElement(page.id);
      if (!sticker?.isConnected || sticker.closest(".is-hidden")) continue;
      const meta = page.getFlag(NS, FLAGS.page) || {};
      const binding = getStickerTokenBinding(meta);
      if (!binding.enabled) continue;
      const mode = getStickerTokenConnectorMode(meta);
      if (mode === "hover") nextHasHoverModePages = true;
      const shouldShow = mode === "always"
        || (mode === "hover" && (hoveredPageId === page.id || isBindingTargetHovered(binding)));
      if (!shouldShow) continue;

      for (const token of getCurrentSceneTokenPlaceables(binding)) {
        const tokenId = String(token.document?.id || token.id || "");
        const key = `${page.id}:${tokenId}`;
        nextVisibleKeys.add(key);
        const group = createConnectorGroup({
          page,
          sticker,
          token,
          entering: !previousVisibleKeys.has(key),
          endpoint
        });
        if (group) fragment.append(group);
      }
    }

    layer.replaceChildren(fragment);
    previousVisibleKeys = nextVisibleKeys;
    hasHoverModePages = nextHasHoverModePages;
  }

  function scheduleTokenConnectorRefresh() {
    if (!isGM()) return;
    window.cancelAnimationFrame(frame);
    frame = window.requestAnimationFrame(renderTokenConnectors);
  }

  function cancelHoverHide() {
    window.clearTimeout(hoverHideTimer);
    hoverHideTimer = 0;
  }

  function setHoveredPage(pageId) {
    const nextPageId = String(pageId || "");
    if (!nextPageId) return;
    cancelHoverHide();
    if (hoveredPageId === nextPageId) return;
    hoveredPageId = nextPageId;
    scheduleTokenConnectorRefresh();
  }

  function isPointerWithinPageControls(pageId) {
    const currentPageId = String(pageId || "");
    if (!currentPageId) return false;
    const sticker = Array.from(document.querySelectorAll(`.${STICKER_CLASS}[data-page-id]`))
      .some(element => String(element.dataset.pageId || "") === currentPageId && element.matches(":hover"));
    const arrow = Array.from(document.querySelectorAll(".ginzzzu-token-connector__offscreen-control[data-page-id]"))
      .some(element => String(element.dataset.pageId || "") === currentPageId && element.matches(":hover"));
    return sticker || arrow;
  }

  function scheduleHoveredPageClear(pageId) {
    const currentPageId = String(pageId || "");
    if (!currentPageId || hoveredPageId !== currentPageId) return;
    cancelHoverHide();
    hoverHideTimer = window.setTimeout(() => {
      hoverHideTimer = 0;
      if (hoveredPageId !== currentPageId || isPointerWithinPageControls(currentPageId)) return;
      hoveredPageId = null;
      scheduleTokenConnectorRefresh();
    }, 350);
  }

  function handlePointerOver(event) {
    const sticker = event.target?.closest?.(`.${STICKER_CLASS}[data-page-id]`);
    if (sticker) {
      setHoveredPage(sticker.dataset.pageId);
      return;
    }

    const arrow = event.target?.closest?.(".ginzzzu-token-connector__offscreen-control[data-page-id]");
    if (arrow) setHoveredPage(arrow.dataset.pageId);
  }

  function handlePointerOut(event) {
    const sticker = event.target?.closest?.(`.${STICKER_CLASS}[data-page-id]`);
    if (sticker) {
      const pageId = String(sticker.dataset.pageId || "");
      const relatedSticker = event.relatedTarget?.closest?.(`.${STICKER_CLASS}[data-page-id]`);
      const relatedArrow = event.relatedTarget?.closest?.(".ginzzzu-token-connector__offscreen-control[data-page-id]");
      if (relatedSticker === sticker || String(relatedArrow?.dataset?.pageId || "") === pageId) return;
      scheduleHoveredPageClear(pageId);
      return;
    }

    const arrow = event.target?.closest?.(".ginzzzu-token-connector__offscreen-control[data-page-id]");
    if (!arrow) return;
    const pageId = String(arrow.dataset.pageId || "");
    const relatedArrow = event.relatedTarget?.closest?.(".ginzzzu-token-connector__offscreen-control[data-page-id]");
    const relatedSticker = event.relatedTarget?.closest?.(`.${STICKER_CLASS}[data-page-id]`);
    if (relatedArrow === arrow || String(relatedSticker?.dataset?.pageId || "") === pageId) return;
    scheduleHoveredPageClear(pageId);
  }

  function handlePointerMove(event) {
    const hoveredToken = (canvas?.tokens?.placeables || []).find(token => token?.hover === true) || null;
    const nextHoveredTokenKey = hoveredToken
      ? `${canvas?.scene?.id || ""}:${hoveredToken.document?.id || hoveredToken.id || ""}`
      : "";
    if (nextHoveredTokenKey !== hoveredTokenKey) {
      hoveredTokenKey = nextHoveredTokenKey;
      if (hasHoverModePages || previousVisibleKeys.size) scheduleTokenConnectorRefresh();
      return;
    }
    if (Number(event?.buttons) > 0 && (hoveredPageId || previousVisibleKeys.size)) {
      scheduleTokenConnectorRefresh();
    }
  }

  function initializeTokenConnectors() {
    if (!isGM() || initialized) return;
    initialized = true;
    ensureLayer();
    resizeObserver = new ResizeObserver(() => scheduleTokenConnectorRefresh());
    document.addEventListener("pointerover", handlePointerOver, true);
    document.addEventListener("pointerout", handlePointerOut, true);
    document.addEventListener("pointermove", handlePointerMove, { capture: true, passive: true });
    window.addEventListener("resize", scheduleTokenConnectorRefresh, { passive: true });
    scheduleTokenConnectorRefresh();
  }

  function destroyTokenConnectors() {
    if (!initialized) return;
    initialized = false;
    window.clearTimeout(hoverHideTimer);
    hoverHideTimer = 0;
    document.removeEventListener("pointerover", handlePointerOver, true);
    document.removeEventListener("pointerout", handlePointerOut, true);
    document.removeEventListener("pointermove", handlePointerMove, true);
    window.removeEventListener("resize", scheduleTokenConnectorRefresh);
    resizeObserver?.disconnect();
    resizeObserver = null;
    observedElements.clear();
    hoveredPageId = null;
    hoveredTokenKey = "";
    previousVisibleKeys = new Set();
    hasHoverModePages = false;
    document.getElementById(CONNECTOR_LAYER_ID)?.remove();
  }

  return Object.freeze({
    CONNECTOR_LAYER_ID,
    areTokenConnectorsVisible,
    setTokenConnectorsVisible,
    ensureTokenConnectorLayer: ensureLayer,
    clearTokenConnectors,
    getCurrentSceneTokenPlaceables,
    scheduleTokenConnectorRefresh,
    refreshTokenConnectors: renderTokenConnectors,
    initializeTokenConnectors,
    destroyTokenConnectors
  });
}
