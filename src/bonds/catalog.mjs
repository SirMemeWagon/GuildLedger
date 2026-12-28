// Data-driven Confidant cast loader and validator.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DEFAULT_CAST_PATH = fileURLToPath(new URL('../../data/cast.json', import.meta.url));

/**
 * Validate a parsed cast.json payload and return an indexed, immutable structure.
 */
export function validateCast(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new TypeError('Cast data must be a JSON object');
  }
  if (!Array.isArray(raw.characters) || raw.characters.length === 0) {
    throw new TypeError('Cast data must define a non-empty characters array');
  }

  const charactersById = new Map();
  const scenesById = new Map();
  const characters = [];

  for (const c of raw.characters) {
    if (!c || typeof c.id !== 'string' || !c.id.trim()) {
      throw new TypeError('Every character must have a non-empty string id');
    }
    if (charactersById.has(c.id)) {
      throw new Error(`Duplicate character id: "${c.id}"`);
    }
    if (typeof c.name !== 'string' || !c.name.trim()) {
      throw new TypeError(`Character "${c.id}" must have a non-empty name`);
    }

    const scenes = (Array.isArray(c.scenes) ? c.scenes : []).map((scene, idx) => {
      if (!scene || typeof scene.id !== 'string' || !scene.id.trim()) {
        throw new TypeError(`Character "${c.id}" scene at index ${idx} missing id`);
      }
      if (scenesById.has(scene.id)) {
        throw new Error(`Duplicate scene id: "${scene.id}"`);
      }
      if (!Array.isArray(scene.choices) || scene.choices.length < 2) {
        throw new TypeError(`Scene "${scene.id}" must define at least 2 choices`);
      }
      const normalized = Object.freeze({
        ...scene,
        characterId: c.id,
        triggerRank: Number.isInteger(scene.triggerRank) ? scene.triggerRank : idx + 1,
        choices: Object.freeze(scene.choices.map((ch) => Object.freeze({ ...ch }))),
      });
      scenesById.set(normalized.id, normalized);
      return normalized;
    });

    const frozen = Object.freeze({
      ...c,
      favoriteGiftTags: Object.freeze(Array.isArray(c.favoriteGiftTags) ? [...c.favoriteGiftTags] : []),
      favoriteGiftGoods: Object.freeze(Array.isArray(c.favoriteGiftGoods) ? [...c.favoriteGiftGoods] : []),
      scenes: Object.freeze(scenes),
    });

    charactersById.set(frozen.id, frozen);
    characters.push(frozen);
  }

  return Object.freeze({
    schemaVersion: raw.schemaVersion ?? 1,
    castStatus: raw.castStatus ?? 'draft',
    characters: Object.freeze(characters),
    charactersById,
    scenesById,
  });
}

/**
 * Load and validate data/cast.json from disk.
 */
export function loadCast(filePath = DEFAULT_CAST_PATH) {
  const raw = JSON.parse(readFileSync(filePath, 'utf8'));
  return validateCast(raw);
}

/**
 * Look up a character by id, throwing if missing.
 */
export function getCharacter(cast, characterId) {
  const character = cast.charactersById.get(characterId);
  if (!character) {
    const err = new Error(`Unknown Confidant id: "${characterId}"`);
    err.code = 'UNKNOWN_CONFIDANT';
    throw err;
  }
  return character;
}

/**
 * Look up a scene by id across all characters, throwing if missing.
 */
export function getScene(cast, sceneId) {
  const scene = cast.scenesById.get(sceneId);
  if (!scene) {
    const err = new Error(`Unknown bond scene id: "${sceneId}"`);
    err.code = 'UNKNOWN_SCENE';
    throw err;
  }
  return scene;
}

/**
 * List characters, optionally filtered by archetype or simStatus.
 */
export function listCharacters(cast, { archetype, simStatus } = {}) {
  return cast.characters.filter((c) => {
    if (archetype && c.archetype !== archetype) return false;
    if (simStatus && c.simStatus !== simStatus) return false;
    return true;
  });
}

/**
 * Return scenes for a character whose triggerRank matches the given rank.
 */
export function getScenesForRank(character, rank) {
  return character.scenes.filter((scene) => scene.triggerRank === rank);
}
