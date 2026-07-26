import { FLAGS, NS, TOKEN_BINDING_MODES } from "../core/constants.js";
import { moduleState } from "../core/state.js";
import {
  escapeHTML,
  getStickerTokenBinding,
  getTextEditorClass,
  getTokenTargetKey,
  i18n,
  isGM,
  sanitizeTokenBinding,
  sanitizeTokenBindingMode,
  sanitizeTokenTarget,
  sanitizeTokenTargets
} from "../core/utils.js";

export function createTokenBindings({
  resolveStickerPage,
  updateSticker,
  refreshStickerCatalog,
  getStickerPages,
  refreshStickerElement,
  getStickerShare,
  openStickerShareDialog,
  scheduleShareBroadcast,
  requestSharedStickers,
  renderPlayerSharedStickers
}) {
  let activeSceneTokenPicker = null;
  const handledPlayerPointerEvents = new WeakSet();

  function getTokenDocumentActorId(tokenDocument) {
    return String(tokenDocument?.actorId || tokenDocument?.baseActor?.id || tokenDocument?.actor?.id || "");
  }
  
  function resolveExactTokenTarget(target) {
    const normalized = sanitizeTokenTarget(target);
    if (normalized?.kind !== "token") return null;
    return game.scenes?.get(normalized.sceneId)?.tokens?.get(normalized.tokenId) || null;
  }
  
  function getAllWorldTokenDocuments() {
    const tokens = [];
    for (const scene of game.scenes || []) {
      for (const token of scene.tokens || []) tokens.push(token);
    }
    return tokens;
  }
  
  function tokenDocumentMatchesTarget(tokenDocument, target) {
    const normalized = sanitizeTokenTarget(target);
    if (!tokenDocument || !normalized) return false;
    if (normalized.kind === "token") {
      return String(tokenDocument.parent?.id || "") === normalized.sceneId
        && String(tokenDocument.id || "") === normalized.tokenId;
    }
    return getTokenDocumentActorId(tokenDocument) === normalized.actorId;
  }
  
  function tokenBindingMatchesDocuments(binding, tokenDocuments) {
    const normalized = sanitizeTokenBinding(binding);
    if (!normalized.enabled) return false;
    const documents = Array.from(tokenDocuments || []).filter(Boolean);
    return documents.some(token => normalized.targets.some(target => tokenDocumentMatchesTarget(token, target)));
  }
  
  function getCurrentSceneTokenDocuments() {
    if (!isGM() && canvas?.tokens?.placeables) {
      return Array.from(canvas.tokens.placeables)
        .filter(token => token?.visible !== false && token?.document?.hidden !== true)
        .map(token => token.document)
        .filter(Boolean);
    }
    return Array.from(canvas?.scene?.tokens || []);
  }
  
  function getControlledTokenDocuments() {
    return Array.from(canvas?.tokens?.controlled || []).map(token => token?.document).filter(Boolean);
  }
  
  function getPlayerClickedTokenDocument() {
    if (!moduleState.player.clickedTokenRef || !canvas?.scene?.id) return null;
    if (moduleState.player.clickedTokenRef.sceneId !== canvas.scene.id) return null;
    return canvas.scene.tokens?.get(moduleState.player.clickedTokenRef.tokenId) || null;
  }
  
  function getPlayerClickedTokenDocuments() {
    const token = getPlayerClickedTokenDocument();
    return token ? [token] : [];
  }
  
  function findTokenPlaceableFromPointerTarget(target) {
    let current = target || null;
    while (current) {
      if (current?.document?.documentName === "Token") return current;
      if (current === canvas?.stage) break;
      current = current.parent || null;
    }
    return null;
  }
  
  function setPlayerClickedTokenDocument(tokenDocument, { animate = true } = {}) {
    if (isGM()) return false;
    const nextRef = tokenDocument?.id && tokenDocument?.parent?.id
      ? { sceneId: String(tokenDocument.parent.id), tokenId: String(tokenDocument.id) }
      : null;
    const currentKey = moduleState.player.clickedTokenRef
      ? `${moduleState.player.clickedTokenRef.sceneId}:${moduleState.player.clickedTokenRef.tokenId}`
      : "";
    const nextKey = nextRef ? `${nextRef.sceneId}:${nextRef.tokenId}` : "";
    if (currentKey === nextKey) return false;
    moduleState.player.clickedTokenRef = nextRef;
    if (nextRef) requestSharedStickers();
    renderPlayerSharedStickers({ animate: animate && !!nextRef }).catch(error => {
      console.error(i18n("LOG.PLAYER_RENDER_FAILED"), error);
    });
    return true;
  }
  
  function getPlayerPointerEventKey(event) {
    const key = event?.nativeEvent || event?.data?.originalEvent || event;
    return key && (typeof key === "object" || typeof key === "function") ? key : null;
  }

  function isDuplicatePlayerPointerEvent(event) {
    const key = getPlayerPointerEventKey(event);
    if (!key) return false;
    if (handledPlayerPointerEvents.has(key)) return true;
    handledPlayerPointerEvents.add(key);
    queueMicrotask(() => handledPlayerPointerEvents.delete(key));
    return false;
  }

  function getPlayerPointerClientPoint(event) {
    const sources = [event, event?.nativeEvent, event?.originalEvent, event?.data?.originalEvent];
    for (const source of sources) {
      const x = Number(source?.clientX);
      const y = Number(source?.clientY);
      if (Number.isFinite(x) && Number.isFinite(y)) return { x, y };
    }
    return null;
  }

  function findVisibleTokenAtCanvasPoint(canvasX, canvasY) {
    if (!canvas?.ready || !canvas?.tokens?.placeables) return null;
    const x = Number(canvasX);
    const y = Number(canvasY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

    const tokens = [...canvas.tokens.placeables]
      .filter(token => token?.visible !== false && token?.isVisible !== false && token?.document?.hidden !== true)
      .sort((a, b) => {
        const az = Number(a?.zIndex ?? a?.document?.sort ?? 0);
        const bz = Number(b?.zIndex ?? b?.document?.sort ?? 0);
        return bz - az;
      });

    for (const token of tokens) {
      const bounds = token.bounds || token.getBounds?.();
      if (bounds?.contains?.(x, y)) return token;
    }
    return null;
  }

  function findPlayerTokenFromPointerEvent(event) {
    const direct = findTokenPlaceableFromPointerTarget(event?.target);
    if (direct && direct.visible !== false && direct.isVisible !== false && direct.document?.hidden !== true) {
      return direct;
    }

    const clientPoint = getPlayerPointerClientPoint(event);
    if (clientPoint) {
      const fromClient = findVisibleTokenAtClientPoint(clientPoint.x, clientPoint.y);
      if (fromClient) return fromClient;
    }

    let localPoint = null;
    try { localPoint = event?.getLocalPosition?.(canvas?.stage) || null; } catch (_error) { localPoint = null; }
    if (!localPoint) {
      try { localPoint = event?.data?.getLocalPosition?.(canvas?.stage) || null; } catch (_error) { localPoint = null; }
    }
    if (!localPoint && event?.global && canvas?.stage?.toLocal) {
      try { localPoint = canvas.stage.toLocal(event.global); } catch (_error) { localPoint = null; }
    }
    return localPoint ? findVisibleTokenAtCanvasPoint(localPoint.x, localPoint.y) : null;
  }

  function handlePlayerTokenPointerDown(event) {
    if (isGM() || isDuplicatePlayerPointerEvent(event)) return;
    const token = findPlayerTokenFromPointerEvent(event);
    if (token) {
      setPlayerClickedTokenDocument(token.document);
      return;
    }
    setPlayerClickedTokenDocument(null, { animate: false });
  }
  
  function bindPlayerTokenClickTracking({ reset = false } = {}) {
    if (isGM()) return;
    if (reset) moduleState.player.clickedTokenRef = null;
    const stage = canvas?.stage || null;
    if (moduleState.player.tokenPointerStage && moduleState.player.tokenPointerStage !== stage) {
      moduleState.player.tokenPointerStage.off?.("pointerdowncapture", handlePlayerTokenPointerDown);
      moduleState.player.tokenPointerStage.off?.("pointerdown", handlePlayerTokenPointerDown);
      moduleState.player.tokenPointerStage = null;
    }
    if (!stage || moduleState.player.tokenPointerStage === stage) return;
    stage.on?.("pointerdowncapture", handlePlayerTokenPointerDown);
    stage.on?.("pointerdown", handlePlayerTokenPointerDown);
    moduleState.player.tokenPointerStage = stage;
  }
  
  function isTokenBindingVisibleForGM(meta) {
    const binding = getStickerTokenBinding(meta);
    if (!binding.enabled || binding.mode === "manual" || binding.mode === "player-selected") return true;
    if (binding.mode === "presence") return tokenBindingMatchesDocuments(binding, getCurrentSceneTokenDocuments());
    if (binding.mode === "gm-selected") return tokenBindingMatchesDocuments(binding, getControlledTokenDocuments());
    return true;
  }
  
  function isTokenBindingVisibleForPlayerPayload(payload) {
    const binding = sanitizeTokenBinding(payload?.tokenBinding);
    if (!binding.enabled || binding.mode === "manual") return true;
    if (binding.mode === "presence") return tokenBindingMatchesDocuments(binding, getCurrentSceneTokenDocuments());
    if (binding.mode === "gm-selected") return payload?.gmSelectedActive === true;
    if (binding.mode === "player-selected") return tokenBindingMatchesDocuments(binding, getPlayerClickedTokenDocuments());
    return true;
  }
  
  function validateTokenBindingAgainstWorld(binding) {
    const normalized = sanitizeTokenBinding(binding);
    const targets = normalized.targets.filter(target => {
      if (target.kind === "token") return !!resolveExactTokenTarget(target);
      return !!game.actors?.get(target.actorId);
    });
    return sanitizeTokenBinding({
      enabled: normalized.enabled && targets.length > 0,
      mode: normalized.mode,
      targets
    });
  }
  
  function getTokenBindingModeLabel(mode) {
    const key = sanitizeTokenBindingMode(mode).replace(/-/g, "_").toUpperCase();
    return i18n(`TOKEN_BINDING.MODES.${key}`);
  }
  
  function getTokenTargetLabel(target) {
    const normalized = sanitizeTokenTarget(target);
    if (!normalized) return i18n("TOKEN_BINDING.UNKNOWN_TARGET");
    if (normalized.kind === "actor") {
      return game.actors?.get(normalized.actorId)?.name || i18n("TOKEN_BINDING.MISSING_ACTOR");
    }
    const token = resolveExactTokenTarget(normalized);
    if (!token) return i18n("TOKEN_BINDING.MISSING_TOKEN");
    const sceneName = token.parent?.name || i18n("TOKEN_BINDING.UNKNOWN_SCENE");
    return `${token.name || token.actor?.name || i18n("TOKEN_BINDING.UNNAMED_TOKEN")} — ${sceneName}`;
  }
  
  function getTokenBindingSummary(binding, { compact = false } = {}) {
    const normalized = sanitizeTokenBinding(binding);
    if (!normalized.enabled) return i18n("TOKEN_BINDING.NONE");
    const labels = normalized.targets.map(getTokenTargetLabel);
    if (compact) return i18n("TOKEN_BINDING.SUMMARY_COMPACT", {
      count: labels.length,
      mode: getTokenBindingModeLabel(normalized.mode)
    });
    return i18n("TOKEN_BINDING.SUMMARY", {
      mode: getTokenBindingModeLabel(normalized.mode),
      targets: labels.join(", ")
    });
  }
  
  function tokenDocumentToExactTarget(tokenDocument) {
    const sceneId = String(tokenDocument?.parent?.id || canvas?.scene?.id || "");
    const tokenId = String(tokenDocument?.id || "");
    return sanitizeTokenTarget({ kind: "token", sceneId, tokenId });
  }
  
  function getTokenBindingDialogData(page, bindingOverride = null) {
    const meta = page?.getFlag?.(NS, FLAGS.page) || {};
    const binding = bindingOverride && typeof bindingOverride === "object"
      ? sanitizeTokenBinding(bindingOverride)
      : getStickerTokenBinding(meta);
    const selected = new Set(binding.targets.map(getTokenTargetKey));
    const scenes = [...(game.scenes || [])]
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), game.i18n?.lang || undefined));
    const tokensByScene = scenes.map(scene => ({
      scene,
      tokens: [...(scene.tokens || [])]
        .sort((a, b) => String(a.name || a.actor?.name || "").localeCompare(String(b.name || b.actor?.name || ""), game.i18n?.lang || undefined))
    })).filter(group => group.tokens.length);
    const actors = [...(game.actors || [])]
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), game.i18n?.lang || undefined));
    return { binding, selected, tokensByScene, actors };
  }
  
  function buildTokenBindingDialogContent(page, bindingOverride = null) {
    const { binding, selected, tokensByScene, actors } = getTokenBindingDialogData(page, bindingOverride);
    const modeRows = [...TOKEN_BINDING_MODES].map(mode => `
      <label class="threeo-token-binding__mode">
        <input type="radio" name="tokenBindingMode" value="${mode}" ${binding.mode === mode ? "checked" : ""}>
        <span><i class="${mode === "manual" ? "fa-solid fa-hand" : mode === "presence" ? "fa-solid fa-location-dot" : mode === "gm-selected" ? "fa-solid fa-user-shield" : "fa-solid fa-user"}" aria-hidden="true"></i>${escapeHTML(getTokenBindingModeLabel(mode))}</span>
      </label>
    `).join("");
    const tokenGroups = tokensByScene.map(({ scene, tokens }) => `
      <section class="threeo-token-binding__group">
        <h3>${escapeHTML(scene.name || i18n("TOKEN_BINDING.UNKNOWN_SCENE"))}</h3>
        ${tokens.map(token => {
          const target = { kind: "token", sceneId: scene.id, tokenId: token.id };
          const key = getTokenTargetKey(target);
          const actorName = token.actor?.name && token.actor.name !== token.name ? ` · ${token.actor.name}` : "";
          return `<label class="threeo-token-binding__target" data-search="${escapeHTML(`${token.name || ""} ${actorName} ${scene.name || ""}`.toLocaleLowerCase())}">
            <input type="checkbox" name="tokenTargets" value="${escapeHTML(`${scene.id}:${token.id}`)}" ${selected.has(key) ? "checked" : ""}>
            <i class="fa-solid fa-chess-pawn" aria-hidden="true"></i>
            <span>${escapeHTML(token.name || token.actor?.name || i18n("TOKEN_BINDING.UNNAMED_TOKEN"))}${escapeHTML(actorName)}</span>
          </label>`;
        }).join("")}
      </section>
    `).join("");
    const actorRows = actors.map(actor => {
      const target = { kind: "actor", actorId: actor.id };
      return `<label class="threeo-token-binding__target" data-search="${escapeHTML(String(actor.name || "").toLocaleLowerCase())}">
        <input type="checkbox" name="actorTargets" value="${escapeHTML(actor.id)}" ${selected.has(getTokenTargetKey(target)) ? "checked" : ""}>
        <i class="fa-solid fa-user" aria-hidden="true"></i>
        <span>${escapeHTML(actor.name || i18n("TOKEN_BINDING.UNNAMED_ACTOR"))}</span>
      </label>`;
    }).join("");
    const controlledCount = getControlledTokenDocuments().length;
    return `
      <div class="threeo-token-binding">
        <p class="threeo-token-binding__hint">${escapeHTML(i18n("DIALOG.TOKENS_CONTENT"))}</p>
        <div class="threeo-token-binding__modes">${modeRows}</div>
        <div class="threeo-token-binding__toolbar">
          <label><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" data-role="token-search" placeholder="${escapeHTML(i18n("DIALOG.TOKENS_SEARCH"))}" autocomplete="off"></label>
          <button type="button" data-action="pick-on-scene" ${canvas?.scene ? "" : "disabled"}><i class="fa-solid fa-crosshairs" aria-hidden="true"></i>${escapeHTML(i18n("DIALOG.TOKENS_PICK_ON_SCENE"))}</button>
          <button type="button" data-action="use-controlled" ${controlledCount ? "" : "disabled"}><i class="fa-solid fa-object-group" aria-hidden="true"></i>${escapeHTML(i18n("DIALOG.TOKENS_USE_CONTROLLED", { count: controlledCount }))}</button>
          <button type="button" data-action="clear-targets"><i class="fa-solid fa-eraser" aria-hidden="true"></i>${escapeHTML(i18n("DIALOG.TOKENS_CLEAR"))}</button>
        </div>
        <div class="threeo-token-binding__columns">
          <section class="threeo-token-binding__column">
            <h2>${escapeHTML(i18n("DIALOG.TOKENS_EXACT"))}</h2>
            <div class="threeo-token-binding__list">${tokenGroups || `<div class="threeo-token-binding__empty">${escapeHTML(i18n("DIALOG.TOKENS_EMPTY"))}</div>`}</div>
          </section>
          <section class="threeo-token-binding__column">
            <h2>${escapeHTML(i18n("DIALOG.TOKENS_ACTORS"))}</h2>
            <p>${escapeHTML(i18n("DIALOG.TOKENS_ACTORS_NOTE"))}</p>
            <div class="threeo-token-binding__list">${actorRows || `<div class="threeo-token-binding__empty">${escapeHTML(i18n("DIALOG.TOKENS_ACTORS_EMPTY"))}</div>`}</div>
          </section>
        </div>
      </div>
    `;
  }
  
  function restoreControlledTokens(tokenIds) {
    if (!canvas?.tokens) return;
    canvas.tokens.releaseAll?.();
    for (const tokenId of tokenIds || []) {
      canvas.tokens.get(tokenId)?.control?.({ releaseOthers: false });
    }
  }
  
  function setScenePickerTokenVisual(token, selected) {
    if (!token) return;
    if (selected) token.control?.({ releaseOthers: false });
    else token.release?.();
  }
  
  function updateScenePickerPanel(panel, count) {
    const counter = panel?.querySelector?.('[data-role="count"]');
    if (counter) counter.textContent = i18n("DIALOG.TOKENS_PICK_COUNT", { count });
  }
  
  function findVisibleTokenAtClientPoint(clientX, clientY) {
    if (!canvas?.ready) return null;
    const x = Number(clientX);
    const y = Number(clientY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

    const point = canvas.canvasCoordinatesFromClient?.({ x, y });
    if (!point) return null;
    return findVisibleTokenAtCanvasPoint(point.x, point.y);
  }
  
  function mergeScenePickerTargets(binding, selectedTokenIds) {
    const normalized = sanitizeTokenBinding(binding);
    const currentSceneId = String(canvas?.scene?.id || "");
    const retained = normalized.targets.filter(target => (
      target.kind !== "token" || String(target.sceneId || "") !== currentSceneId
    ));
    const selectedTargets = [...selectedTokenIds]
      .map(tokenId => sanitizeTokenTarget({ kind: "token", sceneId: currentSceneId, tokenId }))
      .filter(Boolean);
    const targets = sanitizeTokenTargets([...retained, ...selectedTargets]);
    return sanitizeTokenBinding({
      enabled: targets.length > 0,
      mode: normalized.mode,
      targets
    });
  }
  
  function pickTokensOnCurrentScene(binding) {
    if (!isGM() || !canvas?.ready || !canvas?.scene || !canvas?.tokens) {
      return Promise.resolve(null);
    }
    if (activeSceneTokenPicker) activeSceneTokenPicker.finish?.(false);
  
    const normalized = sanitizeTokenBinding(binding);
    const currentSceneId = String(canvas.scene.id);
    const originalControlled = getControlledTokenDocuments().map(token => token.id);
    const selectedTokenIds = new Set(
      normalized.targets
        .filter(target => target.kind === "token" && String(target.sceneId) === currentSceneId)
        .map(target => String(target.tokenId))
    );
  
    const panel = document.createElement("section");
    panel.className = "ginzzzu-scene-token-picker";
    panel.innerHTML = `
      <div class="ginzzzu-scene-token-picker__copy">
        <i class="fa-solid fa-crosshairs" aria-hidden="true"></i>
        <div>
          <strong>${escapeHTML(i18n("DIALOG.TOKENS_PICK_TITLE"))}</strong>
          <span>${escapeHTML(i18n("DIALOG.TOKENS_PICK_HINT"))}</span>
        </div>
      </div>
      <div class="ginzzzu-scene-token-picker__count" data-role="count"></div>
      <div class="ginzzzu-scene-token-picker__actions">
        <button type="button" data-action="clear"><i class="fa-solid fa-eraser" aria-hidden="true"></i>${escapeHTML(i18n("DIALOG.TOKENS_PICK_CLEAR"))}</button>
        <button type="button" data-action="cancel"><i class="fa-solid fa-xmark" aria-hidden="true"></i>${escapeHTML(i18n("DIALOG.TOKENS_PICK_CANCEL"))}</button>
        <button type="button" class="is-primary" data-action="done"><i class="fa-solid fa-check" aria-hidden="true"></i>${escapeHTML(i18n("DIALOG.TOKENS_PICK_DONE"))}</button>
      </div>
    `;
    document.body.append(panel);
    document.body.classList.add("ginzzzu-scene-token-picking");
  
    // Mark the temporary mode before changing Token controls so controlToken
    // hooks cannot affect conditional sticker visibility or player sharing.
    activeSceneTokenPicker = { suppressTokenRefresh: true, finish: null };
  
    // During this temporary mode token control is only a visual selection aid.
    canvas.tokens.releaseAll?.();
    for (const tokenId of selectedTokenIds) {
      setScenePickerTokenVisual(canvas.tokens.get(tokenId), true);
    }
    updateScenePickerPanel(panel, selectedTokenIds.size);
  
    return new Promise(resolve => {
      let completed = false;
  
      const finish = keepChanges => {
        if (completed) return;
        completed = true;
        document.removeEventListener("pointerdown", onDocumentPointer, true);
        document.removeEventListener("keydown", onKeyDown, true);
        panel.remove();
        document.body.classList.remove("ginzzzu-scene-token-picking");
        restoreControlledTokens(originalControlled);
        const result = keepChanges
          ? mergeScenePickerTargets(normalized, selectedTokenIds)
          : null;
        activeSceneTokenPicker = null;
        resolve(result);
      };
  
      const clear = () => {
        selectedTokenIds.clear();
        canvas.tokens.releaseAll?.();
        updateScenePickerPanel(panel, 0);
      };
  
      const onDocumentPointer = event => {
        if (event.button !== 0) return;
        if (event.target?.closest?.(".ginzzzu-scene-token-picker")) return;
  
        // Only Canvas clicks participate in token picking. Sidebars, Scene
        // Controls, hotbar and all other Foundry interface elements remain
        // fully interactive even when a token happens to be behind them.
        const board = canvas?.app?.view || document.querySelector("#board");
        if (event.target !== board && !event.target?.closest?.("#board")) return;
  
        const token = findVisibleTokenAtClientPoint(event.clientX, event.clientY);
        if (!token) return; // Keep the rest of Foundry fully interactive.
  
        event.preventDefault();
        event.stopImmediatePropagation?.();
        event.stopPropagation?.();
        const tokenId = String(token.document?.id || token.id || "");
        if (!tokenId) return;
        const selected = !selectedTokenIds.has(tokenId);
        if (selected) selectedTokenIds.add(tokenId);
        else selectedTokenIds.delete(tokenId);
        setScenePickerTokenVisual(token, selected);
        updateScenePickerPanel(panel, selectedTokenIds.size);
      };
  
      const onKeyDown = event => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        finish(false);
      };
  
      panel.addEventListener("click", event => {
        const action = event.target.closest?.("[data-action]")?.dataset?.action;
        if (!action) return;
        event.preventDefault();
        event.stopPropagation();
        if (action === "clear") clear();
        else if (action === "cancel") finish(false);
        else if (action === "done") finish(true);
      });
  
      document.addEventListener("pointerdown", onDocumentPointer, true);
      document.addEventListener("keydown", onKeyDown, true);
      activeSceneTokenPicker = { finish, suppressTokenRefresh: true };
    });
  }
  
  function requestSceneTokenPickerFromDialog(root) {
    const dialog = root?.closest?.("dialog.application, .application, .window-app, [role=\"dialog\"]");
    const submit = dialog?.querySelector?.(
      'button[data-action="scene-pick-submit"], button[data-button="scene-pick-submit"]'
    );
    submit?.click?.();
  }
  
  function handleTokenBindingDialogInteraction(event) {
    const root = event.target?.closest?.(".threeo-token-binding");
    if (!root) return;
    const action = event.target.closest?.("[data-action]")?.dataset?.action;
    if (action === "pick-on-scene") {
      event.preventDefault();
      event.stopPropagation();
      requestSceneTokenPickerFromDialog(root);
      return;
    }
    if (action === "use-controlled") {
      event.preventDefault();
      const keys = new Set(getControlledTokenDocuments().map(tokenDocumentToExactTarget).filter(Boolean).map(getTokenTargetKey));
      for (const input of root.querySelectorAll('input[name="tokenTargets"]')) {
        const [sceneId, tokenId] = String(input.value || "").split(":");
        if (keys.has(getTokenTargetKey({ kind: "token", sceneId, tokenId }))) input.checked = true;
      }
      return;
    }
    if (action === "clear-targets") {
      event.preventDefault();
      for (const input of root.querySelectorAll('input[name="tokenTargets"], input[name="actorTargets"]')) input.checked = false;
      return;
    }
    if (event.target.matches?.('[data-role="token-search"]')) {
      const query = String(event.target.value || "").trim().toLocaleLowerCase();
      for (const row of root.querySelectorAll(".threeo-token-binding__target")) {
        row.hidden = !!query && !String(row.dataset.search || "").includes(query);
      }
      for (const group of root.querySelectorAll(".threeo-token-binding__group")) {
        group.hidden = !group.querySelector(".threeo-token-binding__target:not([hidden])");
      }
    }
  }
  
  function readTokenBindingForm(form) {
    if (!form) return null;
    const targets = [];
    for (const input of form.querySelectorAll('input[name="tokenTargets"]:checked')) {
      const [sceneId, tokenId] = String(input.value || "").split(":");
      const target = sanitizeTokenTarget({ kind: "token", sceneId, tokenId });
      if (target) targets.push(target);
    }
    for (const input of form.querySelectorAll('input[name="actorTargets"]:checked')) {
      const target = sanitizeTokenTarget({ kind: "actor", actorId: input.value });
      if (target) targets.push(target);
    }
    const mode = sanitizeTokenBindingMode(form.elements?.tokenBindingMode?.value);
    return sanitizeTokenBinding({ enabled: targets.length > 0, mode, targets });
  }
  
  async function waitForTokenBindingDialog(page, draft) {
    const content = buildTokenBindingDialogContent(page, draft);
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  
    document.addEventListener("input", handleTokenBindingDialogInteraction, true);
    document.addEventListener("click", handleTokenBindingDialogInteraction, true);
    try {
      if (DialogV2?.wait) {
        return await DialogV2.wait({
          classes: ["threeo-token-binding-dialog"],
          window: { title: i18n("DIALOG.TOKENS_TITLE", { name: page.name || i18n("DEFAULTS.UNTITLED") }) },
          content,
          buttons: [{
            action: "save",
            label: i18n("DIALOG.TOKENS_SAVE"),
            icon: "fa-solid fa-check",
            default: true,
            callback: (_event, button) => ({ action: "save", binding: readTokenBindingForm(button.form) })
          }, {
            action: "scene-pick-submit",
            label: i18n("DIALOG.TOKENS_PICK_ON_SCENE"),
            icon: "fa-solid fa-crosshairs",
            callback: (_event, button) => ({ action: "pick", binding: readTokenBindingForm(button.form) })
          }, {
            action: "cancel",
            label: i18n("DIALOG.TOKENS_CANCEL"),
            icon: "fa-solid fa-xmark"
          }],
          rejectClose: false,
          modal: true
        });
      }
  
      if (globalThis.Dialog) {
        return await new Promise(resolve => {
          new Dialog({
            title: i18n("DIALOG.TOKENS_TITLE", { name: page.name || i18n("DEFAULTS.UNTITLED") }),
            content,
            buttons: {
              save: {
                label: i18n("DIALOG.TOKENS_SAVE"),
                callback: html => resolve({ action: "save", binding: readTokenBindingForm(html?.[0]?.querySelector("form") || html?.[0]) })
              },
              "scene-pick-submit": {
                label: i18n("DIALOG.TOKENS_PICK_ON_SCENE"),
                callback: html => resolve({ action: "pick", binding: readTokenBindingForm(html?.[0]?.querySelector("form") || html?.[0]) })
              },
              cancel: {
                label: i18n("DIALOG.TOKENS_CANCEL"),
                callback: () => resolve(null)
              }
            },
            default: "save",
            close: () => resolve(null)
          }).render(true);
        });
      }
      return null;
    } finally {
      document.removeEventListener("input", handleTokenBindingDialogInteraction, true);
      document.removeEventListener("click", handleTokenBindingDialogInteraction, true);
    }
  }
  
  async function openStickerTokenDialog(pageOrId, { initialBinding = null } = {}) {
    const page = resolveStickerPage(pageOrId);
    if (!page) throw new Error(i18n("ERRORS.PAGE_NOT_FOUND"));
  
    let draft = initialBinding && typeof initialBinding === "object"
      ? sanitizeTokenBinding(initialBinding)
      : getStickerTokenBinding(page.getFlag(NS, FLAGS.page) || {});
    let result = null;
  
    while (true) {
      const dialogResult = await waitForTokenBindingDialog(page, draft);
      if (!dialogResult || typeof dialogResult !== "object") return null;
  
      if (dialogResult.action === "pick") {
        draft = sanitizeTokenBinding(dialogResult.binding || draft);
        // DialogV2.wait resolves only after the modal has been fully closed,
        // so the Canvas and all standard Foundry controls are available here.
        const picked = await pickTokensOnCurrentScene(draft);
        if (picked) draft = picked;
        continue;
      }
  
      if (dialogResult.action === "save") {
        result = sanitizeTokenBinding(dialogResult.binding);
        break;
      }
      return null;
    }
  
    const updatedPage = await updateSticker(page, { tokenBinding: result });
    ui.notifications?.info?.(result.enabled ? i18n("NOTIFICATIONS.TOKENS_UPDATED") : i18n("NOTIFICATIONS.TOKENS_CLEARED"));
    refreshStickerCatalog();
    scheduleTokenDependentRefresh({ broadcast: true });
  
    if (result.enabled && result.mode === "player-selected") {
      const share = getStickerShare(updatedPage.getFlag(NS, FLAGS.page) || {});
      if (!share.enabled) {
        ui.notifications?.warn?.(i18n("NOTIFICATIONS.PLAYER_TRIGGER_NEEDS_RECIPIENTS"));
        await openStickerShareDialog(updatedPage);
      }
    }
    return result;
  }
  
  async function bindControlledTokensToSticker(pageOrId) {
    const page = resolveStickerPage(pageOrId);
    if (!page) throw new Error(i18n("ERRORS.PAGE_NOT_FOUND"));
    const newTargets = getControlledTokenDocuments().map(tokenDocumentToExactTarget).filter(Boolean);
    if (!newTargets.length) {
      ui.notifications?.warn?.(i18n("ERRORS.NO_CONTROLLED_TOKENS"));
      return 0;
    }
    const current = getStickerTokenBinding(page.getFlag(NS, FLAGS.page) || {});
    const next = sanitizeTokenBinding({
      enabled: true,
      mode: current.enabled ? current.mode : "presence",
      targets: [...current.targets, ...newTargets]
    });
    await updateSticker(page, { tokenBinding: next });
    ui.notifications?.info?.(i18n("NOTIFICATIONS.CONTROLLED_TOKENS_BOUND", { count: newTargets.length }));
    return newTargets.length;
  }
  
  async function resolveDroppedTokenBindingTarget(event) {
    const EditorClass = getTextEditorClass();
    let data = null;
    try { data = EditorClass?.getDragEventData?.(event) || null; } catch (_error) { data = null; }
    const uuid = String(data?.uuid || "");
    let document = null;
    if (uuid && typeof globalThis.fromUuid === "function") {
      try { document = await globalThis.fromUuid(uuid); } catch (_error) { document = null; }
    }
    if (!document && data?.type === "Token" && data?.sceneId && data?.id) {
      document = game.scenes?.get(data.sceneId)?.tokens?.get(data.id) || null;
    }
    if (document?.documentName === "Token") return tokenDocumentToExactTarget(document);
    if (document?.documentName === "Actor") return sanitizeTokenTarget({ kind: "actor", actorId: document.id });
    return null;
  }
  
  function bindTokenBindingDrop(element, marker, page) {
    if (!marker || !page) return;
    marker.addEventListener("dragenter", event => {
      event.preventDefault();
      event.stopPropagation();
      marker.classList.add("is-drop-target");
    });
    marker.addEventListener("dragover", event => {
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "link";
      marker.classList.add("is-drop-target");
    });
    marker.addEventListener("dragleave", () => marker.classList.remove("is-drop-target"));
    marker.addEventListener("drop", event => {
      event.preventDefault();
      event.stopPropagation();
      marker.classList.remove("is-drop-target");
      void (async () => {
        const target = await resolveDroppedTokenBindingTarget(event);
        if (!target) {
          ui.notifications?.warn?.(i18n("ERRORS.UNSUPPORTED_TOKEN_DROP"));
          return;
        }

        const currentPage = resolveStickerPage(page) || page;
        const current = getStickerTokenBinding(currentPage.getFlag(NS, FLAGS.page) || {});
        const draft = sanitizeTokenBinding({
          enabled: true,
          mode: current.enabled ? current.mode : "presence",
          targets: [...current.targets, target]
        });

        await openStickerTokenDialog(currentPage, { initialBinding: draft });
      })().catch(error => {
        console.error(i18n("LOG.TOKEN_BIND_FAILED"), error);
        ui.notifications?.error?.(i18n("ERRORS.TOKEN_BIND_FAILED"));
      });
    });
  }
  
  function getNavigableTokenCandidates(binding) {
    const normalized = sanitizeTokenBinding(binding);
    const candidates = [];
    const seen = new Set();
    const add = token => {
      if (!token) return;
      const key = `${token.parent?.id}:${token.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      candidates.push(token);
    };
    for (const target of normalized.targets) {
      if (target.kind === "token") add(resolveExactTokenTarget(target));
      else {
        const actor = game.actors?.get(target.actorId);
        if (actor?.getDependentTokens) for (const token of actor.getDependentTokens()) add(token);
        else for (const token of getAllWorldTokenDocuments()) if (tokenDocumentMatchesTarget(token, target)) add(token);
      }
    }
    return candidates.sort((a, b) => {
      const ac = a.parent?.id === canvas?.scene?.id ? 0 : 1;
      const bc = b.parent?.id === canvas?.scene?.id ? 0 : 1;
      return ac - bc || String(a.name || "").localeCompare(String(b.name || ""), game.i18n?.lang || undefined);
    });
  }
  
  async function chooseNavigableToken(candidates) {
    if (candidates.length <= 1) return candidates[0] || null;
    const rows = candidates.map((token, index) => `<label class="threeo-token-navigate__row"><input type="radio" name="tokenCandidate" value="${index}" ${index === 0 ? "checked" : ""}><span>${escapeHTML(token.name || token.actor?.name || i18n("TOKEN_BINDING.UNNAMED_TOKEN"))}</span><small>${escapeHTML(token.parent?.name || i18n("TOKEN_BINDING.UNKNOWN_SCENE"))}</small></label>`).join("");
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    if (DialogV2?.wait) {
      const result = await DialogV2.wait({
        classes: ["threeo-token-navigate-dialog"],
        window: { title: i18n("DIALOG.TOKEN_NAVIGATE_TITLE") },
        content: `<div class="threeo-token-navigate">${rows}</div>`,
        buttons: [{ action: "open", label: i18n("DIALOG.TOKEN_NAVIGATE_OPEN"), icon: "fa-solid fa-location-crosshairs", default: true, callback: (_event, button) => Number(button.form?.elements?.tokenCandidate?.value) }, { action: "cancel", label: i18n("DIALOG.TOKENS_CANCEL"), icon: "fa-solid fa-xmark" }],
        rejectClose: false,
        modal: true
      });
      return Number.isInteger(result) ? candidates[result] || null : null;
    }
    return candidates[0];
  }
  
  function waitForCanvasScene(sceneId, timeout = 5000) {
    if (canvas?.scene?.id === sceneId) return Promise.resolve();
    return new Promise(resolve => {
      let settled = false;
      const finish = () => { if (settled) return; settled = true; resolve(); };
      const hookId = Hooks.on("canvasReady", canvasInstance => {
        if (canvasInstance?.scene?.id !== sceneId && canvas?.scene?.id !== sceneId) return;
        Hooks.off("canvasReady", hookId);
        finish();
      });
      window.setTimeout(() => { Hooks.off("canvasReady", hookId); finish(); }, timeout);
    });
  }
  
  async function goToLinkedToken(pageOrId) {
    const page = resolveStickerPage(pageOrId);
    if (!page) throw new Error(i18n("ERRORS.PAGE_NOT_FOUND"));
    const binding = getStickerTokenBinding(page.getFlag(NS, FLAGS.page) || {});
    const candidates = getNavigableTokenCandidates(binding);
    if (!candidates.length) {
      ui.notifications?.warn?.(i18n("ERRORS.NO_LINKED_TOKENS"));
      return false;
    }
    const tokenDocument = await chooseNavigableToken(candidates);
    if (!tokenDocument) return false;
    const scene = tokenDocument.parent;
    if (scene?.id && canvas?.scene?.id !== scene.id) {
      await scene.view();
      await waitForCanvasScene(scene.id);
    }
    const token = canvas?.tokens?.get(tokenDocument.id);
    if (!token) {
      ui.notifications?.warn?.(i18n("ERRORS.TOKEN_NOT_ON_CANVAS"));
      return false;
    }
    token.control?.({ releaseOthers: true });
    const center = token.center || { x: token.document.x, y: token.document.y };
    await canvas?.animatePan?.({ x: center.x, y: center.y, scale: Math.max(Number(canvas.stage?.scale?.x) || 1, 1) });
    return true;
  }
  
  function scheduleTokenDependentRefresh({ broadcast = true } = {}) {
    if (activeSceneTokenPicker?.suppressTokenRefresh) return;
    window.clearTimeout(moduleState.tokens.visibilityTimer);
    moduleState.tokens.visibilityTimer = window.setTimeout(() => {
      moduleState.tokens.visibilityTimer = 0;
      if (isGM()) {
        const pages = getStickerPages().filter(page => getStickerTokenBinding(page.getFlag(NS, FLAGS.page) || {}).enabled);
        Promise.all(pages.map(page => refreshStickerElement(page))).then(refreshStickerCatalog).catch(error => console.error(i18n("LOG.TOKEN_VISIBILITY_REFRESH_FAILED"), error));
        if (broadcast) scheduleShareBroadcast();
      } else {
        renderPlayerSharedStickers().catch(error => console.error(i18n("LOG.PLAYER_RENDER_FAILED"), error));
      }
    }, 40);
  }

  return {
    getTokenDocumentActorId,
    resolveExactTokenTarget,
    getAllWorldTokenDocuments,
    tokenDocumentMatchesTarget,
    tokenBindingMatchesDocuments,
    getCurrentSceneTokenDocuments,
    getControlledTokenDocuments,
    getPlayerClickedTokenDocument,
    getPlayerClickedTokenDocuments,
    findTokenPlaceableFromPointerTarget,
    setPlayerClickedTokenDocument,
    handlePlayerTokenPointerDown,
    bindPlayerTokenClickTracking,
    isTokenBindingVisibleForGM,
    isTokenBindingVisibleForPlayerPayload,
    validateTokenBindingAgainstWorld,
    getTokenBindingModeLabel,
    getTokenTargetLabel,
    getTokenBindingSummary,
    tokenDocumentToExactTarget,
    getTokenBindingDialogData,
    buildTokenBindingDialogContent,
    restoreControlledTokens,
    setScenePickerTokenVisual,
    updateScenePickerPanel,
    findVisibleTokenAtClientPoint,
    mergeScenePickerTargets,
    pickTokensOnCurrentScene,
    requestSceneTokenPickerFromDialog,
    handleTokenBindingDialogInteraction,
    readTokenBindingForm,
    waitForTokenBindingDialog,
    openStickerTokenDialog,
    bindControlledTokensToSticker,
    resolveDroppedTokenBindingTarget,
    bindTokenBindingDrop,
    getNavigableTokenCandidates,
    chooseNavigableToken,
    waitForCanvasScene,
    goToLinkedToken,
    scheduleTokenDependentRefresh
  };
}
