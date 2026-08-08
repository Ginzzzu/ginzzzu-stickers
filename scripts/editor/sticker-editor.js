import {
  AUTOSAVE_DELAY,
  CANVAS_LAYER_ID,
  CHECKLIST_CLASS,
  LAYER_ID,
  NS,
  SAVED_NOTICE_DELAY,
  STICKER_CLASS,
  STICKER_DRAG_MIME,
  STICKER_LABEL_ICONS,
  MAX_STICKER_LABELS
} from "../core/constants.js";
import { moduleState } from "../core/state.js";
import { createMarkdownShortcutController } from "./markdown-shortcuts.js";
import {
  buildChecklistHTML,
  escapeHTML,
  getStickerLabelName,
  getTextEditorClass,
  i18n,
  normalizeStickerContentMarkup,
  sanitizeLabels
} from "../core/utils.js";

export function createStickerEditor({
  resolveStickerPage,
  updateSticker,
  refreshStickerCatalog,
  bringToFront,
  setStickerCollapsed,
  decorateMasterContentVisibility
}) {
  let outsideSaveBound = false;
  const markdownShortcuts = createMarkdownShortcutController({
    onChange: element => markEditorChanged(element)
  });
  function renderStickerLabelMarkers(container, labels) {
    if (!container) return;
    container.replaceChildren();
    const normalized = sanitizeLabels(labels);
    container.hidden = false;
    container.classList.toggle("is-empty", normalized.length === 0);

    if (!normalized.length) {
      const marker = document.createElement("i");
      marker.className = "threeo-sticker__label-marker threeo-sticker__label-add fa-solid fa-tags";
      marker.setAttribute("aria-hidden", "true");
      const plus = document.createElement("span");
      plus.className = "threeo-sticker__label-add-plus";
      plus.textContent = "+";
      plus.setAttribute("aria-hidden", "true");
      container.append(marker, plus);
      container.title = i18n("TOOLTIPS.LABELS_ADD");
      container.setAttribute("aria-label", container.title);
      return;
    }

    const visibleLabels = normalized.slice(0, MAX_STICKER_LABELS);
    for (const label of visibleLabels) {
      const marker = document.createElement("i");
      marker.className = `threeo-sticker__label-marker ${STICKER_LABEL_ICONS[label]}`;
      marker.setAttribute("aria-hidden", "true");
      container.append(marker);
    }

    const remaining = normalized.length - visibleLabels.length;
    if (remaining > 0) {
      const overflow = document.createElement("span");
      overflow.className = "threeo-sticker__label-overflow";
      overflow.textContent = `+${remaining}`;
      overflow.setAttribute("aria-hidden", "true");
      container.append(overflow);
    }

    const labelNames = normalized.map(getStickerLabelName).join(", ");
    container.title = `${i18n("MENU.LABELS_LABEL")}: ${labelNames}`;
    container.setAttribute("aria-label", container.title);
  }

  function applyStickerLabelsToElement(element, labels) {
    if (!element) return;
    const normalized = sanitizeLabels(labels);
    element.dataset.labels = normalized.join(" ");
    renderStickerLabelMarkers(element.querySelector(".threeo-sticker__label-markers"), normalized);
  }

  function prepareChecklistInteractions(content) {
    if (!content) return;
    for (const item of content.querySelectorAll(`.${CHECKLIST_CLASS} > li[data-threeo-check-id]`)) {
      const checked = item.classList.contains("is-checked") || item.dataset.threeoChecked === "true";
      item.classList.toggle("is-checked", checked);
      item.dataset.threeoChecked = checked ? "true" : "false";
      item.tabIndex = 0;
      item.setAttribute("role", "checkbox");
      item.setAttribute("aria-checked", checked ? "true" : "false");
      item.title = i18n("TOOLTIPS.TOGGLE_CHECKLIST");
    }
  }

  async function toggleChecklistItem(element, item) {
    const page = resolveStickerPage(element?.dataset?.pageId);
    const itemId = item?.dataset?.threeoCheckId;
    if (!page || !itemId) return false;

    const container = document.createElement("div");
    container.innerHTML = normalizeStickerContentMarkup(String(page.text?.content ?? ""));
    const storedItem = [...container.querySelectorAll(`.${CHECKLIST_CLASS} > li[data-threeo-check-id]`)]
      .find(candidate => candidate.dataset.threeoCheckId === itemId);
    if (!storedItem) return false;

    const nextChecked = !(storedItem.classList.contains("is-checked") || storedItem.dataset.threeoChecked === "true");
    storedItem.classList.toggle("is-checked", nextChecked);
    storedItem.dataset.threeoChecked = nextChecked ? "true" : "false";

    item.classList.toggle("is-checked", nextChecked);
    item.dataset.threeoChecked = nextChecked ? "true" : "false";
    item.setAttribute("aria-checked", nextChecked ? "true" : "false");

    moduleState.editor.locallyUpdatingPageIds.add(page.id);
    try {
      await updateSticker(page, { content: container.innerHTML });
      refreshStickerCatalog();
      return nextChecked;
    } catch (error) {
      item.classList.toggle("is-checked", !nextChecked);
      item.dataset.threeoChecked = !nextChecked ? "true" : "false";
      item.setAttribute("aria-checked", !nextChecked ? "true" : "false");
      throw error;
    } finally {
      moduleState.editor.locallyUpdatingPageIds.delete(page.id);
    }
  }

  async function promptChecklistItems() {
    const fieldName = "threeo-checklist-items";
    const content = `
      <form class="threeo-sticker-checklist-dialog">
        <p>${escapeHTML(i18n("DIALOG.CHECKLIST_CONTENT"))}</p>
        <textarea name="${fieldName}" rows="7" placeholder="${escapeHTML(i18n("DIALOG.CHECKLIST_PLACEHOLDER"))}"></textarea>
      </form>
    `;
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    if (DialogV2?.prompt) {
      return DialogV2.prompt({
        window: { title: i18n("DIALOG.CHECKLIST_TITLE") },
        content,
        ok: {
          label: i18n("DIALOG.CHECKLIST_ADD"),
          icon: "fa-solid fa-list-check",
          callback: (_event, button) => String(button?.form?.elements?.[fieldName]?.value || "")
        },
        rejectClose: false,
        modal: true
      });
    }

    if (globalThis.Dialog?.prompt) {
      return Dialog.prompt({
        title: i18n("DIALOG.CHECKLIST_TITLE"),
        content,
        label: i18n("DIALOG.CHECKLIST_ADD"),
        callback: html => String(html.find(`textarea[name="${fieldName}"]`).val() || ""),
        rejectClose: false
      });
    }

    return window.prompt(i18n("DIALOG.CHECKLIST_CONTENT"), "") || "";
  }

  async function addChecklistToSticker(pageOrId) {
    const page = resolveStickerPage(pageOrId);
    if (!page) return 0;
    const value = await promptChecklistItems();
    const items = String(value || "").split(/\r?\n/).map(item => item.trim()).filter(Boolean);
    if (!items.length) return 0;
    const checklist = buildChecklistHTML(items);
    const current = String(page.text?.content ?? "").trim();
    await updateSticker(page, { content: current ? `${current}${checklist}` : checklist });
    ui.notifications?.info?.(i18n("NOTIFICATIONS.CHECKLIST_ADDED", { count: items.length }));
    return items.length;
  }

  function bindChecklistInteractions(element, content) {
    const activate = event => {
      if (element.classList.contains("is-editing")) return;
      const item = event.target.closest?.(`.${CHECKLIST_CLASS} > li[data-threeo-check-id]`);
      if (!item || !content.contains(item) || event.target.closest?.("a, button")) return;
      if (event.type === "keydown" && !["Enter", " "].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      toggleChecklistItem(element, item).catch(error => {
        console.error(i18n("LOG.CHECKLIST_FAILED"), error);
        ui.notifications?.error?.(i18n("ERRORS.CHECKLIST_FAILED"));
      });
    };
    content.addEventListener("click", activate);
    content.addEventListener("keydown", activate);
  }

  function bindStickerLinkDrag(element, handle, page) {
    if (!handle || !page) return;
    handle.draggable = true;
    handle.title = i18n("TOOLTIPS.DRAG_STICKER_LINK");
    handle.removeAttribute("aria-hidden");
    handle.setAttribute("role", "img");
    handle.setAttribute("aria-label", handle.title);
    handle.addEventListener("pointerdown", event => event.stopPropagation());
    handle.addEventListener("dragstart", event => {
      const payload = {
        type: "JournalEntryPage",
        uuid: page.uuid,
        id: page.id,
        threeoSticker: true,
        threeoStickerPageId: page.id
      };
      const serialized = JSON.stringify(payload);
      event.dataTransfer?.setData(STICKER_DRAG_MIME, serialized);
      event.dataTransfer?.setData("text/plain", serialized);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "link";
      element.classList.add("is-link-dragging");
    });
    handle.addEventListener("dragend", () => element.classList.remove("is-link-dragging"));
  }

  function readStickerDragPayload(event) {
    for (const mime of [STICKER_DRAG_MIME, "text/plain", "application/json"]) {
      const raw = event?.dataTransfer?.getData?.(mime);
      if (!raw) continue;
      try {
        const data = JSON.parse(raw);
        if (data?.threeoSticker === true || data?.threeoStickerPageId) return data;
      } catch (_error) {
        // Continue with the remaining formats.
      }
    }
    return null;
  }

  async function enrichStickerContent(page) {
    const content = normalizeStickerContentMarkup(String(page?.text?.content ?? ""));
    if (!content.trim()) return `<p class="threeo-sticker__empty">${escapeHTML(i18n("DEFAULTS.EMPTY"))}</p>`;

    const EditorClass = getTextEditorClass();
    if (!EditorClass?.enrichHTML) return content;

    try {
      return await EditorClass.enrichHTML(content, {
        documents: true,
        embeds: true,
        links: true,
        rolls: true,
        secrets: true,
        relativeTo: page
      });
    } catch (error) {
      console.error(i18n("LOG.ENRICH_FAILED"), error);
      return content;
    }
  }

  function getStickerElements(pageId) {
    if (!pageId) return [];
    const escaped = CSS.escape(String(pageId));
    const selector = `#${LAYER_ID} [data-page-id="${escaped}"], #${CANVAS_LAYER_ID} [data-page-id="${escaped}"]`;
    return Array.from(document.querySelectorAll(selector));
  }

  function getStickerElement(pageId) {
    return getStickerElements(pageId)[0] ?? null;
  }

  function beginPageRefresh(pageId) {
    const token = ++moduleState.render.pageRefreshSequence;
    moduleState.render.latestPageRefreshes.set(String(pageId), token);
    return { token, epoch: moduleState.render.pageRefreshEpoch };
  }

  function isCurrentPageRefresh(pageId, refresh) {
    return refresh?.epoch === moduleState.render.pageRefreshEpoch
      && moduleState.render.latestPageRefreshes.get(String(pageId)) === refresh?.token;
  }

  function invalidatePageRefresh(pageId) {
    moduleState.render.latestPageRefreshes.set(String(pageId), ++moduleState.render.pageRefreshSequence);
  }

  function removeStickerElements(pageId) {
    for (const element of getStickerElements(pageId)) element.remove();
  }

  function createHeaderButton({ action, title, icon }) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `threeo-sticker__action threeo-sticker__action--${action}`;
    button.dataset.action = action;
    button.title = title;
    button.setAttribute("aria-label", title);

    const iconElement = document.createElement("i");
    iconElement.className = icon;
    iconElement.setAttribute("aria-hidden", "true");
    button.append(iconElement);
    return button;
  }

  function clearEditorTimers(state) {
    if (!state) return;
    window.clearTimeout(state.saveTimer);
    window.clearTimeout(state.noticeTimer);
    state.saveTimer = 0;
    state.noticeTimer = 0;
  }

  function disposeEditorState(pageId) {
    const state = moduleState.editor.states.get(pageId);
    if (!state) return;
    clearEditorTimers(state);
    moduleState.editor.states.delete(pageId);
  }

  function disposeAllEditorStates() {
    for (const pageId of moduleState.editor.states.keys()) disposeEditorState(pageId);
  }

  function setEditorStatus(element, stateName = "", text = "") {
    const status = element?.querySelector?.(".threeo-sticker__status");
    if (!status) return;

    const state = moduleState.editor.states.get(element.dataset.pageId);
    if (state?.noticeTimer) {
      window.clearTimeout(state.noticeTimer);
      state.noticeTimer = 0;
    }

    status.dataset.state = stateName;
    status.textContent = text;
    status.title = text;

    if (stateName === "saved" && state) {
      state.noticeTimer = window.setTimeout(() => {
        if (!element.isConnected) return;
        status.dataset.state = "";
        status.textContent = "";
        status.title = "";
        state.noticeTimer = 0;
      }, SAVED_NOTICE_DELAY);
    }
  }

  function normalizeEditorContent(contentElement) {
    const html = String(contentElement?.innerHTML ?? "").trim();
    if (!html) return "";

    const compact = html.replace(/\s+/g, "").toLowerCase();
    if (["<br>", "<div><br></div>", "<p><br></p>"].includes(compact)) return "";
    return normalizeStickerContentMarkup(foundry.utils.cleanHTML(html));
  }

  function readEditorValues(element) {
    const titleInput = element.querySelector(".threeo-sticker__title-input");
    const content = element.querySelector(".threeo-sticker__content");
    const name = String(titleInput?.value || i18n("DEFAULTS.NEW_TITLE")).trim() || i18n("DEFAULTS.NEW_TITLE");
    return {
      name,
      content: normalizeEditorContent(content)
    };
  }

  function editorHasUnsavedValues(element, state) {
    const values = readEditorValues(element);
    return values.name !== state.lastSavedName || values.content !== state.lastSavedContent;
  }

  function markEditorChanged(element) {
    const state = moduleState.editor.states.get(element.dataset.pageId);
    if (!state || state.canceling) return;
    if (state.saving) {
      state.saveQueued = true;
      return;
    }

    state.dirty = editorHasUnsavedValues(element, state);
    window.clearTimeout(state.saveTimer);
    state.saveTimer = 0;

    if (!state.dirty) {
      setEditorStatus(element, "", "");
      return;
    }

    setEditorStatus(element, "dirty", i18n("EDITOR.CHANGED"));
    state.saveTimer = window.setTimeout(() => {
      state.saveTimer = 0;
      saveStickerEditor(element).catch(error => {
        console.error(i18n("LOG.AUTOSAVE_FAILED"), error);
      });
    }, AUTOSAVE_DELAY);
  }

  async function leaveEditMode(element) {
    const pageId = element?.dataset?.pageId;
    const state = moduleState.editor.states.get(pageId);
    if (!state) return;

    clearEditorTimers(state);
    moduleState.editor.states.delete(pageId);

    const page = resolveStickerPage(pageId);
    const title = element.querySelector(".threeo-sticker__title");
    const titleInput = element.querySelector(".threeo-sticker__title-input");
    const content = element.querySelector(".threeo-sticker__content");

    element.classList.remove("is-editing");
    titleInput?.setAttribute("hidden", "");
    content?.removeAttribute("contenteditable");
    content?.removeAttribute("spellcheck");

    if (page) {
      if (title) title.textContent = page.name || i18n("DEFAULTS.NEW_TITLE");
      if (titleInput) titleInput.value = page.name || i18n("DEFAULTS.NEW_TITLE");
      if (content) {
        content.innerHTML = await enrichStickerContent(page);
        prepareChecklistInteractions(content);
      }
      decorateMasterContentVisibility?.(element, page);
    }

    setEditorStatus(element, "", "");
  }

  async function saveStickerEditor(element, { exit = false } = {}) {
    const pageId = element?.dataset?.pageId;
    const state = moduleState.editor.states.get(pageId);
    if (!state || state.canceling) return null;

    window.clearTimeout(state.saveTimer);
    state.saveTimer = 0;
    state.exitAfterSave ||= exit;

    if (state.saving) {
      state.saveQueued = true;
      return state.saving;
    }

    const values = readEditorValues(element);
    const changed = values.name !== state.lastSavedName
      || values.content !== state.lastSavedContent;

    if (!changed) {
      state.dirty = false;
      if (state.exitAfterSave) await leaveEditMode(element);
      else setEditorStatus(element, "saved", i18n("EDITOR.SAVED"));
      return resolveStickerPage(pageId);
    }

    const page = resolveStickerPage(pageId);
    if (!page) throw new Error(i18n("ERRORS.PAGE_NOT_FOUND"));

    state.dirty = true;
    state.saveQueued = false;
    setEditorStatus(element, "saving", i18n("EDITOR.SAVING"));
    moduleState.editor.locallyUpdatingPageIds.add(pageId);

    state.saving = updateSticker(page, values);

    try {
      const updatedPage = await state.saving;
      state.lastSavedName = values.name;
      state.lastSavedContent = values.content;
      state.dirty = editorHasUnsavedValues(element, state);

      if (state.canceling) return updatedPage;

      const title = element.querySelector(".threeo-sticker__title");
      if (title) title.textContent = values.name;

      if (state.dirty || state.saveQueued) {
        state.saving = null;
        moduleState.editor.locallyUpdatingPageIds.delete(pageId);
        return saveStickerEditor(element, { exit: state.exitAfterSave });
      }

      setEditorStatus(element, "saved", i18n("EDITOR.SAVED"));
      const shouldExit = state.exitAfterSave;
      state.exitAfterSave = false;
      if (shouldExit) await leaveEditMode(element);
      return updatedPage;
    } catch (error) {
      state.dirty = true;
      setEditorStatus(element, "error", i18n("EDITOR.SAVE_ERROR"));
      ui.notifications?.error?.(i18n("ERRORS.SAVE_FAILED"));
      throw error;
    } finally {
      moduleState.editor.locallyUpdatingPageIds.delete(pageId);
      if (moduleState.editor.states.get(pageId) === state) state.saving = null;
    }
  }

  async function cancelStickerEditor(element) {
    const pageId = element?.dataset?.pageId;
    const state = moduleState.editor.states.get(pageId);
    if (!state) return;

    window.clearTimeout(state.saveTimer);
    state.saveTimer = 0;
    state.exitAfterSave = false;
    state.canceling = true;
    state.saveQueued = false;

    while (state.saving) {
      try {
        await state.saving;
      } catch (_error) {
        // The user has already seen the error; still try to restore the original below.
      }
      await Promise.resolve();
    }

    const page = resolveStickerPage(pageId);
    if (!page) {
      disposeEditorState(pageId);
      element.remove();
      return;
    }

    const currentName = page.name || i18n("DEFAULTS.NEW_TITLE");
    const currentContent = String(page.text?.content ?? "");
    const needsRestore = currentName !== state.initialName
      || currentContent !== state.initialContent;

    if (needsRestore) {
      setEditorStatus(element, "saving", i18n("EDITOR.CANCELLING"));
      moduleState.editor.locallyUpdatingPageIds.add(pageId);
      try {
        await updateSticker(page, {
          name: state.initialName,
          content: state.initialContent
        });
      } catch (error) {
        setEditorStatus(element, "error", i18n("EDITOR.CANCEL_ERROR"));
        ui.notifications?.error?.(i18n("ERRORS.CANCEL_FAILED"));
        throw error;
      } finally {
        moduleState.editor.locallyUpdatingPageIds.delete(pageId);
      }
    }

    await leaveEditMode(element);
  }

  function placeCaretAtEnd(element) {
    if (!element) return;
    const selection = window.getSelection?.();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function rangeBelongsToElement(range, element) {
    if (!range || !element) return false;
    const container = range.commonAncestorContainer;
    const node = container?.nodeType === Node.ELEMENT_NODE
      ? container
      : container?.parentElement;
    return !!node && (node === element || element.contains(node));
  }

  function getCaretRangeFromPoint(element, clientX, clientY) {
    let range = null;

    if (typeof document.caretRangeFromPoint === "function") {
      range = document.caretRangeFromPoint(clientX, clientY);
    } else if (typeof document.caretPositionFromPoint === "function") {
      const position = document.caretPositionFromPoint(clientX, clientY);
      if (position?.offsetNode) {
        range = document.createRange();
        range.setStart(position.offsetNode, position.offset);
        range.collapse(true);
      }
    }

    if (rangeBelongsToElement(range, element)) return range;

    range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    return range;
  }

  function captureEditorDropTarget(content, event) {
    const selection = window.getSelection?.();
    if (selection?.rangeCount) {
      const selectedRange = selection.getRangeAt(0);
      if (rangeBelongsToElement(selectedRange, content)) {
        return {
          range: selectedRange.cloneRange(),
          label: selection.isCollapsed ? "" : selection.toString().trim()
        };
      }
    }

    return {
      range: getCaretRangeFromPoint(content, event.clientX, event.clientY),
      label: ""
    };
  }

  function insertLinkIntoEditor(content, link, range = null) {
    if (!content) return;

    const hasMeaningfulContent = String(content.textContent || "").trim()
      || content.querySelector("img, video, iframe, table, hr");

    if (!hasMeaningfulContent || !range) {
      if (!hasMeaningfulContent) content.replaceChildren();
      const paragraph = document.createElement("p");
      const linkNode = document.createTextNode(link);
      const spacer = document.createTextNode(" ");
      paragraph.append(linkNode, spacer);
      content.append(paragraph);

      const selection = window.getSelection?.();
      if (selection) {
        const caret = document.createRange();
        caret.setStartAfter(spacer);
        caret.collapse(true);
        selection.removeAllRanges();
        selection.addRange(caret);
      }
      return;
    }

    const insertionRange = rangeBelongsToElement(range, content)
      ? range
      : getCaretRangeFromPoint(content, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);

    insertionRange.deleteContents();
    const linkNode = document.createTextNode(link);
    const spacer = document.createTextNode(" ");
    insertionRange.insertNode(spacer);
    insertionRange.insertNode(linkNode);

    const selection = window.getSelection?.();
    if (selection) {
      const caret = document.createRange();
      caret.setStartAfter(spacer);
      caret.collapse(true);
      selection.removeAllRanges();
      selection.addRange(caret);
    }
  }

  function isPotentialDocumentDrag(event) {
    const types = Array.from(event?.dataTransfer?.types || []);
    return types.includes(STICKER_DRAG_MIME)
      || types.includes("text/plain")
      || types.includes("application/json");
  }

  async function handleStickerDocumentDrop(element, event) {
    const pageId = element?.dataset?.pageId;
    const page = resolveStickerPage(pageId);
    const EditorClass = getTextEditorClass();
    if (!page || !EditorClass?.getDragEventData || !EditorClass?.getContentLink) return false;

    const wasEditing = element.classList.contains("is-editing");
    const content = element.querySelector(".threeo-sticker__content");
    const target = wasEditing
      ? captureEditorDropTarget(content, event)
      : { range: null, label: "" };

    const stickerPayload = readStickerDragPayload(event);
    if (stickerPayload?.threeoStickerPageId === page.id) {
      ui.notifications?.warn?.(i18n("ERRORS.SELF_LINK"));
      return true;
    }

    let eventData;
    try {
      eventData = stickerPayload || EditorClass.getDragEventData(event);
    } catch (error) {
      console.error(i18n("LOG.READ_DRAG_FAILED"), error);
      return false;
    }

    if (!eventData || !Object.keys(eventData).length) return false;

    element.classList.add("is-drop-processing");
    try {
      const options = { relativeTo: page };
      if (target.label) options.label = target.label;
      const link = await EditorClass.getContentLink(eventData, options);
      if (!link) return false;

      if (!wasEditing) enterEditMode(element);
      const editableContent = element.querySelector(".threeo-sticker__content");
      insertLinkIntoEditor(editableContent, link, wasEditing ? target.range : null);
      markEditorChanged(element);

      await saveStickerEditor(element, { exit: !wasEditing });
      ui.notifications?.info?.(i18n(stickerPayload ? "NOTIFICATIONS.STICKER_LINK_ADDED" : "NOTIFICATIONS.LINK_ADDED"));
      return true;
    } finally {
      element.classList.remove("is-drop-processing");
    }
  }

  function bindDocumentDrop(element) {
    let dragDepth = 0;

    const clearTarget = () => {
      dragDepth = 0;
      element.classList.remove("is-drop-target");
    };

    element.addEventListener("dragenter", event => {
      if (!isPotentialDocumentDrag(event)) return;
      event.preventDefault();
      dragDepth += 1;
      bringToFront(element);
      element.classList.add("is-drop-target");
    });

    element.addEventListener("dragover", event => {
      if (!isPotentialDocumentDrag(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "link";
      element.classList.add("is-drop-target");
    });

    element.addEventListener("dragleave", event => {
      if (!isPotentialDocumentDrag(event)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) element.classList.remove("is-drop-target");
    });

    element.addEventListener("drop", event => {
      if (!isPotentialDocumentDrag(event)) return;
      event.preventDefault();
      event.stopPropagation();
      clearTarget();

      handleStickerDocumentDrop(element, event).then(inserted => {
        if (!inserted) {
          ui.notifications?.warn?.(i18n("ERRORS.UNSUPPORTED_DROP"));
        }
      }).catch(error => {
        console.error(i18n("LOG.ADD_LINK_FAILED"), error);
        ui.notifications?.error?.(i18n("ERRORS.ADD_LINK_FAILED"));
      });
    });
  }

  function handleEditorOutsidePointer(event) {
    if (event.button !== 0 || event.isPrimary === false) return;

    const path = typeof event.composedPath === "function" ? event.composedPath() : [];
    const target = event.target instanceof Node ? event.target : null;

    for (const pageId of [...moduleState.editor.states.keys()]) {
      for (const element of getStickerElements(pageId)) {
        if (!element.classList.contains("is-editing")) continue;
        const clickedInside = path.length ? path.includes(element) : Boolean(target && element.contains(target));
        if (clickedInside) continue;

        saveStickerEditor(element, { exit: true }).catch(error => {
          console.error(i18n("LOG.AUTOSAVE_FAILED"), error);
        });
      }
    }
  }

  function bindEditorOutsideSave() {
    if (outsideSaveBound) return;
    outsideSaveBound = true;
    document.addEventListener("pointerdown", handleEditorOutsidePointer, true);
  }

  function unbindEditorOutsideSave() {
    if (!outsideSaveBound) return;
    outsideSaveBound = false;
    document.removeEventListener("pointerdown", handleEditorOutsidePointer, true);
  }

  function enterEditMode(element) {
    if (!element || element.classList.contains("is-editing")) return;

    if (element.classList.contains("is-collapsed")) {
      setStickerCollapsed(element, false).catch(error => {
        console.error(i18n("LOG.EXPAND_FOR_EDIT_FAILED"), error);
      });
    }

    const pageId = element.dataset.pageId;
    const page = resolveStickerPage(pageId);
    if (!page) return;

    bringToFront(element);
    const rawContent = normalizeStickerContentMarkup(String(page.text?.content ?? ""));
    const state = {
      pageId,
      initialName: page.name || i18n("DEFAULTS.NEW_TITLE"),
      initialContent: rawContent,
      lastSavedName: page.name || i18n("DEFAULTS.NEW_TITLE"),
      lastSavedContent: rawContent,
      dirty: false,
      saving: null,
      saveQueued: false,
      exitAfterSave: false,
      canceling: false,
      saveTimer: 0,
      noticeTimer: 0
    };
    moduleState.editor.states.set(pageId, state);

    const titleInput = element.querySelector(".threeo-sticker__title-input");
    const content = element.querySelector(".threeo-sticker__content");

    element.classList.add("is-editing");
    if (titleInput) {
      titleInput.value = state.initialName;
      titleInput.removeAttribute("hidden");
    }
    if (content) {
      content.innerHTML = rawContent;
      content.setAttribute("contenteditable", "true");
      content.setAttribute("spellcheck", "true");
      markdownShortcuts.bind(element, content);
      content.focus({ preventScroll: true });
      placeCaretAtEnd(content);
    }

    setEditorStatus(element, "editing", i18n("EDITOR.EDITING"));
  }

  return {
    renderStickerLabelMarkers,
    applyStickerLabelsToElement,
    prepareChecklistInteractions,
    toggleChecklistItem,
    promptChecklistItems,
    addChecklistToSticker,
    bindChecklistInteractions,
    bindStickerLinkDrag,
    readStickerDragPayload,
    enrichStickerContent,
    getStickerElements,
    getStickerElement,
    beginPageRefresh,
    isCurrentPageRefresh,
    invalidatePageRefresh,
    removeStickerElements,
    createHeaderButton,
    clearEditorTimers,
    disposeEditorState,
    disposeAllEditorStates,
    setEditorStatus,
    normalizeEditorContent,
    readEditorValues,
    editorHasUnsavedValues,
    markEditorChanged,
    leaveEditMode,
    saveStickerEditor,
    cancelStickerEditor,
    placeCaretAtEnd,
    rangeBelongsToElement,
    getCaretRangeFromPoint,
    captureEditorDropTarget,
    insertLinkIntoEditor,
    isPotentialDocumentDrag,
    handleStickerDocumentDrop,
    bindDocumentDrop,
    bindEditorOutsideSave,
    unbindEditorOutsideSave,
    enterEditMode
  };
}
