/**
 * Default configuration for the Polymarket Early-Active Market Notifier
 */

import { Config } from './models/types.js';

/**
 * Default configuration values based on requirements
 */
export const defaultConfig: Config = {
  // Fixed parameters (from requirements)
  newnessWindowMinutes: 30,
  volumeThresholdUsd: 500,
  gracePeriodMinutes: 3,
  
  // Evaluation intervals (seconds)
  earlyEvaluationIntervalSec: 20,   // 3-10 min age
  lateEvaluationIntervalSec: 60,    // 10-30 min age
  
  // Discovery polling
  discoveryIntervalSec: 30,
  
  // API configuration
  gammaApiBaseUrl: 'https://gamma-api.polymarket.com',
  
  // Storage
  dbPath: './data/polymarket-notifier.db'
};

/**
 * Get configuration with optional overrides
 */
export function getConfig(overrides: Partial<Config> = {}): Config {
  return {
    ...defaultConfig,
    ...overrides
  };
}