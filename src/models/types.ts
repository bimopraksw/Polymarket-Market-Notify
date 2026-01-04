/**
 * Core data models and interfaces for the Polymarket Early-Active Market Notifier
 */

/**
 * Market data from Polymarket Gamma API
 */
export interface Market {
  id: string;
  question: string;
  slug: string;
  createdAt: Date;
  createdAtEstimated: boolean;  // true if using first-seen timestamp
  active: boolean;
  closed: boolean;
  volumeUsd: number;
  polymarketUrl: string;
}

/**
 * Extended market data for tracking and evaluation
 */
export interface TrackedMarket extends Market {
  firstSeenAt: Date;
  lastEvaluatedAt: Date | null;
  evaluationCount: number;
}

/**
 * Result of market evaluation against trigger conditions
 */
export interface EvaluationResult {
  marketId: string;
  shouldAlert: boolean;
  reason: string;
  volumeUsd: number;
  marketAgeMinutes: number;
}

/**
 * Alert notification payload
 */
export interface AlertPayload {
  title: string;           // Market question
  url: string;             // Direct Polymarket URL
  createdAt: string;       // ISO timestamp
  ageMinutes: number;      // Market age at alert time
  volumeUsd: number;       // Current traded volume
  explanation: string;     // "New market (age Xm) reached Y USD traded volume"
}

/**
 * System configuration with all fixed parameters
 */
export interface Config {
  // Fixed parameters (from requirements)
  newnessWindowMinutes: number;
  volumeThresholdUsd: number;
  gracePeriodMinutes: number;
  
  // Evaluation intervals (seconds)
  earlyEvaluationIntervalSec: number;   // 3-10 min age
  lateEvaluationIntervalSec: number;    // 10-30 min age
  
  // Discovery polling
  discoveryIntervalSec: number;
  
  // API configuration
  gammaApiBaseUrl: string;
  
  // Storage
  dbPath: string;
}