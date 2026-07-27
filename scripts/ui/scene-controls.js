import { NS, SETTINGS } from "../core/constants.js";
import { i18n, isGM } from "../core/utils.js";

export function createStickerSceneControls({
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
}) {
  function getNextControlOrder(record) {
    const orders = Object.values(record || {})
      .map(item => Number(item?.order))
      .filter(Number.isFinite);
    return orders.length ? Math.max(...orders) + 1 : 0;
  }
  
  async function refreshSceneControls() {
    try {
      await ui.controls?.render?.({ force: true });
    } catch (error) {
      console.warn(i18n("LOG.REFRESH_CONTROLS_FAILED"), error);
    }
  }
  
  async function createStickerFromSceneControls() {
    await setStickersVisible(true);
    const page = await createStickerFromTemplate();
    if (page) await refreshSceneControls();
    return page;
  }
  
  async function openStickerJournal() {
    const journal = await ensureJournal();
    journal?.sheet?.render?.(true);
    return journal;
  }

  function clearTokenHoverState() {
    for (const token of canvas?.tokens?.placeables || []) {
      if (!token?.hover) continue;
      try {
        token._onHoverOut?.(null, { updateLegend: false });
      } catch (_error) {
        // Fall through to the direct state reset below.
      }
      if (token.hover) {
        token.hover = false;
        token.renderFlags?.set?.({ refreshState: true });
      }
    }
  }

  function deactivatePlaceableLayerForStickerControl() {
    try {
      canvas?.activeLayer?.deactivate?.();
    } catch (error) {
      console.warn(i18n("LOG.REFRESH_CONTROLS_FAILED"), error);
    }
    clearTokenHoverState();
  }
  
  function findPlayerStickerPrimaryControl(root) {
    if (!(root instanceof HTMLElement)) return null;
  
    const selectors = [
      '[data-control="threeoStickers"]',
      '[data-tab="threeoStickers"]',
      '[data-control-name="threeoStickers"]',
      '[data-action="control"][data-control="threeoStickers"]',
      '[name="threeoStickers"]'
    ];
    for (const selector of selectors) {
      const match = root.querySelector(selector);
      if (match) return match;
    }
  
    for (const candidate of root.querySelectorAll("button, [role='tab'], li, a")) {
      const values = Object.values(candidate.dataset || {});
      if (values.includes("threeoStickers") || candidate.getAttribute("name") === "threeoStickers") {
        return candidate;
      }
    }
    return null;
  }
  
  function updatePlayerStickerPrimaryControlState(control) {
    if (!control) return;
    const visible = arePlayerStickersVisible();
    const button = control.matches?.("button, [role='tab'], a")
      ? control
      : control.querySelector?.("button, [role='tab'], a") || control;
  
    control.dataset.threeoPlayerStickerToggle = "true";
    button.dataset.threeoPlayerStickerToggle = "true";
    control.classList.toggle("active", visible);
    control.classList.toggle("is-active", visible);
    button.classList.toggle("active", visible);
    button.classList.toggle("is-active", visible);
    button.setAttribute("aria-pressed", visible ? "true" : "false");
    button.title = i18n("CONTROLS.VISIBILITY");
  }
  
  function bindPlayerStickerPrimaryControl(_app, element) {
    if (isGM()) return;
    const root = element instanceof HTMLElement ? element : element?.[0];
    const control = findPlayerStickerPrimaryControl(root);
    if (!control || control.dataset.threeoPlayerStickerBound === "true") return;
  
    control.dataset.threeoPlayerStickerBound = "true";
    updatePlayerStickerPrimaryControlState(control);
    control.addEventListener("click", event => {
      if (event.button !== undefined && event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      setPlayerStickersVisible(!arePlayerStickersVisible());
    }, { capture: true });
  }
  
  function registerStickerSceneControls(controls) {
    if (!controls || typeof controls !== "object") return;
  
    if (!isGM()) {
      controls.threeoStickers = {
        name: "threeoStickers",
        title: i18n("CONTROLS.VISIBILITY"),
        icon: "fa-solid fa-note-sticky",
        order: getNextControlOrder(controls),
        visible: true,
        tools: {},
        // The rendered primary control is converted into an independent toggle
        // in bindPlayerStickerPrimaryControl. Keep a callback for core safety.
        onChange: () => {}
      };
      return;
    }
  
    controls.threeoStickers = {
      name: "threeoStickers",
      title: i18n("CONTROLS.GROUP"),
      icon: "fa-solid fa-note-sticky",
      order: getNextControlOrder(controls),
      visible: true,
      onChange: (_event, active) => {
        if (active) deactivatePlaceableLayerForStickerControl();
      },
      tools: {
        create: {
          name: "create",
          title: i18n("CONTROLS.CREATE"),
          icon: "fa-solid fa-plus",
          order: 0,
          button: true,
          visible: true,
          onChange: () => {
            createStickerFromSceneControls().catch(error => {
              console.error(i18n("LOG.CREATE_FAILED"), error);
              ui.notifications?.error?.(i18n("ERRORS.CREATE_FAILED"));
            });
          }
        },
        restoreHidden: {
          name: "restoreHidden",
          title: i18n("CONTROLS.RESTORE"),
          icon: "fa-solid fa-eye-slash",
          order: 1,
          button: true,
          visible: true,
          onChange: () => {
            showAllHiddenStickers().then(count => {
              if (count) ui.notifications?.info?.(i18n("NOTIFICATIONS.RESTORED", { count }));
              else ui.notifications?.info?.(i18n("NOTIFICATIONS.NO_HIDDEN"));
            }).catch(error => {
              console.error(i18n("LOG.RESTORE_FAILED"), error);
            });
          }
        },
        autoLayout: {
          name: "autoLayout",
          title: i18n("CONTROLS.AUTO_LAYOUT"),
          icon: "fa-solid fa-table-cells",
          order: 2,
          button: true,
          visible: true,
          onChange: () => {
            openAutomaticLayoutDialog().catch(error => {
              console.error(i18n("LOG.AUTO_LAYOUT_FAILED"), error);
            });
          }
        },
        catalog: {
          name: "catalog",
          title: i18n("CONTROLS.CATALOG"),
          icon: "fa-solid fa-list",
          order: 3,
          button: true,
          visible: true,
          onChange: () => openStickerCatalog()
        },
        collect: {
          name: "collect",
          title: i18n("CONTROLS.COLLECT"),
          icon: "fa-solid fa-object-group",
          order: 4,
          button: true,
          visible: true,
          onChange: () => {
            collectOnScreen().catch(error => {
              console.error(i18n("LOG.COLLECT_FAILED"), error);
            });
          }
        },
        visibility: {
          name: "visibility",
          title: i18n("CONTROLS.VISIBILITY"),
          icon: "fa-solid fa-eye",
          order: 5,
          toggle: true,
          active: game.settings.get(NS, SETTINGS.visible) !== false,
          visible: true,
          onChange: (_event, active) => {
            setStickersVisible(active).catch(error => {
              console.error(i18n("LOG.VISIBILITY_FAILED"), error);
            });
          }
        },
        tokenConnectors: {
          name: "tokenConnectors",
          title: i18n("CONTROLS.TOKEN_CONNECTORS"),
          icon: "fa-solid fa-code-branch",
          order: 6,
          toggle: true,
          active: areTokenConnectorsVisible(),
          visible: true,
          onChange: (_event, active) => {
            setTokenConnectorsVisible(active).catch(error => {
              console.error(i18n("LOG.TOKEN_CONNECTORS_FAILED"), error);
            });
          }
        },
        templates: {
          name: "templates",
          title: i18n("CONTROLS.TEMPLATES"),
          icon: "fa-solid fa-layer-group",
          order: 7,
          button: true,
          visible: true,
          onChange: () => {
            openTemplateManager().catch(error => {
              console.error(i18n("LOG.TEMPLATE_MANAGER_FAILED"), error);
              ui.notifications?.error?.(i18n("ERRORS.TEMPLATE_MANAGER_FAILED"));
            });
          }
        },
        openJournal: {
          name: "openJournal",
          title: i18n("CONTROLS.OPEN_JOURNAL"),
          icon: "fa-solid fa-book-open",
          order: 8,
          button: true,
          visible: true,
          onChange: () => {
            openStickerJournal().catch(error => {
              console.error(i18n("LOG.OPEN_JOURNAL_FAILED"), error);
            });
          }
        }
      }
    };
  }

  return {
    getNextControlOrder,
    refreshSceneControls,
    createStickerFromSceneControls,
    openStickerJournal,
    clearTokenHoverState,
    deactivatePlaceableLayerForStickerControl,
    findPlayerStickerPrimaryControl,
    updatePlayerStickerPrimaryControlState,
    bindPlayerStickerPrimaryControl,
    registerStickerSceneControls
  };
}
