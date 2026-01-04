import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { StateManager } from '../services/StateManager.js';
import { Market } from '../models/types.js';
import fs from 'fs';
import path from 'path';

describe('StateManager', () => {
  let stateManager: StateManager;
  const testDbPath = './test-db.sqlite';

  beforeEach(() => {
    // Clean up any existing test database
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
    stateManager = new StateManager(testDbPath);
  });

  afterEach(() => {
    stateManager.close();
    // Clean up test database
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
  });

  describe('Alert Management', () => {
    it('should track alerted markets correctly', async () => {
      const marketId = 'test-market-1';
      
      // Initially not alerted
      expect(await stateManager.isMarketAlerted(marketId)).toBe(false);
      
      // Mark as alerted
      await stateManager.markMarketAlerted(marketId, 500, 5);
      
      // Should now be alerted
      expect(await stateManager.isMarketAlerted(marketId)).toBe(true);
    });

    it('should prevent duplicate alerts', async () => {
      const marketId = 'test-market-1';
      
      // Mark as alerted twice
      await stateManager.markMarketAlerted(marketId, 500, 5);
      await stateManager.markMarketAlerted(marketId, 600, 6);
      
      // Should still be alerted (no error on duplicate)
      expect(await stateManager.isMarketAlerted(marketId)).toBe(true);
    });
  });

  describe('Market Tracking', () => {
    it('should add and retrieve tracked markets', async () => {
      const market: Market = {
        id: 'test-market-1',
        question: 'Will this test pass?',
        slug: 'test-market-slug',
        createdAt: new Date('2024-01-01T10:00:00Z'),
        createdAtEstimated: false,
        active: true,
        closed: false,
        volumeUsd: 100,
        polymarketUrl: 'https://polymarket.com/test-market-1'
      };

      // Add market
      await stateManager.addTrackedMarket(market);
      
      // Retrieve markets
      const trackedMarkets = await stateManager.getTrackedMarkets();
      
      expect(trackedMarkets).toHaveLength(1);
      expect(trackedMarkets[0].id).toBe(market.id);
      expect(trackedMarkets[0].question).toBe(market.question);
      expect(trackedMarkets[0].volumeUsd).toBe(market.volumeUsd);
      expect(trackedMarkets[0].evaluationCount).toBe(0);
    });

    it('should update tracked market data', async () => {
      const market: Market = {
        id: 'test-market-1',
        question: 'Will this test pass?',
        slug: 'test-market-slug',
        createdAt: new Date('2024-01-01T10:00:00Z'),
        createdAtEstimated: false,
        active: true,
        closed: false,
        volumeUsd: 100,
        polymarketUrl: 'https://polymarket.com/test-market-1'
      };

      // Add market
      await stateManager.addTrackedMarket(market);
      
      // Get and update market
      const trackedMarkets = await stateManager.getTrackedMarkets();
      const trackedMarket = trackedMarkets[0];
      trackedMarket.volumeUsd = 600;
      trackedMarket.evaluationCount = 3;
      trackedMarket.lastEvaluatedAt = new Date();
      
      await stateManager.updateTrackedMarket(trackedMarket);
      
      // Verify update
      const updatedMarkets = await stateManager.getTrackedMarkets();
      expect(updatedMarkets[0].volumeUsd).toBe(600);
      expect(updatedMarkets[0].evaluationCount).toBe(3);
      expect(updatedMarkets[0].lastEvaluatedAt).toBeTruthy();
    });

    it('should remove tracked markets', async () => {
      const market: Market = {
        id: 'test-market-1',
        question: 'Will this test pass?',
        slug: 'test-market-slug',
        createdAt: new Date('2024-01-01T10:00:00Z'),
        createdAtEstimated: false,
        active: true,
        closed: false,
        volumeUsd: 100,
        polymarketUrl: 'https://polymarket.com/test-market-1'
      };

      // Add market
      await stateManager.addTrackedMarket(market);
      expect(await stateManager.getTrackedMarketsCount()).toBe(1);
      
      // Remove market
      await stateManager.removeTrackedMarket(market.id);
      expect(await stateManager.getTrackedMarketsCount()).toBe(0);
    });
  });

  describe('Cleanup Operations', () => {
    it('should clean up expired markets', async () => {
      const oldMarket: Market = {
        id: 'old-market',
        question: 'Old market',
        slug: 'old-market-slug',
        createdAt: new Date(Date.now() - 35 * 60 * 1000), // 35 minutes ago
        createdAtEstimated: false,
        active: true,
        closed: false,
        volumeUsd: 100,
        polymarketUrl: 'https://polymarket.com/old-market'
      };

      const newMarket: Market = {
        id: 'new-market',
        question: 'New market',
        slug: 'new-market-slug',
        createdAt: new Date(Date.now() - 5 * 60 * 1000), // 5 minutes ago
        createdAtEstimated: false,
        active: true,
        closed: false,
        volumeUsd: 100,
        polymarketUrl: 'https://polymarket.com/new-market'
      };

      // Add both markets
      await stateManager.addTrackedMarket(oldMarket);
      await stateManager.addTrackedMarket(newMarket);
      expect(await stateManager.getTrackedMarketsCount()).toBe(2);
      
      // Clean up expired markets (30 minute window)
      await stateManager.cleanupExpiredMarkets(30);
      
      // Only new market should remain
      expect(await stateManager.getTrackedMarketsCount()).toBe(1);
      const remainingMarkets = await stateManager.getTrackedMarkets();
      expect(remainingMarkets[0].id).toBe('new-market');
    });
  });

  describe('Monitoring', () => {
    it('should provide accurate counts', async () => {
      expect(await stateManager.getTrackedMarketsCount()).toBe(0);
      expect(await stateManager.getAlertedMarketsCount()).toBe(0);
      
      // Add some data
      const market: Market = {
        id: 'test-market-1',
        question: 'Test market',
        slug: 'test-market-slug',
        createdAt: new Date(),
        createdAtEstimated: false,
        active: true,
        closed: false,
        volumeUsd: 100,
        polymarketUrl: 'https://polymarket.com/test-market-1'
      };
      
      await stateManager.addTrackedMarket(market);
      await stateManager.markMarketAlerted('alerted-market', 500, 5);
      
      expect(await stateManager.getTrackedMarketsCount()).toBe(1);
      expect(await stateManager.getAlertedMarketsCount()).toBe(1);
    });
  });
});