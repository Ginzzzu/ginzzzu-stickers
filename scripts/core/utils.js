import {
  ALLOWED_COLORS,
  ALLOWED_FONT_SIZES,
  ALLOWED_HIGHLIGHT_COLORS,
  ALLOWED_LABELS,
  ALLOWED_UI_MODES,
  CANVAS_STICKER_MAX_HEIGHT,
  CANVAS_STICKER_MAX_WIDTH,
  CHECKLIST_CLASS,
  I18N_ROOT,
  MAX_STICKER_LABELS,
  MIN_HEIGHT,
  MIN_HEIGHT_COMPACT,
  MIN_WIDTH,
  MIN_WIDTH_COMPACT,
  NS,
  PLACEMENT_MODES,
  SETTINGS,
  STICKER_TEMPLATE_KEYS,
  TOKEN_BINDING_MODES,
  TOKEN_CONNECTOR_MODES,
  TOKEN_TARGET_KINDS
} from "./constants.js";

export function i18n(key, data = {}) {
  const fullKey = `${I18N_ROOT}.${key}`;
  try {
    const translated = game?.i18n?.format?.(fullKey, data);
    return translated && translated !== fullKey ? translated : fullKey;
  } catch (_error) {
    return fullKey;
  }
}

export function isGM() {
  return !!game.user?.isGM;
}

export function sanitizeColor(color) {
  return ALLOWED_COLORS.has(color) ? color : "parchment";
}

export function sanitizeScope(scope) {
  return scope === "scene" ? "scene" : "global";
}

export function sanitizePlacementMode(mode) {
  return PLACEMENT_MODES.has(mode) ? mode : "screen";
}

export function sanitizeUiMode(mode) {
  return ALLOWED_UI_MODES.has(mode) ? mode : "standard";
}

export function sanitizeCanvasPlacements(placements) {
  if (!placements || typeof placements !== "object" || Array.isArray(placements)) return {};
  const normalized = {};
  for (const [sceneId, position] of Object.entries(placements)) {
    const id = String(sceneId || "").trim();
    const x = Number(position?.x);
    const y = Number(position?.y);
    if (!id || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    normalized[id] = {
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100
    };
  }
  return normalized;
}

export function getCanvasPlacements(meta) {
  return sanitizeCanvasPlacements(meta?.canvasPlacements);
}

export function getCanvasPlacement(meta, sceneId = canvas?.scene?.id) {
  if (!sceneId) return null;
  return getCanvasPlacements(meta)[sceneId] || null;
}

export function sanitizeCanvasSizes(sizes) {
  if (!sizes || typeof sizes !== "object" || Array.isArray(sizes)) return {};
  const normalized = {};
  for (const [sceneId, size] of Object.entries(sizes)) {
    const id = String(sceneId || "").trim();
    const width = Number(size?.width);
    const height = Number(size?.height);
    if (!id || !Number.isFinite(width) || !Number.isFinite(height)) continue;
    normalized[id] = {
      width: Math.round(clamp(width, MIN_WIDTH_COMPACT, CANVAS_STICKER_MAX_WIDTH) * 100) / 100,
      height: Math.round(clamp(height, MIN_HEIGHT_COMPACT, CANVAS_STICKER_MAX_HEIGHT) * 100) / 100
    };
  }
  return normalized;
}

export function getCanvasSizes(meta) {
  return sanitizeCanvasSizes(meta?.canvasSizes);
}

export function getCanvasSize(meta, sceneId = canvas?.scene?.id) {
  if (!sceneId) return null;
  return getCanvasSizes(meta)[sceneId] || null;
}

export function sanitizeSceneIds(sceneIds, legacySceneId = null) {
  const source = Array.isArray(sceneIds) ? [...sceneIds] : [];
  if (legacySceneId) source.unshift(legacySceneId);
  return [...new Set(source.map(value => String(value || "").trim()).filter(Boolean))];
}

export function getStickerSceneIds(meta) {
  if (sanitizeScope(meta?.scope) !== "scene") return [];
  return sanitizeSceneIds(meta?.sceneIds, meta?.sceneId);
}

export function sanitizeTokenBindingMode(mode) {
  return TOKEN_BINDING_MODES.has(mode) ? mode : "manual";
}

export function sanitizeTokenConnectorMode(mode, fallback = "hover") {
  const normalizedFallback = TOKEN_CONNECTOR_MODES.has(fallback) ? fallback : "hover";
  return TOKEN_CONNECTOR_MODES.has(mode) ? mode : normalizedFallback;
}

export function getDefaultTokenConnectorMode() {
  try {
    return sanitizeTokenConnectorMode(game?.settings?.get?.(NS, SETTINGS.tokenConnectorDefaultMode), "hover");
  } catch (_error) {
    return "hover";
  }
}

export function getStickerTokenConnectorMode(meta) {
  return sanitizeTokenConnectorMode(meta?.tokenConnectorMode, getDefaultTokenConnectorMode());
}

export function sanitizeTokenTarget(target) {
  if (!target || typeof target !== "object") return null;
  const kind = TOKEN_TARGET_KINDS.has(target.kind) ? target.kind : null;
  if (kind === "token") {
    const sceneId = String(target.sceneId || "").trim();
    const tokenId = String(target.tokenId || "").trim();
    if (!sceneId || !tokenId) return null;
    return { kind, sceneId, tokenId };
  }
  if (kind === "actor") {
    const actorId = String(target.actorId || "").trim();
    if (!actorId) return null;
    return { kind, actorId };
  }
  return null;
}

export function getTokenTargetKey(target) {
  const normalized = sanitizeTokenTarget(target);
  if (!normalized) return "";
  return normalized.kind === "token"
    ? `token:${normalized.sceneId}:${normalized.tokenId}`
    : `actor:${normalized.actorId}`;
}

export function sanitizeTokenTargets(targets) {
  const source = Array.isArray(targets) ? targets : [];
  const result = [];
  const seen = new Set();
  for (const target of source) {
    const normalized = sanitizeTokenTarget(target);
    const key = getTokenTargetKey(normalized);
    if (!normalized || !key || seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
  }
  return result;
}

export function sanitizeTokenBinding(binding) {
  const targets = sanitizeTokenTargets(binding?.targets);
  const mode = sanitizeTokenBindingMode(binding?.mode);
  return {
    enabled: binding?.enabled === true && targets.length > 0,
    mode,
    targets
  };
}

export function getStickerTokenBinding(meta) {
  return sanitizeTokenBinding(meta?.tokenBinding);
}

export function sanitizeShareMode(mode) {
  return mode === "selected" ? "selected" : "all";
}

export function sanitizeShareUserIds(userIds) {
  const source = Array.isArray(userIds) ? userIds : [];
  return [...new Set(source.map(value => String(value || "").trim()).filter(Boolean))];
}

export function sanitizeShareRevision(value) {
  const revision = Number(value);
  return Number.isInteger(revision) && revision >= 0 ? revision : 0;
}

export function sanitizeShareDismissedUserIds(userIds) {
  return sanitizeShareUserIds(userIds);
}

export function sanitizeShareContentMode(mode) {
  return mode === "partial" ? "partial" : "full";
}

export function sanitizeShareContentIds(values) {
  const source = Array.isArray(values) ? values : [];
  return [...new Set(source.map(value => String(value || "").trim()).filter(Boolean))];
}

export function sanitizeShareConfig(share) {
  const enabled = share?.enabled === true;
  const mode = sanitizeShareMode(share?.mode);
  const userIds = mode === "selected" ? sanitizeShareUserIds(share?.userIds) : [];
  const revision = sanitizeShareRevision(share?.revision);
  const dismissedUserIds = sanitizeShareDismissedUserIds(share?.dismissedUserIds);
  const contentMode = sanitizeShareContentMode(share?.contentMode);
  const publicSectionIds = sanitizeShareContentIds(share?.publicSectionIds);
  const publicChecklistItemIds = sanitizeShareContentIds(share?.publicChecklistItemIds);
  return {
    enabled: enabled && (mode === "all" || userIds.length > 0),
    mode,
    userIds,
    revision,
    dismissedUserIds,
    contentMode,
    publicSectionIds,
    publicChecklistItemIds
  };
}

export function sanitizeFontSize(fontSize) {
  return ALLOWED_FONT_SIZES.has(fontSize) ? fontSize : "normal";
}

export function sanitizeHighlightColor(highlightColor) {
  return ALLOWED_HIGHLIGHT_COLORS.has(highlightColor) ? highlightColor : "yellow";
}

export function sanitizeLabels(labels) {
  const source = Array.isArray(labels) ? labels : (labels ? [labels] : []);
  return [...new Set(source.map(value => String(value || "").trim()).filter(value => ALLOWED_LABELS.has(value)))]
    .slice(0, MAX_STICKER_LABELS);
}

export function getStickerLabelName(label) {
  const key = String(label || "").toUpperCase();
  return i18n(`LABELS.${key}`);
}

export function createChecklistItemId() {
  const randomID = globalThis.foundry?.utils?.randomID;
  if (typeof randomID === "function") return randomID(12);
  return `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export function createContentSectionId() {
  const randomID = globalThis.foundry?.utils?.randomID;
  if (typeof randomID === "function") return randomID(12);
  return `section-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

const STICKER_HEADING_SELECTOR = "h1, h2, h3, h4, h5, h6";
const STICKER_MARKER_LINE_SELECTOR = "p, div, strong, b";

function hasOnlyBoldMeaningfulText(element) {
  const text = String(element?.textContent || "").replace(/\u00a0/g, " ").trim();
  if (!text) return false;
  if (element.querySelector?.("img, svg, video, audio, table, ul, ol, blockquote, hr")) return false;
  if (element.matches?.("strong, b")) return true;

  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let hasBoldText = false;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!String(node.nodeValue || "").replace(/\u00a0/g, " ").trim()) continue;
    const bold = node.parentElement?.closest?.("strong, b");
    if (!bold || !element.contains(bold)) return false;
    hasBoldText = true;
  }
  return hasBoldText;
}

export function isStickerSectionHeading(element) {
  if (!element || element.nodeType !== Node.ELEMENT_NODE) return false;
  if (element.matches?.(STICKER_HEADING_SELECTOR)) return true;
  if (!element.matches?.(STICKER_MARKER_LINE_SELECTOR)) return false;
  return hasOnlyBoldMeaningfulText(element);
}

function createStableContentSectionId(element, occurrence = 0) {
  const source = String(element?.textContent || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `section-${(hash >>> 0).toString(36)}-${occurrence + 1}`;
}

export function normalizeStickerContentMarkup(html) {
  const container = document.createElement("div");
  container.innerHTML = String(html ?? "");

  const checklistItemIds = new Set();
  for (const item of container.querySelectorAll(`.${CHECKLIST_CLASS} > li`)) {
    let itemId = String(item.dataset.threeoCheckId || "").trim();
    if (!itemId || checklistItemIds.has(itemId)) {
      do itemId = createChecklistItemId();
      while (checklistItemIds.has(itemId));
      item.dataset.threeoCheckId = itemId;
    }
    checklistItemIds.add(itemId);

    const checked = item.classList.contains("is-checked") || item.dataset.threeoChecked === "true";
    item.classList.toggle("is-checked", checked);
    item.dataset.threeoChecked = checked ? "true" : "false";
  }

  const sectionOccurrences = new Map();
  const sectionCandidates = [...container.children].filter(isStickerSectionHeading);
  for (const heading of sectionCandidates) {
    if (heading.dataset.threeoSectionId) continue;
    const key = String(heading.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
    const occurrence = sectionOccurrences.get(key) || 0;
    sectionOccurrences.set(key, occurrence + 1);
    heading.dataset.threeoSectionId = createStableContentSectionId(heading, occurrence);
  }

  for (const heading of container.querySelectorAll(STICKER_HEADING_SELECTOR)) {
    if (!heading.dataset.threeoSectionId) heading.dataset.threeoSectionId = createContentSectionId();
  }

  for (const table of container.querySelectorAll("table")) {
    const descendants = [table, ...table.querySelectorAll("*")];
    for (const element of descendants) {
      element.removeAttribute("size");
      element.removeAttribute("face");
      element.style.removeProperty("font-size");
      element.style.removeProperty("font-family");
      element.style.removeProperty("line-height");
      element.style.removeProperty("white-space");
      if (!element.getAttribute("style")?.trim()) element.removeAttribute("style");
    }

    const structure = [table, ...table.querySelectorAll("colgroup, col, thead, tbody, tfoot, tr, th, td")];
    for (const element of structure) {
      element.removeAttribute("width");
      element.removeAttribute("height");
      element.style.removeProperty("width");
      element.style.removeProperty("min-width");
      element.style.removeProperty("max-width");
      element.style.removeProperty("height");
      element.style.removeProperty("min-height");
      element.style.removeProperty("max-height");
      element.style.removeProperty("table-layout");
      if (!element.getAttribute("style")?.trim()) element.removeAttribute("style");
    }
  }

  return container.innerHTML;
}

export function buildChecklistHTML(items) {
  const normalized = Array.from(items || [])
    .map(item => String(item || "").trim())
    .filter(Boolean);
  if (!normalized.length) return "";
  const rows = normalized.map(item => (
    `<li data-threeo-check-id="${escapeHTML(createChecklistItemId())}" data-threeo-checked="false">${escapeHTML(item)}</li>`
  )).join("");
  return `<ul class="${CHECKLIST_CLASS}">${rows}</ul>`;
}

export function getStickerTemplateDefinitions() {
  const specs = [
    { key: "location", icon: "fa-solid fa-location-dot", color: "sage", labels: ["location"] },
    { key: "npc", icon: "fa-solid fa-user", color: "blue", labels: ["npc"] },
    { key: "combat", icon: "fa-solid fa-shield-halved", color: "graphite", labels: ["combat"] },
    { key: "session", icon: "fa-solid fa-calendar-day", color: "graphite", labels: ["session"] },
    { key: "blank", icon: "fa-solid fa-note-sticky", color: null, labels: [] },
    { key: "scene", icon: "fa-solid fa-clapperboard", color: "lavender", labels: ["scene"] },
    { key: "clues", icon: "fa-solid fa-magnifying-glass", color: "rose", labels: ["clue"] },
    { key: "tasks", icon: "fa-solid fa-list-check", color: "sage", labels: ["task"] },
    { key: "important", icon: "fa-solid fa-star", color: "rose", labels: ["important"] }
  ];

  return specs
    .filter(spec => STICKER_TEMPLATE_KEYS.includes(spec.key))
    .map(spec => ({
      ...spec,
      label: i18n(`TEMPLATES.${spec.key.toUpperCase()}.NAME`),
      title: i18n(`TEMPLATES.${spec.key.toUpperCase()}.TITLE`),
      content: i18n(`TEMPLATES.${spec.key.toUpperCase()}.CONTENT`)
    }));
}

export function getStickerTemplate(templateKey) {
  const templates = getStickerTemplateDefinitions();
  return templates.find(template => template.key === templateKey)
    || templates.find(template => template.key === "blank")
    || templates[0];
}

export function getLayoutAnchorState(layout) {
  if (layout?.anchorState === "collapsed" || layout?.anchorState === "expanded") {
    return layout.anchorState;
  }
  return layout?.collapsed === true ? "collapsed" : "expanded";
}

export function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

export function escapeHTML(value) {
  const element = document.createElement("div");
  element.textContent = String(value ?? "");
  return element.innerHTML;
}

export function getWorldKey() {
  return String(game.world?.id || game.world?.title || "world");
}

export function getTextEditorClass() {
  const configured = globalThis.foundry?.applications?.ux?.TextEditor?.implementation;
  return configured
    || globalThis.foundry?.applications?.ux?.TextEditor
    || globalThis.TextEditor
    || null;
}
