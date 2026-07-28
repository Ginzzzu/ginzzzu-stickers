import { i18n, isGM } from "../core/utils.js";

function isJournalEntryPage(document) {
  return document?.documentName === "JournalEntryPage"
    || document?.constructor?.documentName === "JournalEntryPage";
}

function getDragEventData(event) {
  const TextEditor = globalThis.foundry?.applications?.ux?.TextEditor?.implementation
    || globalThis.foundry?.applications?.ux?.TextEditor
    || globalThis.TextEditor;
  try {
    return TextEditor?.getDragEventData?.(event) || {};
  } catch (_error) {
    return {};
  }
}

function isPotentialJournalPageDrop(data) {
  if (!data || typeof data !== "object") return false;
  if (data.type === "JournalEntryPage" || data.documentName === "JournalEntryPage") return true;
  if (data.pageId || data.data?.pageId) return true;
  const uuid = String(data.uuid || data.documentUuid || data.data?.uuid || "");
  return uuid.includes(".JournalEntryPage.");
}

function isCanvasDropTarget(event) {
  const board = document.getElementById("board")
    || canvas?.app?.canvas
    || canvas?.app?.view
    || null;
  if (!board) return false;

  const path = typeof event?.composedPath === "function" ? event.composedPath() : [];
  if (path.includes(board)) return true;
  const target = event?.target;
  return target === board || Boolean(board.contains?.(target));
}

async function resolveJournalPageFromDropData(data) {
  const candidates = [
    data?.uuid,
    data?.documentUuid,
    data?.data?.uuid
  ].filter(value => typeof value === "string" && value.trim());

  const fromUuidSync = globalThis.foundry?.utils?.fromUuidSync
    || globalThis.fromUuidSync;
  if (typeof fromUuidSync === "function") {
    for (const uuid of candidates) {
      try {
        const document = fromUuidSync(uuid);
        if (isJournalEntryPage(document)) return document;
      } catch (_error) {
        // Try asynchronous resolution and direct IDs below.
      }
    }
  }

  const fromUuid = globalThis.foundry?.utils?.fromUuid
    || globalThis.fromUuid;
  if (typeof fromUuid === "function") {
    for (const uuid of candidates) {
      try {
        const document = await fromUuid(uuid);
        if (isJournalEntryPage(document)) return document;
      } catch (_error) {
        // Try direct IDs below.
      }
    }
  }

  const entryId = data?.entryId
    || data?.journalId
    || data?.parentId
    || data?.data?.entryId
    || null;
  const pageId = data?.pageId
    || (data?.type === "JournalEntryPage" ? data?.id : null)
    || data?.data?.pageId
    || null;
  if (!entryId || !pageId) return null;
  return game.journal?.get(entryId)?.pages?.get(pageId) || null;
}

function getSourceLink(page) {
  const uuid = String(page?.uuid || "").trim();
  if (!uuid) return "";
  const label = String(page?.name || page?.parent?.name || "Journal page")
    .replaceAll("]", "")
    .replaceAll("}", "");
  return `@UUID[${uuid}]{${label}}`;
}

function escapeAttribute(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function buildStickerContentFromJournalPage(page) {
  const sourceLink = getSourceLink(page);

  if (page?.type === "text") {
    const content = String(page?.text?.content ?? "").trim();
    if (content) return content;

    const markdown = String(page?.text?.markdown ?? "").trim();
    if (markdown) return `<pre>${escapeAttribute(markdown)}</pre>`;
    return sourceLink ? `<p>${sourceLink}</p>` : "";
  }

  if (page?.type === "image") {
    const src = String(page?.src || page?.image?.src || "").trim();
    if (src) {
      const alt = escapeAttribute(page?.name || page?.parent?.name || "Journal image");
      return `<p><img src="${escapeAttribute(src)}" alt="${alt}"></p>`;
    }
  }

  return sourceLink ? `<p>${sourceLink}</p>` : "";
}

export function registerJournalPageDropIntegration({ createSticker }) {
  async function createStickerFromDrop(page, clientPosition) {
    const sceneId = canvas?.scene?.id || null;
    const content = buildStickerContentFromJournalPage(page);
    const sticker = await createSticker({
      name: String(page?.name || page?.parent?.name || "").trim() || undefined,
      content,
      placementMode: "screen",
      scope: sceneId ? "scene" : "global",
      sceneIds: sceneId ? [sceneId] : [],
      sceneId,
      screenPosition: clientPosition,
      sourcePageUuid: page?.uuid || null,
      canvasPlacements: {},
      tokenBinding: null
    });

    if (sticker) {
      console.info("Ginzzzu's Stickers | Journal page converted to sticker", {
        sourcePage: page?.uuid,
        stickerPage: sticker.uuid
      });
    }
    return sticker;
  }

  function interceptCanvasJournalPageDrop(event) {
    if (!isGM() || !canvas?.ready || !isCanvasDropTarget(event)) return;

    const data = getDragEventData(event);
    if (!isPotentialJournalPageDrop(data)) return;

    // Stop Foundry before it opens NoteConfig or creates a standard scene Note.
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    const clientPosition = {
      x: Number(event.clientX),
      y: Number(event.clientY)
    };

    void (async () => {
      try {
        const page = await resolveJournalPageFromDropData(data);
        if (!page) throw new Error("JournalEntryPage could not be resolved from drop data.");
        const sticker = await createStickerFromDrop(page, clientPosition);
        if (!sticker) throw new Error("Sticker page was not created.");
      } catch (error) {
        console.error("Ginzzzu's Stickers | Failed to create sticker from journal page", error);
        ui.notifications?.error?.(i18n("ERRORS.CREATE_FAILED"));
      }
    })();
  }

  // Capture on window so the drop is intercepted before Foundry's canvas handlers.
  window.addEventListener("drop", interceptCanvasJournalPageDrop, true);

  return Object.freeze({
    buildStickerContentFromJournalPage,
    resolveJournalPageFromDropData
  });
}
