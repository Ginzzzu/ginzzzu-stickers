import { FLAGS, NS } from "../core/constants.js";
import { moduleState } from "../core/state.js";
import {
  escapeHTML,
  getCanvasPlacements,
  getCanvasSizes,
  getStickerSceneIds,
  i18n,
  sanitizePlacementMode,
  sanitizeSceneIds,
  sanitizeScope
} from "../core/utils.js";

export function createStickerDialogs({
  createSticker,
  resolveStickerPage,
  updateSticker,
  refreshStickerCatalog,
  applyAutomaticLayout,
  getLayerStickerElements,
  ensureStickerTemplates,
  getStickerTemplates,
  resolveStickerTemplate,
  getDefaultStickerTemplate
}) {
  async function chooseStickerTemplate() {
    await ensureStickerTemplates();
    const templates = getStickerTemplates({ visibleOnly: true });
    const defaultTemplate = getDefaultStickerTemplate();
    if (!templates.length) return null;
    const buttons = templates.map(template => ({
      action: template.id,
      label: template.name,
      icon: template.icon,
      default: template.id === defaultTemplate?.id
    }));
    buttons.push({
      action: "cancel",
      label: i18n("DIALOG.TEMPLATE_CANCEL"),
      icon: "fa-solid fa-xmark"
    });

    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    if (DialogV2?.wait) {
      return DialogV2.wait({
        classes: ["ginzzzu-sticker-choice-dialog", "ginzzzu-sticker-template-dialog"],
        position: { width: 780 },
        window: { title: i18n("DIALOG.TEMPLATE_TITLE") },
        content: `<div class="ginzzzu-sticker-choice-dialog__intro"><i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i><p>${escapeHTML(i18n("DIALOG.TEMPLATE_CONTENT"))}</p></div>`,
        buttons,
        rejectClose: false,
        modal: true
      });
    }

    if (globalThis.Dialog) {
      return new Promise(resolve => {
        const legacyButtons = Object.fromEntries(buttons.map(button => [button.action, {
          icon: `<i class="${button.icon}"></i>`,
          label: button.label,
          callback: () => resolve(button.action)
        }]));
        new Dialog({
          title: i18n("DIALOG.TEMPLATE_TITLE"),
          content: `<div class="ginzzzu-sticker-choice-dialog__intro"><i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i><p>${escapeHTML(i18n("DIALOG.TEMPLATE_CONTENT"))}</p></div>`,
          classes: ["ginzzzu-sticker-choice-dialog", "ginzzzu-sticker-template-dialog"],
          buttons: legacyButtons,
          default: defaultTemplate?.id || templates[0]?.id,
          close: () => resolve(null)
        }).render(true);
      });
    }

    return defaultTemplate?.id || templates[0]?.id || null;
  }

  async function createStickerFromTemplate(templateKey = null) {
    await ensureStickerTemplates();
    const selectedKey = templateKey || await chooseStickerTemplate();
    if (!selectedKey || selectedKey === "cancel") return null;
    const template = resolveStickerTemplate(selectedKey)
      || resolveStickerTemplate("blank")
      || getDefaultStickerTemplate();
    if (!template) return null;
    return createSticker({
      name: template.stickerName,
      content: template.content,
      color: template.color,
      fontSize: template.fontSize,
      highlightColor: template.highlightColor,
      labels: template.labels,
      uiMode: template.uiMode || null,
      placementMode: "screen",
      scope: "scene",
      sceneIds: canvas?.scene?.id ? [canvas.scene.id] : [],
      canvasPlacements: {},
      tokenBinding: null,
      width: template.width,
      height: template.height
    });
  }

  async function confirmStickerDeletion(page) {
    const name = escapeHTML(page?.name || i18n("DEFAULTS.UNTITLED"));
    const message = i18n("DIALOG.DELETE_CONTENT", { name });
    const content = `
      <div class="ginzzzu-sticker-delete-dialog__body">
        <div class="ginzzzu-sticker-delete-dialog__symbol" aria-hidden="true">
          <i class="fa-solid fa-trash-can"></i>
        </div>
        <div class="ginzzzu-sticker-delete-dialog__copy">${message}</div>
      </div>
    `;
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;

    if (DialogV2?.confirm) {
      return DialogV2.confirm({
        classes: ["ginzzzu-sticker-delete-dialog"],
        position: { width: 400 },
        window: { title: i18n("DIALOG.DELETE_TITLE") },
        content,
        yes: { label: i18n("DIALOG.DELETE_YES"), icon: "fa-solid fa-trash-can" },
        no: { label: i18n("DIALOG.DELETE_NO"), icon: "fa-solid fa-xmark" },
        rejectClose: false,
        modal: true
      });
    }

    if (globalThis.Dialog) {
      return new Promise(resolve => {
        let resolved = false;
        const finish = value => {
          if (resolved) return;
          resolved = true;
          resolve(value);
        };

        new Dialog({
          title: i18n("DIALOG.DELETE_TITLE"),
          content,
          buttons: {
            delete: {
              icon: '<i class="fa-solid fa-trash-can"></i>',
              label: i18n("DIALOG.DELETE_YES"),
              callback: () => finish(true)
            },
            cancel: {
              icon: '<i class="fa-solid fa-xmark"></i>',
              label: i18n("DIALOG.DELETE_NO"),
              callback: () => finish(false)
            }
          },
          default: "cancel",
          close: () => finish(false)
        }, {
          classes: ["ginzzzu-sticker-delete-dialog"],
          width: 400
        }).render(true);
      });
    }

    return window.confirm(i18n("DIALOG.DELETE_SIMPLE", { name: page?.name || i18n("DEFAULTS.UNTITLED") }));
  }


  async function confirmStickerQuickAction(page, {
    titleKey,
    contentKey,
    confirmKey,
    icon
  }) {
    const name = escapeHTML(page?.name || i18n("DEFAULTS.UNTITLED"));
    const content = `
      <div class="ginzzzu-sticker-delete-dialog__body">
        <div class="ginzzzu-sticker-delete-dialog__symbol" aria-hidden="true">
          <i class="${icon}"></i>
        </div>
        <div class="ginzzzu-sticker-delete-dialog__copy">
          ${i18n(contentKey, { name })}
        </div>
      </div>
    `;
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;

    if (DialogV2?.confirm) {
      return DialogV2.confirm({
        classes: ["ginzzzu-sticker-confirm-dialog"],
        position: { width: 400 },
        window: { title: i18n(titleKey) },
        content,
        yes: { label: i18n(confirmKey), icon },
        no: { label: i18n("DIALOG.ACTION_CANCEL"), icon: "fa-solid fa-xmark" },
        rejectClose: false,
        modal: true
      });
    }

    if (globalThis.Dialog) {
      return new Promise(resolve => {
        let resolved = false;
        const finish = value => {
          if (resolved) return;
          resolved = true;
          resolve(value);
        };

        new Dialog({
          title: i18n(titleKey),
          content,
          buttons: {
            confirm: {
              icon: `<i class="${icon}"></i>`,
              label: i18n(confirmKey),
              callback: () => finish(true)
            },
            cancel: {
              icon: '<i class="fa-solid fa-xmark"></i>',
              label: i18n("DIALOG.ACTION_CANCEL"),
              callback: () => finish(false)
            }
          },
          default: "cancel",
          close: () => finish(false)
        }, {
          classes: ["ginzzzu-sticker-confirm-dialog"],
          width: 400
        }).render(true);
      });
    }

    return window.confirm(
      i18n(contentKey, { name: page?.name || i18n("DEFAULTS.UNTITLED") })
        .replace(/<[^>]+>/g, " ")
    );
  }

  async function confirmStopStickerShare(page) {
    return confirmStickerQuickAction(page, {
      titleKey: "DIALOG.STOP_SHARE_TITLE",
      contentKey: "DIALOG.STOP_SHARE_CONTENT",
      confirmKey: "DIALOG.STOP_SHARE_YES",
      icon: "fa-solid fa-eye-slash"
    });
  }

  async function confirmClearStickerTokenBindings(page) {
    return confirmStickerQuickAction(page, {
      titleKey: "DIALOG.CLEAR_TOKENS_TITLE",
      contentKey: "DIALOG.CLEAR_TOKENS_CONTENT",
      confirmKey: "DIALOG.CLEAR_TOKENS_YES",
      icon: "fa-solid fa-link-slash"
    });
  }

  function getSceneFolder(scene) {
    const folder = scene?.folder;
    if (!folder) return null;
    if (typeof folder === "string") return game.folders?.get?.(folder) || null;
    return folder;
  }

  function getSceneFolderDescriptor(scene) {
    const folder = getSceneFolder(scene);
    if (!folder) {
      const name = i18n("DIALOG.SCENES_NO_FOLDER");
      return { id: "", name, path: name, depth: 0 };
    }

    const ancestors = Array.isArray(folder.ancestors)
      ? [...folder.ancestors].reverse()
      : [];
    const lineage = [...ancestors, folder].filter(Boolean);
    const names = lineage.map(item => String(item.name || "")).filter(Boolean);
    return {
      id: String(folder.id || ""),
      name: String(folder.name || i18n("DIALOG.SCENES_NO_FOLDER")),
      path: names.join(" / ") || String(folder.name || ""),
      depth: Math.max(0, lineage.length - 1)
    };
  }

  function buildSceneAssignmentDialogContent(page) {
    const meta = page?.getFlag?.(NS, FLAGS.page) || {};
    const placementMode = sanitizePlacementMode(meta.placementMode);
    const canvasAnchored = placementMode === "canvas";
    const canvasPlacements = getCanvasPlacements(meta);
    const assigned = new Set(getStickerSceneIds(meta));
    if (canvasAnchored) {
      for (const sceneId of Object.keys(canvasPlacements)) assigned.add(sceneId);
    }
    const isGlobal = !canvasAnchored && sanitizeScope(meta.scope) !== "scene";
    const currentSceneId = canvas?.scene?.id || "";
    const collator = new Intl.Collator(game.i18n?.lang || undefined, { sensitivity: "base" });
    const scenes = [...(game.scenes || [])];
    const folderGroups = new Map();

    for (const scene of scenes) {
      const folder = getSceneFolderDescriptor(scene);
      const key = folder.id || "__root__";
      const group = folderGroups.get(key) || { ...folder, scenes: [] };
      group.scenes.push(scene);
      folderGroups.set(key, group);
    }

    const groups = [...folderGroups.values()]
      .sort((a, b) => {
        if (!a.id && b.id) return -1;
        if (a.id && !b.id) return 1;
        return collator.compare(a.path, b.path);
      })
      .map(group => {
        group.scenes.sort((a, b) => collator.compare(String(a.name || ""), String(b.name || "")));
        const sceneRows = group.scenes.map(scene => {
          const badges = [];
          if (scene.id === currentSceneId) badges.push(i18n("DIALOG.SCENES_CURRENT"));
          if (canvasAnchored && assigned.has(scene.id)) {
            badges.push(Object.hasOwn(canvasPlacements, scene.id)
              ? i18n("DIALOG.SCENES_PLACED")
              : i18n("DIALOG.SCENES_NOT_PLACED"));
          }
          const searchText = `${scene.name || ""} ${group.path}`.toLocaleLowerCase(game.i18n?.lang || undefined);
          return `
            <label class="threeo-sticker-scenes__scene" data-scene-row data-search="${escapeHTML(searchText)}">
              <input type="checkbox" name="sceneIds" value="${escapeHTML(scene.id)}" ${assigned.has(scene.id) ? "checked" : ""}>
              <span>${escapeHTML(scene.name || i18n("DEFAULTS.UNTITLED"))}</span>
              ${badges.map(badge => `<span class="threeo-sticker-scenes__current">${escapeHTML(badge)}</span>`).join("")}
            </label>
          `;
        }).join("");

        return `
          <section class="threeo-sticker-scenes__folder" data-scene-folder style="--threeo-scene-folder-indent:${group.depth * 12}px">
            <div class="threeo-sticker-scenes__folder-title" title="${escapeHTML(group.path)}">
              <i class="fa-solid ${group.id ? "fa-folder-open" : "fa-folder-minus"}" aria-hidden="true"></i>
              <span>${escapeHTML(group.name)}</span>
            </div>
            <div class="threeo-sticker-scenes__folder-scenes">${sceneRows}</div>
          </section>
        `;
      }).join("");

    const scopeControls = canvasAnchored
      ? `
        <input type="hidden" name="scope" value="scene">
        <div class="threeo-sticker-scenes__mode">
          <span><i class="fa-solid fa-thumbtack" aria-hidden="true"></i>${escapeHTML(i18n("DIALOG.SCENES_CANVAS_ONLY"))}</span>
        </div>
      `
      : `
        <label class="threeo-sticker-scenes__mode">
          <input type="radio" name="scope" value="global" ${isGlobal ? "checked" : ""}>
          <span><i class="fa-solid fa-globe" aria-hidden="true"></i>${escapeHTML(i18n("DIALOG.SCENES_GLOBAL"))}</span>
        </label>
        <label class="threeo-sticker-scenes__mode">
          <input type="radio" name="scope" value="scene" ${isGlobal ? "" : "checked"}>
          <span><i class="fa-solid fa-clapperboard" aria-hidden="true"></i>${escapeHTML(i18n("DIALOG.SCENES_SELECTED"))}</span>
        </label>
      `;

    return `
      <div class="threeo-sticker-scenes" data-current-scene-id="${escapeHTML(currentSceneId)}" data-placement-mode="${placementMode}">
        <p class="threeo-sticker-scenes__hint">${escapeHTML(i18n(canvasAnchored ? "DIALOG.SCENES_CONTENT_CANVAS" : "DIALOG.SCENES_CONTENT"))}</p>
        ${scopeControls}
        ${scenes.length ? `
          <label class="threeo-sticker-scenes__search">
            <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
            <input type="search" data-role="scene-search" placeholder="${escapeHTML(i18n("DIALOG.SCENES_SEARCH"))}" autocomplete="off">
          </label>
        ` : ""}
        <div class="threeo-sticker-scenes__list">
          ${groups || `<div class="threeo-sticker-scenes__empty">${escapeHTML(i18n("DIALOG.SCENES_EMPTY"))}</div>`}
          <div class="threeo-sticker-scenes__empty" data-scene-search-empty hidden>${escapeHTML(i18n("DIALOG.SCENES_SEARCH_EMPTY"))}</div>
        </div>
      </div>
    `;
  }

  function handleSceneAssignmentSearch(event) {
    const input = event.target?.closest?.('[data-role="scene-search"]');
    if (!input) return;
    const root = input.closest(".threeo-sticker-scenes");
    if (!root) return;
    const query = String(input.value || "").trim().toLocaleLowerCase(game.i18n?.lang || undefined);
    let visibleRows = 0;

    for (const folder of root.querySelectorAll("[data-scene-folder]")) {
      let folderVisible = false;
      for (const row of folder.querySelectorAll("[data-scene-row]")) {
        const matches = !query || String(row.dataset.search || "").includes(query);
        row.hidden = !matches;
        if (matches) {
          folderVisible = true;
          visibleRows += 1;
        }
      }
      folder.hidden = !folderVisible;
    }

    const empty = root.querySelector("[data-scene-search-empty]");
    if (empty) empty.hidden = !query || visibleRows > 0;
  }

  function handleSceneAssignmentAutoMode(event) {
    const root = event.target?.closest?.(".threeo-sticker-scenes");
    if (!root) return;
    const canvasAnchored = sanitizePlacementMode(root.dataset.placementMode) === "canvas";
    const globalRadio = root.querySelector('input[name="scope"][value="global"]');
    const sceneRadio = root.querySelector('input[name="scope"][value="scene"]');
    const sceneChecks = [...root.querySelectorAll('input[name="sceneIds"]')];
    const checked = sceneChecks.filter(input => input.checked);

    if (event.target.matches('input[name="sceneIds"]')) {
      if (canvasAnchored) {
        if (!checked.length) event.target.checked = true;
        return;
      }
      if (checked.length && sceneRadio) sceneRadio.checked = true;
      else if (globalRadio) globalRadio.checked = true;
      return;
    }

    if (event.target === globalRadio && globalRadio?.checked) {
      for (const input of sceneChecks) input.checked = false;
      return;
    }

    if (event.target === sceneRadio && sceneRadio?.checked && !checked.length) {
      const currentSceneId = root.dataset.currentSceneId || "";
      const preferred = sceneChecks.find(input => input.value === currentSceneId) || sceneChecks[0];
      if (preferred) preferred.checked = true;
    }
  }

  function readSceneAssignmentForm(form) {
    if (!form) return null;
    const root = form.querySelector?.(".threeo-sticker-scenes") || form.closest?.(".threeo-sticker-scenes") || form;
    const canvasAnchored = sanitizePlacementMode(root?.dataset?.placementMode) === "canvas";
    const sceneIds = [...form.querySelectorAll('input[name="sceneIds"]:checked')]
      .map(input => input.value)
      .filter(Boolean);
    if (canvasAnchored) return sceneIds.length ? { scope: "scene", sceneIds } : null;
    let scope = sceneIds.length ? "scene" : sanitizeScope(form.elements?.scope?.value);
    if (scope === "scene" && !sceneIds.length) scope = "global";
    return { scope, sceneIds: scope === "scene" ? sceneIds : [] };
  }

  async function openStickerSceneDialog(pageOrId) {
    const page = resolveStickerPage(pageOrId);
    if (!page) throw new Error(i18n("ERRORS.PAGE_NOT_FOUND"));
    const content = buildSceneAssignmentDialogContent(page);
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    let result = null;

    document.addEventListener("change", handleSceneAssignmentAutoMode, true);
    document.addEventListener("input", handleSceneAssignmentSearch, true);
    try {
      if (DialogV2?.wait) {
        result = await DialogV2.wait({
          classes: ["threeo-sticker-scenes-dialog"],
          window: { title: i18n("DIALOG.SCENES_TITLE", { name: page.name || i18n("DEFAULTS.UNTITLED") }) },
          content,
          buttons: [{
            action: "save",
            label: i18n("DIALOG.SCENES_SAVE"),
            icon: "fa-solid fa-check",
            default: true,
            callback: (_event, button) => readSceneAssignmentForm(button.form)
          }, {
            action: "cancel",
            label: i18n("DIALOG.SCENES_CANCEL"),
            icon: "fa-solid fa-xmark"
          }],
          rejectClose: false,
          modal: true
        });
      } else if (globalThis.Dialog) {
        result = await new Promise(resolve => {
          new Dialog({
            title: i18n("DIALOG.SCENES_TITLE", { name: page.name || i18n("DEFAULTS.UNTITLED") }),
            content,
            buttons: {
              save: {
                icon: '<i class="fa-solid fa-check"></i>',
                label: i18n("DIALOG.SCENES_SAVE"),
                callback: html => resolve(readSceneAssignmentForm(html?.[0]?.querySelector("form") || html?.[0]))
              },
              cancel: {
                icon: '<i class="fa-solid fa-xmark"></i>',
                label: i18n("DIALOG.SCENES_CANCEL"),
                callback: () => resolve(null)
              }
            },
            default: "save",
            close: () => resolve(null)
          }).render(true);
        });
      }
    } finally {
      document.removeEventListener("change", handleSceneAssignmentAutoMode, true);
      document.removeEventListener("input", handleSceneAssignmentSearch, true);
    }

    if (!result || typeof result !== "object") return null;
    const meta = page.getFlag(NS, FLAGS.page) || {};
    if (sanitizePlacementMode(meta.placementMode) === "canvas") {
      const assigned = new Set(sanitizeSceneIds(result.sceneIds));
      result = {
        scope: "scene",
        sceneIds: [...assigned],
        canvasPlacements: Object.fromEntries(
          Object.entries(getCanvasPlacements(meta)).filter(([sceneId]) => assigned.has(sceneId))
        ),
        canvasSizes: Object.fromEntries(
          Object.entries(getCanvasSizes(meta)).filter(([sceneId]) => assigned.has(sceneId))
        )
      };
    }
    await updateSticker(page, result);
    ui.notifications?.info?.(i18n("NOTIFICATIONS.SCENES_UPDATED"));
    refreshStickerCatalog();
    return result;
  }

  async function chooseAutomaticLayoutMode() {
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    const buttons = [
      { action: "left", label: i18n("DIALOG.AUTO_LAYOUT_LEFT"), icon: "fa-solid fa-align-left" },
      { action: "top", label: i18n("DIALOG.AUTO_LAYOUT_TOP"), icon: "fa-solid fa-arrow-up" },
      { action: "bottom", label: i18n("DIALOG.AUTO_LAYOUT_BOTTOM"), icon: "fa-solid fa-arrow-down" },
      { action: "right", label: i18n("DIALOG.AUTO_LAYOUT_RIGHT"), icon: "fa-solid fa-align-right" },
      { action: "grid", label: i18n("DIALOG.AUTO_LAYOUT_GRID"), icon: "fa-solid fa-table-cells", default: true },
      { action: "cascade", label: i18n("DIALOG.AUTO_LAYOUT_CASCADE"), icon: "fa-solid fa-layer-group" },
      { action: "cancel", label: i18n("DIALOG.AUTO_LAYOUT_CANCEL"), icon: "fa-solid fa-xmark" }
    ];

    if (DialogV2?.wait) {
      return DialogV2.wait({
        classes: ["ginzzzu-sticker-choice-dialog", "ginzzzu-sticker-layout-dialog"],
        position: { width: 780 },
        window: { title: i18n("DIALOG.AUTO_LAYOUT_TITLE") },
        content: `<div class="ginzzzu-sticker-choice-dialog__intro"><i class="fa-solid fa-table-cells-large" aria-hidden="true"></i><p>${escapeHTML(i18n("DIALOG.AUTO_LAYOUT_CONTENT"))}</p></div>`,
        buttons,
        rejectClose: false,
        modal: true
      });
    }

    if (globalThis.Dialog) {
      return new Promise(resolve => {
        const legacyButtons = Object.fromEntries(buttons.map(button => [button.action, {
          icon: `<i class="${button.icon}"></i>`,
          label: button.label,
          callback: () => resolve(button.action)
        }]));
        new Dialog({
          title: i18n("DIALOG.AUTO_LAYOUT_TITLE"),
          content: `<div class="ginzzzu-sticker-choice-dialog__intro"><i class="fa-solid fa-table-cells-large" aria-hidden="true"></i><p>${escapeHTML(i18n("DIALOG.AUTO_LAYOUT_CONTENT"))}</p></div>`,
          classes: ["ginzzzu-sticker-choice-dialog", "ginzzzu-sticker-layout-dialog"],
          buttons: legacyButtons,
          default: "grid",
          close: () => resolve(null)
        }).render(true);
      });
    }

    return "grid";
  }

  async function openAutomaticLayoutDialog() {
    const selectionSnapshot = new Set(moduleState.selection.ids);
    const mode = await chooseAutomaticLayoutMode();
    if (!mode || mode === "cancel") return 0;

    moduleState.selection.ids.clear();
    for (const pageId of selectionSnapshot) {
      if (resolveStickerPage(pageId)) moduleState.selection.ids.add(pageId);
    }
    for (const element of getLayerStickerElements()) {
      const selected = moduleState.selection.ids.has(element.dataset.pageId);
      element.classList.toggle("is-selected", selected);
      element.setAttribute("aria-selected", selected ? "true" : "false");
    }
    return applyAutomaticLayout(mode);
  }

  return {
    chooseStickerTemplate,
    createStickerFromTemplate,
    confirmStickerDeletion,
    confirmStopStickerShare,
    confirmClearStickerTokenBindings,
    getSceneFolder,
    getSceneFolderDescriptor,
    buildSceneAssignmentDialogContent,
    handleSceneAssignmentSearch,
    handleSceneAssignmentAutoMode,
    readSceneAssignmentForm,
    openStickerSceneDialog,
    chooseAutomaticLayoutMode,
    openAutomaticLayoutDialog
  };
}
