import { getSceneLevels, getSceneLevelLabel, sanitizeSceneLevels } from "../data/scene-levels.js";
import { FLAGS, NS } from "../core/constants.js";
import { moduleState } from "../core/state.js";
import {
  escapeHTML,
  getCanvasPlacements,
  getCanvasSizes,
  getStickerSceneIds,
  i18n,
  isGM,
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

  async function buildSceneAssignmentDialogContent(page) {
    const meta = page?.getFlag?.(NS, FLAGS.page) || {};
    const placementMode = sanitizePlacementMode(meta.placementMode);
    const canvasAnchored = placementMode === "canvas";
    const canvasPlacements = getCanvasPlacements(meta);
    const assigned = new Set(getStickerSceneIds(meta));
    if (canvasAnchored) for (const id of Object.keys(canvasPlacements)) assigned.add(id);
    const sceneLevels = sanitizeSceneLevels(meta.sceneLevels, [...assigned]);
    const currentSceneId = globalThis.canvas?.scene?.id || "";
    const collator = new Intl.Collator(game.i18n?.lang || undefined, { sensitivity: "base" });
    const folderGroups = new Map();
    for (const scene of game.scenes || []) {
      const folder = getSceneFolderDescriptor(scene);
      const group = folderGroups.get(folder.id) || { ...folder, indent: folder.depth * 12, scenes: [] };
      const levels = getSceneLevels(scene);
      const restricted = Object.hasOwn(sceneLevels, scene.id);
      group.scenes.push({
        id: scene.id, name: scene.name || i18n("DEFAULTS.UNTITLED"), assigned: assigned.has(scene.id),
        current: scene.id === currentSceneId, restricted,
        showLevels: assigned.has(scene.id) && (levels.length > 0 || restricted),
        levelCount: levels.length, levelLabel: getSceneLevelLabel(meta, scene),
        placementLabel: canvasAnchored && assigned.has(scene.id)
          ? i18n(Object.hasOwn(canvasPlacements, scene.id) ? "DIALOG.SCENES_PLACED" : "DIALOG.SCENES_NOT_PLACED") : "",
        search: [scene.name, folder.path, ...levels.map(level => level.name)].join(" ").toLocaleLowerCase(game.i18n?.lang || undefined),
        levels: levels.map(level => ({ id: level.id, name: level.name,
          checked: sceneLevels[scene.id]?.includes(level.id), current: scene.id === currentSceneId && level.id === globalThis.canvas?.level?.id })),
        missing: (sceneLevels[scene.id] || []).filter(id => !scene.levels?.has(id))
      });
      folderGroups.set(folder.id, group);
    }
    const groups = [...folderGroups.values()].sort((a, b) => !a.id ? -1 : !b.id ? 1 : collator.compare(a.path, b.path));
    for (const group of groups) group.scenes.sort((a, b) => collator.compare(a.name, b.name));
    return foundry.applications.handlebars.renderTemplate('modules/' + NS + '/templates/scene-assignment.hbs', {
      groups, currentSceneId, placementMode, canvasAnchored,
      isGlobal: !canvasAnchored && sanitizeScope(meta.scope) !== "scene",
      canUseCurrentLevel: !!currentSceneId && !!globalThis.canvas?.level?.id,
      hint: i18n(canvasAnchored ? "DIALOG.SCENES_CONTENT_CANVAS" : "DIALOG.SCENES_CONTENT")
    });
  }

  function syncSceneLevelControls(root) {
    for (const row of root.querySelectorAll('[data-scene-row]')) {
      const assigned = row.querySelector('input[name="sceneIds"]').checked;
      const details = row.querySelector('[data-level-details]');
      const restricted = row.querySelector('[data-level-mode]:checked')?.value === 'selected';
      details.hidden = !assigned || (Number(row.dataset.levelCount) === 0 && !restricted);
      const checks = [...row.querySelectorAll('[data-level-id]')];
      for (const check of checks) check.disabled = !assigned || !restricted;
      const ids = checks.filter(input => input.checked).map(input => input.value);
      const scene = game.scenes.get(row.dataset.sceneId);
      row.querySelector('[data-level-summary]').textContent = getSceneLevelLabel({ scope: 'scene', sceneIds: [scene.id],
        sceneLevels: restricted ? { [scene.id]: ids } : {} }, scene);
    }
  }

  function handleCurrentSceneLevel(event) {
    const button = event.target?.closest?.('[data-action="current-scene-level"]');
    if (!button) return;
    const root = button.closest('.threeo-sticker-scenes');
    const sceneId = globalThis.canvas?.scene?.id, levelId = globalThis.canvas?.level?.id;
    if (!sceneId || !levelId) return;
    for (const row of root.querySelectorAll('[data-scene-row]')) {
      const current = row.dataset.sceneId === sceneId;
      row.querySelector('input[name="sceneIds"]').checked = current;
      if (!current) continue;
      row.querySelector('[data-level-mode][value="selected"]').checked = true;
      for (const input of row.querySelectorAll('[data-level-id]')) input.checked = input.value === levelId;
      row.querySelector('details').open = true;
    }
    const mode = root.querySelector('input[name="scope"][value="scene"]');
    if (mode) mode.checked = true;
    const search = root.querySelector('[data-role="scene-search"]');
    search.value = '';
    handleSceneAssignmentSearch({ target: search });
    syncSceneLevelControls(root);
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
    const levelInput = event.target.closest('[data-level-id]');
    if (levelInput) levelInput.closest('[data-scene-row]').querySelector('[data-level-mode][value="selected"]').checked = true;
    const canvasAnchored = sanitizePlacementMode(root.dataset.placementMode) === "canvas";
    const globalRadio = root.querySelector('input[name="scope"][value="global"]');
    const sceneRadio = root.querySelector('input[name="scope"][value="scene"]');
    const sceneChecks = [...root.querySelectorAll('input[name="sceneIds"]')];
    const checked = sceneChecks.filter(input => input.checked);

    if (event.target.matches('input[name="sceneIds"]')) {
      if (canvasAnchored) {
        if (!checked.length) event.target.checked = true;
        syncSceneLevelControls(root);
        return;
      }
      if (checked.length && sceneRadio) sceneRadio.checked = true;
      else if (globalRadio) globalRadio.checked = true;
      syncSceneLevelControls(root);
      return;
    }

    if (event.target === globalRadio && globalRadio?.checked) {
      for (const input of sceneChecks) input.checked = false;
      syncSceneLevelControls(root);
      return;
    }

    if (event.target === sceneRadio && sceneRadio?.checked && !checked.length) {
      const currentSceneId = root.dataset.currentSceneId || "";
      const preferred = sceneChecks.find(input => input.value === currentSceneId) || sceneChecks[0];
      if (preferred) preferred.checked = true;
    }
    syncSceneLevelControls(root);
  }

  function readSceneAssignmentForm(form) {
    if (!form) return null;
    const root = form.querySelector?.(".threeo-sticker-scenes") || form.closest?.(".threeo-sticker-scenes") || form;
    const canvasAnchored = sanitizePlacementMode(root?.dataset?.placementMode) === "canvas";
    const sceneIds = [...form.querySelectorAll('input[name="sceneIds"]:checked')]
      .map(input => input.value)
      .filter(Boolean);
    const sceneLevels = {};
    for (const row of root.querySelectorAll("[data-scene-row]")) {
      if (sceneIds.includes(row.dataset.sceneId) && row.querySelector("[data-level-mode]:checked")?.value === "selected") {
        sceneLevels[row.dataset.sceneId] = [...row.querySelectorAll("[data-level-id]:checked")].map(input => input.value);
      }
    }
    if (canvasAnchored) return sceneIds.length ? { scope: "scene", sceneIds, sceneLevels } : null;
    let scope = sceneIds.length ? "scene" : sanitizeScope(form.elements?.scope?.value);
    if (scope === "scene" && !sceneIds.length) scope = "global";
    return { scope, sceneIds: scope === "scene" ? sceneIds : [], sceneLevels: scope === "scene" ? sceneLevels : {} };
  }

  async function openStickerSceneDialog(pageOrId) {
    const page = resolveStickerPage(pageOrId);
    if (!page) throw new Error(i18n("ERRORS.PAGE_NOT_FOUND"));
    if (!isGM() || !page.canUserModify?.(game.user, 'update')) {
      ui.notifications?.warn?.(i18n('ERRORS.GM_ONLY_STICKERS'));
      return null;
    }
    const content = await buildSceneAssignmentDialogContent(page);
    let result = await foundry.applications.api.DialogV2.wait({
      classes: ['threeo-sticker-scenes-dialog'],
      position: { width: 560 },
      window: { title: i18n('DIALOG.SCENES_TITLE', { name: page.name || i18n('DEFAULTS.UNTITLED') }) },
      content,
      render: (_event, dialog) => {
        const root = dialog.element.querySelector('.threeo-sticker-scenes');
        root.addEventListener('change', handleSceneAssignmentAutoMode);
        root.addEventListener('input', handleSceneAssignmentSearch);
        root.addEventListener('click', handleCurrentSceneLevel);
      },
      buttons: [{ action: 'save', label: i18n('DIALOG.SCENES_SAVE'), icon: 'fa-solid fa-check', default: true,
        callback: (_event, button) => readSceneAssignmentForm(button.form)
      }, { action: 'cancel', label: i18n('DIALOG.SCENES_CANCEL'), icon: 'fa-solid fa-xmark' }],
      rejectClose: false, modal: true
    });

    if (!result || typeof result !== "object") return null;
    const meta = page.getFlag(NS, FLAGS.page) || {};
    if (sanitizePlacementMode(meta.placementMode) === "canvas") {
      const assigned = new Set(sanitizeSceneIds(result.sceneIds));
      result = {
        scope: "scene",
        sceneIds: [...assigned],
        sceneLevels: result.sceneLevels,
        canvasPlacements: Object.fromEntries(
          Object.entries(getCanvasPlacements(meta)).filter(([sceneId]) => assigned.has(sceneId))
        ),
        canvasSizes: Object.fromEntries(
          Object.entries(getCanvasSizes(meta)).filter(([sceneId]) => assigned.has(sceneId))
        )
      };
    }
    const updated = await updateSticker(page, result);
    if (!updated) return null;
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
