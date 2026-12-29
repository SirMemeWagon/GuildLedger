export {
  DEFAULT_LEGACY_PATH,
  validateLegacyConfig,
  loadLegacyConfig,
  getLifeStage,
} from './catalog.mjs';

export {
  createLegacyState,
  addChild,
  recordHeirloom,
  advanceLegacyCycles,
  getLegacyHouseholdBonuses,
  passLedgerToHeir,
} from './engine.mjs';
