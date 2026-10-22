export const NS = "ginzzzu-stickers";
export const LEGACY_NS = "ginzzzu-threeO";
export const I18N_ROOT = "GINZZU_STICKERS.STICKERS";
export const SCHEMA_VERSION = 9;

export const LAYER_ID = "threeo-stickers-layer";
export const CANVAS_LAYER_ID = "threeo-canvas-stickers-layer";
export const STICKER_CLASS = "threeo-sticker";
export const DEFAULT_HEIGHT = 220;
export const MIN_WIDTH = 220;
export const MIN_WIDTH_COMPACT = 160;
export const MIN_HEIGHT = 100;
export const MIN_HEIGHT_COMPACT = 48;
export const COLLAPSED_HEIGHT = 36;
export const SAFE_MARGIN = 12;
export const EDGE_SNAP_DISTANCE = 16;
export const AUTO_LAYOUT_GAP = 18;
export const AUTO_LAYOUT_UI_GAP = 12;
export const AUTO_LAYOUT_SCENE_NAV_HEIGHT = 48;
export const AUTOSAVE_DELAY = 900;
export const SAVED_NOTICE_DELAY = 1600;
export const MENU_ID = "threeo-sticker-menu";
export const MENU_WIDTH = 244;
export const CATALOG_ID = "threeo-sticker-catalog";
export const PLAYER_LAYER_ID = "threeo-shared-stickers-layer";
export const PLAYER_CANVAS_LAYER_ID = "threeo-shared-canvas-stickers-layer";
export const SHARE_SOCKET = `module.${NS}`;
export const SHARE_BROADCAST_DELAY = 120;
export const PLAYER_DISMISS_STORAGE_PREFIX = `${NS}.dismissedPlayerShares`;
export const PLAYER_VISIBILITY_STORAGE_PREFIX = `${NS}.playerSceneVisibility`;
export const CANVAS_SCALE_MIN = 0.55;
export const CANVAS_SCALE_MAX = 1;
export const CANVAS_STICKER_MAX_WIDTH = 4096;
export const CANVAS_STICKER_MAX_HEIGHT = 4096;

export const CANVAS_STICKER_SIZES = Object.freeze({
  compact: Object.freeze({ width: 220, height: 160 }),
  normal: Object.freeze({ width: 280, height: 200 }),
  large: Object.freeze({ width: 340, height: 240 })
});

export const PLACEMENT_MODES = new Set(["screen", "canvas"]);
export const ALLOWED_UI_MODES = new Set(["standard", "compact"]);

export const SETTINGS = Object.freeze({
  journalId: "stickerJournalId",
  templateJournalId: "stickerTemplateJournalId",
  baseWidth: "stickerBaseWidth",
  canvasSize: "canvasStickerSize",
  canvasScale: "canvasStickerScale",
  defaultUiMode: "stickerDefaultUiMode",
  visible: "stickersVisible",
  autoShowOnSceneChange: "autoShowStickersOnSceneChange",
  layoutByWorld: "stickerLayoutByWorld",
  lastColor: "stickerLastColor",
  tokenConnectorsVisible: "tokenConnectorsVisible",
  tokenConnectorDefaultMode: "tokenConnectorDefaultMode",
  tokenConnectorWidth: "tokenConnectorWidth",
  tokenConnectorOpacity: "tokenConnectorOpacity",
  tokenConnectorEndpoint: "tokenConnectorEndpoint"
});

export const FLAGS = Object.freeze({
  journal: "stickerJournal",
  page: "sticker",
  template: "stickerTemplate",
  templateSection: "stickerTemplateSection",
  category: "stickerCategory",
  section: "stickerSection"
});

export const ALLOWED_COLORS = new Set([
  "parchment",
  "lavender",
  "blue",
  "sage",
  "rose",
  "graphite"
]);

export const ALLOWED_FONT_SIZES = new Set(["small", "normal", "large"]);
export const ALLOWED_HIGHLIGHT_COLORS = new Set([
  "yellow",
  "lime",
  "mint",
  "sky",
  "violet",
  "coral"
]);

export const STICKER_LABEL_ICONS = Object.freeze({
  important: "fa-solid fa-star",
  task: "fa-solid fa-list-check",
  npc: "fa-solid fa-user",
  clue: "fa-solid fa-magnifying-glass",
  scene: "fa-solid fa-clapperboard",
  session: "fa-solid fa-calendar-day",
  combat: "fa-solid fa-shield-halved",
  location: "fa-solid fa-location-dot"
});

export const STICKER_SECTION_ICONS = Object.freeze({
  root: "fa-solid fa-note-sticky",
  default: "fa-solid fa-note-sticky",
  ...STICKER_LABEL_ICONS
});

export const ALLOWED_LABELS = new Set(Object.keys(STICKER_LABEL_ICONS));
export const MAX_STICKER_LABELS = 5;
export const CHECKLIST_CLASS = "threeo-checklist";
export const STICKER_DRAG_MIME = "application/x-threeo-sticker";
export const STICKER_TEMPLATE_KEYS = Object.freeze([
  "blank",
  "important",
  "tasks",
  "npc",
  "clues",
  "scene",
  "session",
  "combat",
  "location"
]);
export const TOKEN_BINDING_MODES = new Set(["manual", "presence", "gm-selected", "player-selected"]);
export const TOKEN_CONNECTOR_MODES = new Set(["hidden", "hover", "always"]);
export const TOKEN_TARGET_KINDS = new Set(["token", "actor"]);
export const TOKEN_BIND_DRAG_MIME = "application/x-threeo-token-binding";
