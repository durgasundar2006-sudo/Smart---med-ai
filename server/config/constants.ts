/**
 * Central business rules and inventory analysis thresholds
 * for the SmartMed AI backend engine.
 */

export const INVENTORY_THRESHOLDS = {
  // Stage 6: Stockout prediction thresholds (in days of remaining supply)
  CRITICAL_DAYS_REMAINING: 3,
  HIGH_RISK_DAYS_REMAINING: 7,
  WARNING_DAYS_REMAINING: 15,

  // Stage 7: Expiry monitoring thresholds (in days until expiration)
  CRITICAL_EXPIRY_DAYS: 7,
  HIGH_RISK_EXPIRY_DAYS: 30,
  WARNING_EXPIRY_DAYS: 60,

  // Stage 9: Procurement planning target coverage window (days of supply)
  TARGET_COVERAGE_DAYS: 30,

  // Stage 8: Minimum surplus factor above minimum stock required before lending
  SURPLUS_SAFETY_MULTIPLIER: 1.5,
} as const;

export const SYSTEM_NOTICE = {
  dataMode: 'Demonstration Data',
  disclaimer:
    'Simulated hospital inventory records for supply-chain analysis only. Not for clinical or medical treatment decisions.',
} as const;
