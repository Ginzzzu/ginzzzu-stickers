import { getStickerSceneIds, i18n, sanitizeScope } from '../core/utils.js';

// Missing scene keys mean all levels; an explicit empty list must never broaden visibility.
export function sanitizeSceneLevels(value, sceneIds) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(sceneIds.filter(id => Object.hasOwn(value, id)).map(id => [id,
    Array.isArray(value[id]) ? [...new Set(value[id].filter(level => typeof level === 'string').map(level => level.trim()).filter(Boolean))] : []
  ]));
}

export function isStickerLevelVisible(meta, sceneId = globalThis.canvas?.scene?.id, levelId = globalThis.canvas?.level?.id) {
  if (sanitizeScope(meta?.scope) !== 'scene') return true;
  const selection = sanitizeSceneLevels(meta?.sceneLevels, getStickerSceneIds(meta));
  return !Object.hasOwn(selection, sceneId) || !!levelId && selection[sceneId].includes(levelId);
}

export function getSceneLevels(scene) {
  return [...(scene?.levels || [])].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
}

export function getSceneLevelLabel(meta, scene) {
  const selection = sanitizeSceneLevels(meta?.sceneLevels, getStickerSceneIds(meta));
  if (!Object.hasOwn(selection, scene.id)) return i18n('DIALOG.LEVELS_ALL');
  const levels = selection[scene.id].map(id => scene.levels?.get(id));
  const names = levels.filter(Boolean).map(level => level.name);
  if (!levels.length) return i18n('DIALOG.LEVELS_NONE');
  if (levels.some(level => !level)) names.push(i18n('DIALOG.LEVELS_MISSING'));
  return names.join(', ');
}
