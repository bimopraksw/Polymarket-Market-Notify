/**
 * Property-based tests for MarketEvaluator
 * Feature: polymarket-notifier, Property 4: Volume Threshold Enforcement
 * Feature: polymarket-notifier, Property 8: Market Status Validation
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { MarketEvaluator } from '../services/MarketEvaluator.js';
import { StateManager } from '../services/StateManager.js';
import { TrackedMarket } from '../models/types.js';
import { defaultConfig } from '../config.js';
import fs from 'fs';

describe('MarketEvaluator Property Tests', () => {
  let stateManager: StateManager;
  let marketEvaluator: MarketEvaluator;
  const testDbPath = './test-evaluator-property.db';

  beforeEach(() => {
    // Clean up any existing test database
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
    stateManager = new StateManager(testDbPath);
    marketEvaluator = new MarketEvaluator(stateManager, defaultConfig);
  });

  afterEach(() => {
    stateManager.close();
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
  });

  /**
   * Property 4: Volume Threshold Enforcement
   * For any market with traded volume less than 500 USD, the system SHALL NOT send an alert, 
   * regardless of market age or status.
   * **Validates: Requirements 3.5, 6.4**
   */
  it('Property 4: Volume Threshold Enforcement', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate markets with volume below threshold
        fc.record({
          id: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
          question: fc.string({ minLength: 1, maxLength: 200 }).filter(s => s.trim().length > 0),
          slug: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
          createdAt: fc.date({
            min: new Date(Date.now() - 25 * 60 * 1000), // 25 minutes ago (within window)
            max: new Date(Date.now() - 5 * 60 * 1000) // 5 minutes ago (past grace period)
          }),
          volumeUsd: fc.integer({ 
            min: 0, 
            max: Math.floor(defaultConfig.volumeThresholdUsd - 1), // Below threshold, use integer
          }),
          active: fc.constant(true), // Active market
          closed: fc.constant(false) // Not closed
        }),
        async (marketData) => {
          const market: TrackedMarket = {
            ...marketData,
            createdAtEstimated: false,
            polymarketUrl: `https://polymarket.com/${marketData.slug}`,
            firstSeenAt: marketData.createdAt,
            lastEvaluatedAt: null,
            evaluationCount: 0
          };

          // Property: Markets with volume below threshold should not trigger alerts
          await stateManager.addTrackedMarket(market);
          const result = await marketEvaluator.evaluateMarket(market);
          
          expect(result.shouldAlert).toBe(false);
          expect(result.reason).toMatch(/volume/i); // Case insensitive match
          expect(result.volumeUsd).toBeLessThan(defaultConfig.volumeThresholdUsd);
        }
      ),
      { numRuns: 25 }
    );
  }, 30000); // 30 second timeout for property test

  /**
   * Property 8: Market Status Validation
   * For any market that is closed or resolved, the system SHALL NOT send an alert, 
   * regardless of volume or age.
   * **Validates: Requirements 3.2**
   */
  it('Property 8: Market Status Validation', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate markets with invalid status (closed or inactive)
        fc.record({
          id: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
          question: fc.string({ minLength: 1, maxLength: 200 }).filter(s => s.trim().length > 0),
          slug: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
          createdAt: fc.date({
            min: new Date(Date.now() - 25 * 60 * 1000), // 25 minutes ago (within window)
            max: new Date(Date.now() - 5 * 60 * 1000) // 5 minutes ago (past grace period)
          }).filter(date => !isNaN(date.getTime())), // Ensure valid date
          volumeUsd: fc.integer({ 
            min: defaultConfig.volumeThresholdUsd, 
            max: defaultConfig.volumeThresholdUsd * 10 // Above threshold, use integer
          }),
          // Generate invalid status combinations
          status: fc.oneof(
            fc.record({ active: fc.constant(false), closed: fc.boolean() }), // Inactive
            fc.record({ active: fc.boolean(), closed: fc.constant(true) })   // Closed
          )
        }),
        async (marketData) => {
          const market: TrackedMarket = {
            id: marketData.id,
            question: marketData.question,
            slug: marketData.slug,
            createdAt: marketData.createdAt,
            createdAtEstimated: false,
            active: marketData.status.active,
            closed: marketData.status.closed,
            volumeUsd: marketData.volumeUsd,
            polymarketUrl: `https://polymarket.com/${marketData.slug}`,
            firstSeenAt: marketData.createdAt,
            lastEvaluatedAt: null,
            evaluationCount: 0
          };

          // Property: Markets with invalid status should not trigger alerts
          await stateManager.addTrackedMarket(market);
          const result = await marketEvaluator.evaluateMarket(market);
          
          expect(result.shouldAlert).toBe(false);
          
          // Verify the reason mentions status issues
          const reasonLower = result.reason.toLowerCase();
          const hasStatusReason = reasonLower.includes('active') || 
                                 reasonLower.includes('closed') || 
                                 reasonLower.includes('status');
          expect(hasStatusReason).toBe(true);
        }
      ),
      { numRuns: 25 }
    );
  }, 30000); // 30 second timeout for property test
});