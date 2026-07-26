import { NS, SETTINGS } from "../core/constants.js";
import { moduleState } from "../core/state.js";
import { getWorldKey } from "../core/utils.js";

export function getLayoutStore() {
  const raw = game.settings.get(NS, SETTINGS.layoutByWorld);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return foundry.utils.deepClone(raw);
}

export function getWorldLayout(store = getLayoutStore()) {
  const key = getWorldKey();
  const layout = store[key];
  return layout && typeof layout === "object" && !Array.isArray(layout)
    ? layout
    : {};
}

export function cloneLayoutData(value) {
  if (globalThis.foundry?.utils?.deepClone) return foundry.utils.deepClone(value);
  return JSON.parse(JSON.stringify(value ?? {}));
}

export async function waitForLayoutWrites() {
  try {
    await moduleState.layout.writeQueue;
  } catch (_error) {
    // The failed write has already been reported by its caller.
  }
}

export function writeWorldLayout(worldLayout) {
  const worldKey = getWorldKey();
  const snapshot = cloneLayoutData(worldLayout);
  moduleState.layout.writeQueue = moduleState.layout.writeQueue
    .catch(() => undefined)
    .then(async () => {
      const store = getLayoutStore();
      store[worldKey] = snapshot;
      await game.settings.set(NS, SETTINGS.layoutByWorld, store);
    });
  return moduleState.layout.writeQueue;
}
