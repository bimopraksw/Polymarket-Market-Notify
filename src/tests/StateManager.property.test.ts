/**
 * Property-based tests for StateManager
 * Feature: polymarket-notifier, Property 5: State Persistence Round-Trip
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { StateManager } from '../services/StateManager.js';
import { TrackedMarket } from '../models/types.js';
import fs from 'fs';

describe('StateManager Property Tests', () => {
  let stateManager: StateManager;
  const testDbPath = './test-state-property.db';

  beforeEach(async () => {
    // Clean up any existing test database
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
    stateManager = new StateManager(testDbPath);
    
    // Ensure clean state by clearing any existing data
    const existingTracked = await stateManager.getTrackedMarkets();
    for (const market of existingTracked) {
      await stateManager.removeTrackedMarket(market.id);
    }
  });

  afterEach(() => {
    stateManager.close();
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
  });

  /**
   * Property 5: State Persistence Round-Trip
   * For any tracked market or alerted market ID written to persistent storage, 
   * reading from storage after a simulated restart SHALL return an equivalent record.
   * **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5**
   */
  it('Property 5: State Persistence Round-Trip', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate arbitrary tracked markets and alerted market IDs
        fc.record({
          trackedMarkets: fc.array(
            fc.record({
              id: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
              question: fc.string({ minLength: 1, maxLength: 200 }).filter(s => s.trim().length > 0),
              slug: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
              createdAt: fc.date({
                min: new Date(Date.now() - 30 * 60 * 1000), // 30 minutes ago
                max: new Date() // now
              }),
              createdAtEstimated: fc.boolean(),
              active: fc.boolean(),
              closed: fc.boolean(),
              volumeUsd: fc.float({ min: 0, max: 10000, noNaN: true }),
              polymarketUrl: fc.webUrl(),
              firstSeenAt: fc.date({
                min: new Date(Date.now() - 30 * 60 * 1000),
                max: new Date()
              }),
              lastEvaluatedAt: fc.option(fc.date({
                min: new Date(Date.now() - 30 * 60 * 1000),
                max: new Date()
              }), { nil: null }),
              evaluationCount: fc.integer({ min: 0, max: 100 })
            }),
            { minLength: 0, maxLength: 5 }
          ).map(markets => {
            // Ensure unique IDs
            const seenIds = new Set<string>();
            return markets.filter(market => {
              if (seenIds.has(market.id)) {
                return false;
              }
              seenIds.add(market.id);
              return true;
            });
          }),
          alertedMarketIds: fc.array(
            fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
            { minLength: 0, maxLength: 5 }
          ).map(ids => [...new Set(ids)]) // Remove duplicates
        }),
        async ({ trackedMarkets, alertedMarketIds }) => {
          // Write tracked markets to storage
          for (const market of trackedMarkets) {
            await stateManager.addTrackedMarket(market);
          }

          // Write alerted market IDs to storage
          for (const marketId of alertedMarketIds) {
            await stateManager.markMarketAlerted(marketId);
          }

          // Simulate restart by closing and reopening the database
          stateManager.close();
          const newStateManager = new StateManager(testDbPath);

          try {
            // Read tracked markets from storage
            const retrievedTrackedMarkets = await newStateManager.getTrackedMarkets();

            // Property: All tracked markets should be retrievable with equivalent data
            expect(retrievedTrackedMarkets).toHaveLength(trackedMarkets.length);
            
            for (const originalMarket of trackedMarkets) {
              const retrievedMarket = retrievedTrackedMarkets.find(m => m.id === originalMarket.id);
              expect(retrievedMarket).toBeDefined();
              
              if (retrievedMarket) {
                // Verify all fields are equivalent
                expect(retrievedMarket.id).toBe(originalMarket.id);
                expect(retrievedMarket.question).toBe(originalMarket.question);
                expect(retrievedMarket.slug).toBe(originalMarket.slug);
                expect(retrievedMarket.createdAt.getTime()).toBe(originalMarket.createdAt.getTime());
                expect(retrievedMarket.createdAtEstimated).toBe(originalMarket.createdAtEstimated);
                expect(retrievedMarket.active).toBe(originalMarket.active);
                expect(retrievedMarket.closed).toBe(originalMarket.closed);
                expect(retrievedMarket.volumeUsd).toBe(originalMarket.volumeUsd);
                expect(retrievedMarket.polymarketUrl).toBe(originalMarket.polymarketUrl);
                expect(retrievedMarket.firstSeenAt.getTime()).toBe(originalMarket.firstSeenAt.getTime());
                expect(retrievedMarket.evaluationCount).toBe(originalMarket.evaluationCount);
                
                // Handle nullable lastEvaluatedAt
                if (originalMarket.lastEvaluatedAt === null) {
                  expect(retrievedMarket.lastEvaluatedAt).toBeNull();
                } else {
                  expect(retrievedMarket.lastEvaluatedAt?.getTime()).toBe(originalMarket.lastEvaluatedAt.getTime());
                }
              }
            }

            // Property: All alerted market IDs should be retrievable
            for (const marketId of alertedMarketIds) {
              const isAlerted = await newStateManager.isMarketAlerted(marketId);
              expect(isAlerted).toBe(true);
            }

            // Property: Non-alerted markets should not be marked as alerted
            const nonAlertedIds = trackedMarkets
              .map(m => m.id)
              .filter(id => !alertedMarketIds.includes(id));
            
            for (const marketId of nonAlertedIds) {
              const isAlerted = await newStateManager.isMarketAlerted(marketId);
              expect(isAlerted).toBe(false);
            }

          } finally {
            newStateManager.close();
          }
        }
      ),
      { numRuns: 25 }
    );
  }, 30000); // 30 second timeout for property test
});