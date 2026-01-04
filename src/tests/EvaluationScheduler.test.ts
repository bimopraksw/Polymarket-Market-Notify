/**
 * Tests for EvaluationScheduler class
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { EvaluationScheduler } from '../services/EvaluationScheduler.js';
import { TrackedMarket } from '../models/types.js';
import { defaultConfig } from '../config.js';

describe('EvaluationScheduler', () => {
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

  describe('getMarketAgeMinutes', () => {
    it('should calculate market age correctly', () => {
      const createdAt = new Date('2024-01-01T10:00:00Z');
      const currentTime = new Date('2024-01-01T10:05:00Z'); // 5 minutes later
      const market = createTestMarket(createdAt);

      const age = scheduler.getMarketAgeMinutes(market, currentTime);
      expect(age).toBe(5);
    });
  });

  describe('getEvaluationInterval', () => {
    it('should return null for markets in grace period (< 3 minutes)', () => {
      const createdAt = new Date('2024-01-01T10:00:00Z');
      const currentTime = new Date('2024-01-01T10:02:00Z'); // 2 minutes later
      const market = createTestMarket(createdAt);

      const interval = scheduler.getEvaluationInterval(market, currentTime);
      expect(interval).toBeNull();
    });

    it('should return 20 seconds for markets 3-10 minutes old', () => {
      const createdAt = new Date('2024-01-01T10:00:00Z');
      const currentTime = new Date('2024-01-01T10:05:00Z'); // 5 minutes later
      const market = createTestMarket(createdAt);

      const interval = scheduler.getEvaluationInterval(market, currentTime);
      expect(interval).toBe(20);
    });

    it('should return 60 seconds for markets 10-30 minutes old', () => {
      const createdAt = new Date('2024-01-01T10:00:00Z');
      const currentTime = new Date('2024-01-01T10:15:00Z'); // 15 minutes later
      const market = createTestMarket(createdAt);

      const interval = scheduler.getEvaluationInterval(market, currentTime);
      expect(interval).toBe(60);
    });

    it('should return null for markets older than 30 minutes', () => {
      const createdAt = new Date('2024-01-01T10:00:00Z');
      const currentTime = new Date('2024-01-01T10:35:00Z'); // 35 minutes later
      const market = createTestMarket(createdAt);

      const interval = scheduler.getEvaluationInterval(market, currentTime);
      expect(interval).toBeNull();
    });
  });

  describe('shouldExpireMarket', () => {
    it('should return false for markets within 30 minutes', () => {
      const createdAt = new Date('2024-01-01T10:00:00Z');
      const currentTime = new Date('2024-01-01T10:25:00Z'); // 25 minutes later
      const market = createTestMarket(createdAt);

      const shouldExpire = scheduler.shouldExpireMarket(market, currentTime);
      expect(shouldExpire).toBe(false);
    });

    it('should return true for markets older than 30 minutes', () => {
      const createdAt = new Date('2024-01-01T10:00:00Z');
      const currentTime = new Date('2024-01-01T10:35:00Z'); // 35 minutes later
      const market = createTestMarket(createdAt);

      const shouldExpire = scheduler.shouldExpireMarket(market, currentTime);
      expect(shouldExpire).toBe(true);
    });
  });

  describe('getMarketsToEvaluate', () => {
    it('should include markets that have never been evaluated and are past grace period', () => {
      const createdAt = new Date('2024-01-01T10:00:00Z');
      const currentTime = new Date('2024-01-01T10:05:00Z'); // 5 minutes later
      const market = createTestMarket(createdAt, null); // never evaluated

      const markets = scheduler.getMarketsToEvaluate([market], currentTime);
      expect(markets).toHaveLength(1);
      expect(markets[0].id).toBe('test-market');
    });

    it('should exclude markets in grace period', () => {
      const createdAt = new Date('2024-01-01T10:00:00Z');
      const currentTime = new Date('2024-01-01T10:02:00Z'); // 2 minutes later
      const market = createTestMarket(createdAt, null);

      const markets = scheduler.getMarketsToEvaluate([market], currentTime);
      expect(markets).toHaveLength(0);
    });

    it('should exclude expired markets', () => {
      const createdAt = new Date('2024-01-01T10:00:00Z');
      const currentTime = new Date('2024-01-01T10:35:00Z'); // 35 minutes later
      const market = createTestMarket(createdAt, null);

      const markets = scheduler.getMarketsToEvaluate([market], currentTime);
      expect(markets).toHaveLength(0);
    });

    it('should include markets due for re-evaluation based on interval', () => {
      const createdAt = new Date('2024-01-01T10:00:00Z');
      const lastEvaluated = new Date('2024-01-01T10:05:00Z');
      const currentTime = new Date('2024-01-01T10:05:25Z'); // 25 seconds after last evaluation
      const market = createTestMarket(createdAt, lastEvaluated);

      const markets = scheduler.getMarketsToEvaluate([market], currentTime);
      expect(markets).toHaveLength(1); // Should be included (25s >= 20s interval)
    });

    it('should exclude markets not yet due for re-evaluation', () => {
      const createdAt = new Date('2024-01-01T10:00:00Z');
      const lastEvaluated = new Date('2024-01-01T10:05:00Z');
      const currentTime = new Date('2024-01-01T10:05:10Z'); // 10 seconds after last evaluation
      const market = createTestMarket(createdAt, lastEvaluated);

      const markets = scheduler.getMarketsToEvaluate([market], currentTime);
      expect(markets).toHaveLength(0); // Should be excluded (10s < 20s interval)
    });
  });

  describe('Property-Based Tests', () => {
    describe('Property 2: Grace Period Enforcement', () => {
      it('should never evaluate markets with age less than 3 minutes', () => {
        // **Feature: polymarket-notifier, Property 2: Grace Period Enforcement**
        // **Validates: Requirements 2.1, 3.4**
        
        fc.assert(fc.property(
          // Generate markets with age between 0 and just under 3 minutes
          fc.record({
            ageMinutes: fc.float({ min: 0, max: Math.fround(2.99), noNaN: true }),
            volumeUsd: fc.float({ min: 500, max: Math.fround(10000), noNaN: true }), // High volume to ensure it's not volume blocking evaluation
            marketId: fc.string({ minLength: 1, maxLength: 50 }),
            question: fc.string({ minLength: 1, maxLength: 200 }),
            slug: fc.string({ minLength: 1, maxLength: 100 }),
            active: fc.boolean(),
            closed: fc.boolean()
          }),
          (data) => {
            // Create a market with the specified age
            const currentTime = new Date('2024-01-01T10:00:00Z');
            const createdAt = new Date(currentTime.getTime() - (data.ageMinutes * 60 * 1000));
            
            const market: TrackedMarket = {
              id: data.marketId,
              question: data.question,
              slug: data.slug,
              createdAt,
              createdAtEstimated: false,
              active: data.active,
              closed: data.closed,
              volumeUsd: data.volumeUsd,
              polymarketUrl: `https://polymarket.com/${data.slug}`,
              firstSeenAt: createdAt,
              lastEvaluatedAt: null,
              evaluationCount: 0
            };

            const scheduler = new EvaluationScheduler(defaultConfig);
            
            // Test 1: getEvaluationInterval should return null (no evaluation)
            const interval = scheduler.getEvaluationInterval(market, currentTime);
            expect(interval).toBeNull();
            
            // Test 2: getMarketsToEvaluate should exclude this market
            const marketsToEvaluate = scheduler.getMarketsToEvaluate([market], currentTime);
            expect(marketsToEvaluate).toHaveLength(0);
            
            // Test 3: Market age should be correctly calculated as less than grace period
            const calculatedAge = scheduler.getMarketAgeMinutes(market, currentTime);
            expect(calculatedAge).toBeLessThan(defaultConfig.gracePeriodMinutes);
          }
        ), { numRuns: 25 });
      });
    });
  });
});
  /**
   * Property 6: Adaptive Scheduling Correctness
   * For any tracked market, the evaluation interval returned by the scheduler 
   * SHALL match the expected interval for the market's current age bracket 
   * (20s for 3-10min, 60s for 10-30min, null for <3min or >30min).
   * **Validates: Requirements 2.1, 2.2, 2.3, 2.4**
   */
  describe('Property 6: Adaptive Scheduling Correctness', () => {
    it('should return correct evaluation intervals for all market ages', () => {
      fc.assert(
        fc.property(
          // Generate market creation times and current times to create various age scenarios
          fc.record({
            createdAt: fc.date({
              min: new Date(Date.now() - 60 * 60 * 1000), // 1 hour ago
              max: new Date(Date.now() - 1000) // 1 second ago
            }),
            currentTime: fc.date({
              min: new Date(Date.now() - 30 * 60 * 1000), // 30 minutes ago
              max: new Date() // now
            })
          }).filter(({ createdAt, currentTime }) => currentTime >= createdAt), // Ensure current time is after creation
          ({ createdAt, currentTime }) => {
            const market: TrackedMarket = {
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
              lastEvaluatedAt: null,
              evaluationCount: 0
            };
            const ageMinutes = (currentTime.getTime() - createdAt.getTime()) / (1000 * 60);
            const interval = new EvaluationScheduler(defaultConfig).getEvaluationInterval(market, currentTime);

            // Property: Interval should match expected bracket based on age
            if (ageMinutes < defaultConfig.gracePeriodMinutes) {
              // Grace period: no evaluation
              expect(interval).toBeNull();
            } else if (ageMinutes >= defaultConfig.gracePeriodMinutes && ageMinutes < 10) {
              // Early evaluation period: 20 seconds
              expect(interval).toBe(defaultConfig.earlyEvaluationIntervalSec);
            } else if (ageMinutes >= 10 && ageMinutes <= defaultConfig.newnessWindowMinutes) {
              // Late evaluation period: 60 seconds
              expect(interval).toBe(defaultConfig.lateEvaluationIntervalSec);
            } else {
              // Beyond newness window: no evaluation
              expect(interval).toBeNull();
            }
          }
        ), { numRuns: 25 });
    });
  });