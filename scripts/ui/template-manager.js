import { escapeHTML, i18n, isGM } from "../core/utils.js";

function getDialogRoot(value) {
  if (value instanceof HTMLElement) return value;
  if (value?.element instanceof HTMLElement) return value.element;
  if (value?.[0] instanceof HTMLElement) return value[0];
  return null;
}

export function createStickerTemplateManager({
  resolveStickerPage,
  ensureStickerTemplates,
  getStickerTemplates,
  findTemplateByName,
  createCustomTemplate,
  overwriteCustomTemplate,
  deleteCustomTemplate,
  applyTemplateManagerChanges
}) {
  async function promptTemplateName(page) {
    const fieldName = "ginzzzu-template-name";
    const defaultName = String(page?.name || "").trim();
    const content = `
      <div class="threeo-template-name-dialog">
        <label>
          <span>${escapeHTML(i18n("DIALOG.TEMPLATE_NAME_LABEL"))}</span>
          <input type="text" name="${fieldName}" value="${escapeHTML(defaultName)}" autocomplete="off" autofocus>
        </label>
        <p class="hint">${escapeHTML(i18n("DIALOG.TEMPLATE_NAME_HINT"))}</p>
      </div>
    `;
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    if (DialogV2?.prompt) {
      return DialogV2.prompt({
        classes: ["ginzzzu-sticker-confirm-dialog", "ginzzzu-sticker-template-name-dialog"],
        position: { width: 400 },
        window: { title: i18n("DIALOG.TEMPLATE_SAVE_TITLE") },
        content,
        ok: {
          label: i18n("DIALOG.TEMPLATE_SAVE"),
          icon: "fa-solid fa-bookmark",
          callback: (_event, button) => String(button?.form?.elements?.[fieldName]?.value || "").trim()
        },
        rejectClose: false,
        modal: true
      });
    }

    if (globalThis.Dialog?.prompt) {
      return Dialog.prompt({
        title: i18n("DIALOG.TEMPLATE_SAVE_TITLE"),
        content,
        label: i18n("DIALOG.TEMPLATE_SAVE"),
        callback: html => String(html.find(`input[name="${fieldName}"]`).val() || "").trim(),
        rejectClose: false
      }, {
        classes: ["ginzzzu-sticker-confirm-dialog", "ginzzzu-sticker-template-name-dialog"],
        width: 400
      });
    }

    return String(window.prompt(i18n("DIALOG.TEMPLATE_NAME_LABEL"), defaultName) || "").trim();
  }

  async function confirmTemplateOverwrite(template) {
    const content = `
      <div class="ginzzzu-sticker-delete-dialog__body">
        <div class="ginzzzu-sticker-delete-dialog__symbol" aria-hidden="true">
          <i class="fa-solid fa-rotate"></i>
        </div>
        <div class="ginzzzu-sticker-delete-dialog__copy">
          ${i18n("DIALOG.TEMPLATE_OVERWRITE_CONTENT", { name: escapeHTML(template?.name || "") })}
        </div>
      </div>
    `;
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    if (DialogV2?.confirm) {
      return DialogV2.confirm({
        classes: ["ginzzzu-sticker-confirm-dialog"],
        position: { width: 420 },
        window: { title: i18n("DIALOG.TEMPLATE_OVERWRITE_TITLE") },
        content,
        yes: { label: i18n("DIALOG.TEMPLATE_OVERWRITE_YES"), icon: "fa-solid fa-rotate" },
        no: { label: i18n("DIALOG.TEMPLATE_CANCEL"), icon: "fa-solid fa-xmark" },
        rejectClose: false,
        modal: true
      });
    }

    if (globalThis.Dialog) {
      return new Promise(resolve => {
        let settled = false;
        const finish = value => {
          if (settled) return;
          settled = true;
          resolve(value);
        };
        new Dialog({
          title: i18n("DIALOG.TEMPLATE_OVERWRITE_TITLE"),
          content,
          buttons: {
            overwrite: {
              icon: '<i class="fa-solid fa-rotate"></i>',
              label: i18n("DIALOG.TEMPLATE_OVERWRITE_YES"),
              callback: () => finish(true)
            },
            cancel: {
              icon: '<i class="fa-solid fa-xmark"></i>',
              label: i18n("DIALOG.TEMPLATE_CANCEL"),
              callback: () => finish(false)
            }
          },
          default: "cancel",
          close: () => finish(false)
        }, {
          classes: ["ginzzzu-sticker-confirm-dialog"],
          width: 420
        }).render(true);
      });
    }

    return window.confirm(i18n("DIALOG.TEMPLATE_OVERWRITE_SIMPLE", { name: template?.name || "" }));
  }


  async function confirmTemplateDeletion(template) {
    const name = escapeHTML(template?.name || "");
    const content = `
      <div class="ginzzzu-sticker-delete-dialog__body">
        <div class="ginzzzu-sticker-delete-dialog__symbol" aria-hidden="true">
          <i class="fa-solid fa-trash-can"></i>
        </div>
        <div class="ginzzzu-sticker-delete-dialog__copy">
          ${i18n("DIALOG.TEMPLATE_MANAGER_DELETE_CONTENT", { name })}
        </div>
      </div>
    `;
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    if (DialogV2?.confirm) {
      return DialogV2.confirm({
        classes: ["ginzzzu-sticker-delete-dialog"],
        position: { width: 400 },
        window: { title: i18n("DIALOG.TEMPLATE_MANAGER_DELETE_TITLE") },
        content,
        yes: { label: i18n("DIALOG.TEMPLATE_MANAGER_DELETE_YES"), icon: "fa-solid fa-trash-can" },
        no: { label: i18n("DIALOG.TEMPLATE_MANAGER_CANCEL"), icon: "fa-solid fa-xmark" },
        rejectClose: false,
        modal: true
      });
    }

    if (globalThis.Dialog) {
      return new Promise(resolve => {
        let settled = false;
        const finish = value => {
          if (settled) return;
          settled = true;
          resolve(value);
        };
        new Dialog({
          title: i18n("DIALOG.TEMPLATE_MANAGER_DELETE_TITLE"),
          content,
          buttons: {
            delete: {
              icon: '<i class="fa-solid fa-trash-can"></i>',
              label: i18n("DIALOG.TEMPLATE_MANAGER_DELETE_YES"),
              callback: () => finish(true)
            },
            cancel: {
              icon: '<i class="fa-solid fa-xmark"></i>',
              label: i18n("DIALOG.TEMPLATE_MANAGER_CANCEL"),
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

    return window.confirm(i18n("DIALOG.TEMPLATE_MANAGER_DELETE_SIMPLE", { name: template?.name || "" }));
  }

  async function saveStickerAsTemplate(pageOrId) {
    if (!isGM()) return null;
    const page = resolveStickerPage(pageOrId);
    if (!page) return null;
    await ensureStickerTemplates();

    const name = await promptTemplateName(page);
    if (!name) return null;
    const existing = findTemplateByName(name);
    if (existing?.source === "builtin") {
      ui.notifications?.warn?.(i18n("ERRORS.TEMPLATE_BUILTIN_NAME", { name: existing.name }));
      return null;
    }

    if (existing?.source === "custom") {
      const confirmed = await confirmTemplateOverwrite(existing);
      if (!confirmed) return null;
      const updated = await overwriteCustomTemplate(existing, page);
      ui.notifications?.info?.(i18n("NOTIFICATIONS.TEMPLATE_UPDATED", { name: existing.name }));
      return updated;
    }

    const result = await createCustomTemplate(page, name);
    if (result?.status === "exists") {
      if (result.template?.source === "builtin") {
        ui.notifications?.warn?.(i18n("ERRORS.TEMPLATE_BUILTIN_NAME", { name: result.template.name }));
        return null;
      }
      const confirmed = await confirmTemplateOverwrite(result.template);
      if (!confirmed) return null;
      const updated = await overwriteCustomTemplate(result.template, page);
      ui.notifications?.info?.(i18n("NOTIFICATIONS.TEMPLATE_UPDATED", { name: result.template.name }));
      return updated;
    }

    ui.notifications?.info?.(i18n("NOTIFICATIONS.TEMPLATE_CREATED", { name }));
    return result?.template || null;
  }

  function buildTemplateManagerContent(templates) {
    const rows = templates.map(template => {
      const isCustom = template.source === "custom";
      return `
        <div class="threeo-template-manager__row${isCustom ? " is-custom" : " is-builtin"}"
             data-template-id="${escapeHTML(template.id)}" draggable="true">
          <button type="button" class="threeo-template-manager__drag" title="${escapeHTML(i18n("DIALOG.TEMPLATE_MANAGER_DRAG"))}" aria-label="${escapeHTML(i18n("DIALOG.TEMPLATE_MANAGER_DRAG"))}">
            <i class="fa-solid fa-grip-vertical" aria-hidden="true"></i>
          </button>
          <i class="threeo-template-manager__icon ${escapeHTML(template.icon)}" aria-hidden="true"></i>
          ${isCustom ? `
            <label class="threeo-template-manager__name">
              <span class="sr-only">${escapeHTML(i18n("DIALOG.TEMPLATE_NAME_LABEL"))}</span>
              <input type="text" data-template-name value="${escapeHTML(template.name)}" autocomplete="off">
              <small>${escapeHTML(i18n("DIALOG.TEMPLATE_MANAGER_CUSTOM"))}</small>
            </label>
          ` : `
            <div class="threeo-template-manager__name">
              <span class="threeo-template-manager__name-text" data-template-name>${escapeHTML(template.name)}</span>
              <small>${escapeHTML(i18n("DIALOG.TEMPLATE_MANAGER_BUILTIN"))}</small>
            </div>
          `}
          <label class="threeo-template-manager__toggle" title="${escapeHTML(i18n("DIALOG.TEMPLATE_MANAGER_VISIBLE"))}">
            <input type="checkbox" data-template-visible ${template.visible ? "checked" : ""}>
            <span>${escapeHTML(i18n("DIALOG.TEMPLATE_MANAGER_VISIBLE"))}</span>
          </label>
          ${isCustom ? `
            <button type="button" class="threeo-template-manager__delete" title="${escapeHTML(i18n("DIALOG.TEMPLATE_MANAGER_DELETE"))}" aria-label="${escapeHTML(i18n("DIALOG.TEMPLATE_MANAGER_DELETE"))}">
              <i class="fa-solid fa-trash" aria-hidden="true"></i>
            </button>
          ` : '<span class="threeo-template-manager__delete-placeholder" aria-hidden="true"></span>'}
        </div>
      `;
    }).join("");

    return `
      <div class="threeo-template-manager">
        <div class="ginzzzu-sticker-choice-dialog__intro">
          <i class="fa-solid fa-layer-group" aria-hidden="true"></i>
          <p>${escapeHTML(i18n("DIALOG.TEMPLATE_MANAGER_CONTENT"))}</p>
        </div>
        <div class="threeo-template-manager__head" aria-hidden="true">
          <span></span><span></span><span>${escapeHTML(i18n("DIALOG.TEMPLATE_MANAGER_NAME"))}</span>
          <span>${escapeHTML(i18n("DIALOG.TEMPLATE_MANAGER_VISIBLE"))}</span><span></span>
        </div>
        <div class="threeo-template-manager__list" data-template-list>${rows}</div>
        <p class="threeo-template-manager__hint">${escapeHTML(i18n("DIALOG.TEMPLATE_MANAGER_HINT"))}</p>
      </div>
    `;
  }

  function bindTemplateManagerInteractions(root) {
    const list = root?.querySelector?.("[data-template-list]");
    if (!list || list.dataset.templateManagerBound === "true") return;
    list.dataset.templateManagerBound = "true";
    let draggedRow = null;
    let dragArmedRow = null;

    list.addEventListener("pointerdown", event => {
      const handle = event.target.closest?.(".threeo-template-manager__drag");
      dragArmedRow = handle?.closest?.(".threeo-template-manager__row") || null;
    });

    list.addEventListener("dragstart", event => {
      const row = event.target.closest?.(".threeo-template-manager__row");
      if (!row || row !== dragArmedRow) {
        event.preventDefault();
        dragArmedRow = null;
        return;
      }
      draggedRow = row;
      row.classList.add("is-dragging");
      event.dataTransfer?.setData?.("text/plain", row.dataset.templateId || "");
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    });

    list.addEventListener("dragover", event => {
      if (!draggedRow) return;
      const target = event.target.closest?.(".threeo-template-manager__row");
      if (!target || target === draggedRow) return;
      event.preventDefault();
      const rect = target.getBoundingClientRect();
      const insertAfter = event.clientY > rect.top + (rect.height / 2);
      list.insertBefore(draggedRow, insertAfter ? target.nextSibling : target);
    });

    list.addEventListener("drop", event => {
      if (draggedRow) event.preventDefault();
    });

    list.addEventListener("dragend", () => {
      draggedRow?.classList.remove("is-dragging");
      draggedRow = null;
      dragArmedRow = null;
    });

    list.addEventListener("click", async event => {
      const deleteButton = event.target.closest?.(".threeo-template-manager__delete");
      if (!deleteButton) return;
      event.preventDefault();
      const row = deleteButton.closest(".threeo-template-manager__row");
      if (!row) return;
      const nameControl = row.querySelector("[data-template-name]");
      const name = String(nameControl?.value ?? nameControl?.textContent ?? "").trim();
      deleteButton.disabled = true;
      const confirmed = await confirmTemplateDeletion({ name });
      if (!confirmed) {
        deleteButton.disabled = false;
        return;
      }
      try {
        const deleted = await deleteCustomTemplate(row.dataset.templateId);
        if (!deleted) throw new Error(i18n("ERRORS.TEMPLATE_MANAGER_FAILED"));
        row.remove();
      } catch (error) {
        console.error(i18n("LOG.TEMPLATE_MANAGER_FAILED"), error);
        ui.notifications?.error?.(error?.message || i18n("ERRORS.TEMPLATE_MANAGER_FAILED"));
        if (deleteButton.isConnected) deleteButton.disabled = false;
      }
    });
  }

  function readTemplateManagerState(root) {
    const rows = [...root.querySelectorAll(".threeo-template-manager__row")];
    return {
      entries: rows.map(row => {
        const nameControl = row.querySelector("[data-template-name]");
        return {
          id: row.dataset.templateId,
          name: String(nameControl?.value ?? nameControl?.textContent ?? "").trim(),
          visible: row.querySelector("[data-template-visible]")?.checked !== false
        };
      })
    };
  }

  async function waitForTemplateManager(templates) {
    const content = buildTemplateManagerContent(templates);
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    if (DialogV2?.wait) {
      return DialogV2.wait({
        classes: ["ginzzzu-sticker-choice-dialog", "ginzzzu-sticker-template-manager-dialog"],
        position: { width: 780 },
        window: { title: i18n("DIALOG.TEMPLATE_MANAGER_TITLE") },
        content,
        buttons: [
          {
            action: "save",
            label: i18n("DIALOG.TEMPLATE_MANAGER_SAVE"),
            icon: "fa-solid fa-floppy-disk",
            default: true,
            callback: (_event, _button, dialog) => readTemplateManagerState(dialog.element)
          },
          {
            action: "cancel",
            label: i18n("DIALOG.TEMPLATE_MANAGER_CANCEL"),
            icon: "fa-solid fa-xmark",
            callback: () => null
          }
        ],
        render: (_event, dialog) => bindTemplateManagerInteractions(dialog.element),
        rejectClose: false,
        modal: true
      });
    }

    if (globalThis.Dialog) {
      return new Promise(resolve => {
        let settled = false;
        const finish = value => {
          if (settled) return;
          settled = true;
          resolve(value);
        };
        const dialog = new Dialog({
          title: i18n("DIALOG.TEMPLATE_MANAGER_TITLE"),
          content,
          buttons: {
            save: {
              icon: '<i class="fa-solid fa-floppy-disk"></i>',
              label: i18n("DIALOG.TEMPLATE_MANAGER_SAVE"),
              callback: html => finish(readTemplateManagerState(getDialogRoot(html)))
            },
            cancel: {
              icon: '<i class="fa-solid fa-xmark"></i>',
              label: i18n("DIALOG.TEMPLATE_MANAGER_CANCEL"),
              callback: () => finish(null)
            }
          },
          default: "save",
          render: html => bindTemplateManagerInteractions(getDialogRoot(html)),
          close: () => finish(null)
        }, {
          classes: ["ginzzzu-sticker-choice-dialog", "ginzzzu-sticker-template-manager-dialog"],
          width: 780
        });
        dialog.render(true);
      });
    }

    return null;
  }

  async function openTemplateManager() {
    if (!isGM()) return null;
    await ensureStickerTemplates();
    const templates = getStickerTemplates();
    const result = await waitForTemplateManager(templates);
    if (!result) return null;
    try {
      const updated = await applyTemplateManagerChanges(result);
      ui.notifications?.info?.(i18n("NOTIFICATIONS.TEMPLATE_MANAGER_SAVED"));
      return updated;
    } catch (error) {
      console.error(i18n("LOG.TEMPLATE_MANAGER_FAILED"), error);
      ui.notifications?.error?.(error?.message || i18n("ERRORS.TEMPLATE_MANAGER_FAILED"));
      return null;
    }
  }

  return Object.freeze({
    saveStickerAsTemplate,
    openTemplateManager
  });
}
