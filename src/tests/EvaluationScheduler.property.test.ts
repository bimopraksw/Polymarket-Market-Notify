/**
 * Property-based tests for EvaluationScheduler
 * Feature: polymarket-notifier, Property 3: Newness Window Expiration
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { EvaluationScheduler } from '../services/EvaluationScheduler.js';
import { TrackedMarket } from '../models/types.js';
import { defaultConfig } from '../config.js';

describe('EvaluationScheduler Property Tests', () => {
  const scheduler = new EvaluationScheduler(defaultConfig);

  // Helper to create a test market
  const createTestMarket = (createdAt: Date, lastEvaluatedAt: Date | null = null): TrackedMarket => ({
    id: 'test-market',
    question: 'Test Market?',
    slug: 'test-market',
    createdAt,
    createdAtEstimated: false,
    active: true,
    closed: false,
    volumeUsd: 100,
    polymarketUrl: 'https://polymarket.com/test',
    firstSeenAt: createdAt,
    lastEvaluatedAt,
    evaluationCount: 0
  });

  /**
   * Property 3: Newness Window Expiration
   * For any market with age greater than 30 minutes, the system SHALL NOT send an alert, 
   * even if the market's volume exceeds 500 USD.
   * **Validates: Requirements 2.4, 6.5**
   */
  it('Property 3: Newness Window Expiration', () => {
    fc.assert(
      fc.property(
        // Generate markets that are older than the newness window
        fc.record({
          createdAt: fc.date({
            min: new Date(Date.now() - 2 * 60 * 60 * 1000), // 2 hours ago
            max: new Date(Date.now() - (defaultConfig.newnessWindowMinutes + 1) * 60 * 1000) // At least 31 minutes ago
          }),
          currentTime: fc.date({
            min: new Date(Date.now() - 30 * 60 * 1000), // 30 minutes ago
            max: new Date() // now
          })
        }).filter(({ createdAt, currentTime }) => {
          const ageMinutes = (currentTime.getTime() - createdAt.getTime()) / (1000 * 60);
          return ageMinutes > defaultConfig.newnessWindowMinutes;
        }),
        ({ createdAt, currentTime }) => {
          const market = createTestMarket(createdAt);
          const ageMinutes = scheduler.getMarketAgeMinutes(market, currentTime);
          
          // Property: Markets older than newness window should be expired
          const shouldExpire = scheduler.shouldExpireMarket(market, currentTime);
          expect(shouldExpire).toBe(true);
          
          // Property: Markets older than newness window should not get evaluation intervals
          const interval = scheduler.getEvaluationInterval(market, currentTime);
          expect(interval).toBeNull();
          
          // Property: Markets older than newness window should not be included in evaluation list
          const marketsToEvaluate = scheduler.getMarketsToEvaluate([market], currentTime);
          expect(marketsToEvaluate).toHaveLength(0);
          
          // Verify the age is indeed beyond the window
          expect(ageMinutes).toBeGreaterThan(defaultConfig.newnessWindowMinutes);
        }
      ),
      { numRuns: 25 }
    );
  }, 30000); // 30 second timeout for property test
});