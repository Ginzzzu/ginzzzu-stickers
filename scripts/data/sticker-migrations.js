import { SCHEMA_VERSION } from '../core/constants.js';

export function migrateStickerSceneLevels(meta) {
  if ((Number(meta.schemaVersion) || 0) >= SCHEMA_VERSION) return meta;
  return { ...meta, sceneLevels: meta.sceneLevels ?? {}, schemaVersion: SCHEMA_VERSION };
}
