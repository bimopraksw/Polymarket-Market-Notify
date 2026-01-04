import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MarketEvaluator } from '../services/MarketEvaluator.js';
import { StateManager } from '../services/StateManager.js';
import { TrackedMarket, Config } from '../models/types.js';
import fs from 'fs';

describe('MarketEvaluator', () => {
  let marketEvaluator: MarketEvaluator;
  let stateManager: StateManager;
  let config: Config;
  const testDbPath = './test-evaluator-db.sqlite';

  beforeEach(() => {
    // Clean up any existing test database
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
    
    stateManager = new StateManager(testDbPath);
    
    config = {
      newnessWindowMinutes: 30,
      volumeThresholdUsd: 500,
      gracePeriodMinutes: 3,
      earlyEvaluationIntervalSec: 20,
      lateEvaluationIntervalSec: 60,
      discoveryIntervalSec: 30,
      gammaApiBaseUrl: 'https://gamma-api.polymarket.com',
      dbPath: testDbPath
    };
    
    marketEvaluator = new MarketEvaluator(stateManager, config);
  });

  afterEach(() => {
    stateManager.close();
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
  });

  describe('evaluateMarket', () => {
    it('should reject already alerted markets', async () => {
      const market: TrackedMarket = {
        id: 'test-market-1',
        question: 'Test market',
        slug: 'test-market-slug',
        createdAt: new Date(Date.now() - 5 * 60 * 1000), // 5 minutes ago
        createdAtEstimated: false,
        active: true,
        closed: false,
        volumeUsd: 600,
        polymarketUrl: 'https://polymarket.com/test-market-1',
        firstSeenAt: new Date(Date.now() - 5 * 60 * 1000),
        lastEvaluatedAt: null,
        evaluationCount: 0
      };

      // Add market to tracking and mark as alerted
      await stateManager.addTrackedMarket(market);
      await stateManager.markMarketAlerted(market.id, 500, 5);

      const result = await marketEvaluator.evaluateMarket(market);

      expect(result.shouldAlert).toBe(false);
      expect(result.reason).toBe('Market already alerted');
      expect(result.marketId).toBe(market.id);
    });

    it('should reject inactive markets', async () => {
      const market: TrackedMarket = {
        id: 'test-market-2',
        question: 'Inactive market',
        slug: 'inactive-market-slug',
        createdAt: new Date(Date.now() - 5 * 60 * 1000), // 5 minutes ago
        createdAtEstimated: false,
        active: false, // Inactive
        closed: false,
        volumeUsd: 600,
        polymarketUrl: 'https://polymarket.com/test-market-2',
        firstSeenAt: new Date(Date.now() - 5 * 60 * 1000),
        lastEvaluatedAt: null,
        evaluationCount: 0
      };

      await stateManager.addTrackedMarket(market);

      const result = await marketEvaluator.evaluateMarket(market);

      expect(result.shouldAlert).toBe(false);
      expect(result.reason).toBe('Market is not active or is closed');
    });

    it('should reject closed markets', async () => {
      const market: TrackedMarket = {
        id: 'test-market-3',
        question: 'Closed market',
        slug: 'closed-market-slug',
        createdAt: new Date(Date.now() - 5 * 60 * 1000), // 5 minutes ago
        createdAtEstimated: false,
        active: true,
        closed: true, // Closed
        volumeUsd: 600,
        polymarketUrl: 'https://polymarket.com/test-market-3',
        firstSeenAt: new Date(Date.now() - 5 * 60 * 1000),
        lastEvaluatedAt: null,
        evaluationCount: 0
      };

      await stateManager.addTrackedMarket(market);

      const result = await marketEvaluator.evaluateMarket(market);

      expect(result.shouldAlert).toBe(false);
      expect(result.reason).toBe('Market is not active or is closed');
    });

    it('should reject markets within grace period', async () => {
      const market: TrackedMarket = {
        id: 'test-market-4',
        question: 'Too new market',
        slug: 'too-new-market-slug',
        createdAt: new Date(Date.now() - 2 * 60 * 1000), // 2 minutes ago (within 3min grace period)
        createdAtEstimated: false,
        active: true,
        closed: false,
        volumeUsd: 600,
        polymarketUrl: 'https://polymarket.com/test-market-4',
        firstSeenAt: new Date(Date.now() - 2 * 60 * 1000),
        lastEvaluatedAt: null,
        evaluationCount: 0
      };

      await stateManager.addTrackedMarket(market);

      const result = await marketEvaluator.evaluateMarket(market);

      expect(result.shouldAlert).toBe(false);
      expect(result.reason).toContain('grace period');
      expect(result.marketAgeMinutes).toBeLessThan(3);
    });

    it('should reject markets outside newness window', async () => {
      const market: TrackedMarket = {
        id: 'test-market-5',
        question: 'Too old market',
        slug: 'too-old-market-slug',
        createdAt: new Date(Date.now() - 35 * 60 * 1000), // 35 minutes ago (beyond 30min window)
        createdAtEstimated: false,
        active: true,
        closed: false,
        volumeUsd: 600,
        polymarketUrl: 'https://polymarket.com/test-market-5',
        firstSeenAt: new Date(Date.now() - 35 * 60 * 1000),
        lastEvaluatedAt: null,
        evaluationCount: 0
      };

      await stateManager.addTrackedMarket(market);

      const result = await marketEvaluator.evaluateMarket(market);

      expect(result.shouldAlert).toBe(false);
      expect(result.reason).toContain('newness window');
      expect(result.marketAgeMinutes).toBeGreaterThan(30);
    });

    it('should reject markets below volume threshold', async () => {
      const market: TrackedMarket = {
        id: 'test-market-6',
        question: 'Low volume market',
        slug: 'low-volume-market-slug',
        createdAt: new Date(Date.now() - 5 * 60 * 1000), // 5 minutes ago
        createdAtEstimated: false,
        active: true,
        closed: false,
        volumeUsd: 300, // Below 500 threshold
        polymarketUrl: 'https://polymarket.com/test-market-6',
        firstSeenAt: new Date(Date.now() - 5 * 60 * 1000),
        lastEvaluatedAt: null,
        evaluationCount: 0
      };

      await stateManager.addTrackedMarket(market);

      const result = await marketEvaluator.evaluateMarket(market);

      expect(result.shouldAlert).toBe(false);
      expect(result.reason).toContain('below threshold');
      expect(result.volumeUsd).toBe(300);
    });

    it('should approve markets meeting all conditions', async () => {
      const market: TrackedMarket = {
        id: 'test-market-7',
        question: 'Perfect market',
        slug: 'perfect-market-slug',
        createdAt: new Date(Date.now() - 5 * 60 * 1000), // 5 minutes ago (within window, past grace period)
        createdAtEstimated: false,
        active: true,
        closed: false,
        volumeUsd: 600, // Above threshold
        polymarketUrl: 'https://polymarket.com/test-market-7',
        firstSeenAt: new Date(Date.now() - 5 * 60 * 1000),
        lastEvaluatedAt: null,
        evaluationCount: 0
      };

      await stateManager.addTrackedMarket(market);

      const result = await marketEvaluator.evaluateMarket(market);

      expect(result.shouldAlert).toBe(true);
      expect(result.reason).toContain('All conditions met');
      expect(result.marketId).toBe(market.id);
      expect(result.volumeUsd).toBe(600);
      expect(result.marketAgeMinutes).toBeCloseTo(5, 0);
    });

    it('should handle missing market data gracefully', async () => {
      const market: TrackedMarket = {
        id: 'nonexistent-market',
        question: 'Nonexistent market',
        slug: 'nonexistent-market-slug',
        createdAt: new Date(Date.now() - 5 * 60 * 1000),
        createdAtEstimated: false,
        active: true,
        closed: false,
        volumeUsd: 600,
        polymarketUrl: 'https://polymarket.com/nonexistent-market',
        firstSeenAt: new Date(Date.now() - 5 * 60 * 1000),
        lastEvaluatedAt: null,
        evaluationCount: 0
      };

      // Don't add to state manager - this will cause refreshMarketData to fail

      const result = await marketEvaluator.evaluateMarket(market);

      expect(result.shouldAlert).toBe(false);
      expect(result.reason).toContain('Failed to fetch current market data');
    });
  });

  describe('refreshMarketData', () => {
    it('should return market data for existing markets', async () => {
      const market: TrackedMarket = {
        id: 'test-market-8',
        question: 'Test refresh market',
        slug: 'test-refresh-market-slug',
        createdAt: new Date(Date.now() - 5 * 60 * 1000),
        createdAtEstimated: false,
        active: true,
        closed: false,
        volumeUsd: 600,
        polymarketUrl: 'https://polymarket.com/test-market-8',
        firstSeenAt: new Date(Date.now() - 5 * 60 * 1000),
        lastEvaluatedAt: null,
        evaluationCount: 0
      };

      await stateManager.addTrackedMarket(market);

      const refreshedData = await marketEvaluator.refreshMarketData(market.id);

      expect(refreshedData.id).toBe(market.id);
      expect(refreshedData.question).toBe(market.question);
      expect(refreshedData.volumeUsd).toBe(market.volumeUsd);
      expect(refreshedData.active).toBe(market.active);
      // Should not have tracking fields
      expect('firstSeenAt' in refreshedData).toBe(false);
      expect('lastEvaluatedAt' in refreshedData).toBe(false);
    });

    it('should throw error for nonexistent markets', async () => {
      await expect(marketEvaluator.refreshMarketData('nonexistent-market'))
        .rejects.toThrow('Market nonexistent-market not found in tracked markets');
    });
  });

  describe('market age calculation', () => {
    it('should calculate market age correctly', async () => {
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
      const market: TrackedMarket = {
        id: 'age-test-market',
        question: 'Age test market',
        slug: 'age-test-market-slug',
        createdAt: fiveMinutesAgo,
        createdAtEstimated: false,
        active: true,
        closed: false,
        volumeUsd: 600,
        polymarketUrl: 'https://polymarket.com/age-test-market',
        firstSeenAt: fiveMinutesAgo,
        lastEvaluatedAt: null,
        evaluationCount: 0
      };

      await stateManager.addTrackedMarket(market);

      const result = await marketEvaluator.evaluateMarket(market);

      // Should be approximately 5 minutes (allow some tolerance for test execution time)
      expect(result.marketAgeMinutes).toBeGreaterThan(4.9);
      expect(result.marketAgeMinutes).toBeLessThan(5.1);
    });
  });
});