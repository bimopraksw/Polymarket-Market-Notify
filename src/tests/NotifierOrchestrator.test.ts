/**
 * Unit tests for NotifierOrchestrator
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NotifierOrchestrator } from '../services/NotifierOrchestrator.js';
import { StateManager } from '../services/StateManager.js';
import { MarketDiscoveryService } from '../services/MarketDiscoveryService.js';
import { EvaluationScheduler } from '../services/EvaluationScheduler.js';
import { MarketEvaluator } from '../services/MarketEvaluator.js';
import { AlertService } from '../services/AlertService.js';
import { PolymarketApiClient } from '../services/PolymarketApiClient.js';
import { Config } from '../models/types.js';

describe('NotifierOrchestrator', () => {
  let orchestrator: NotifierOrchestrator;
  let config: Config;
  let stateManager: StateManager;
  let marketDiscoveryService: MarketDiscoveryService;
  let evaluationScheduler: EvaluationScheduler;
  let marketEvaluator: MarketEvaluator;
  let alertService: AlertService;

  beforeEach(() => {
    // Create test configuration
    config = {
      newnessWindowMinutes: 30,
      volumeThresholdUsd: 500,
      gracePeriodMinutes: 3,
      earlyEvaluationIntervalSec: 20,
      lateEvaluationIntervalSec: 60,
      discoveryIntervalSec: 30,
      gammaApiBaseUrl: 'https://gamma-api.polymarket.com',
      dbPath: ':memory:'
    };

    // Create service instances
    stateManager = new StateManager(':memory:');
    const apiClient = new PolymarketApiClient(config.gammaApiBaseUrl);
    marketDiscoveryService = new MarketDiscoveryService(apiClient, stateManager, config.newnessWindowMinutes);
    evaluationScheduler = new EvaluationScheduler(config);
    marketEvaluator = new MarketEvaluator(stateManager, config);
    alertService = new AlertService();

    // Create orchestrator
    orchestrator = new NotifierOrchestrator(
      config,
      stateManager,
      marketDiscoveryService,
      evaluationScheduler,
      marketEvaluator,
      alertService
    );
  });

  afterEach(async () => {
    // Clean up
    await orchestrator.stop();
    stateManager.close();
  });

  describe('constructor', () => {
    it('should create orchestrator with all services', () => {
      expect(orchestrator).toBeDefined();
    });
  });

  describe('getStatus', () => {
    it('should return current status', async () => {
      const status = await orchestrator.getStatus();
      
      expect(status).toEqual({
        isRunning: false,
        trackedMarketsCount: 0,
        alertedMarketsCount: 0,
        config: config
      });
    });
  });

  describe('start and stop', () => {
    it('should start and stop gracefully', async () => {
      // Mock console.log to avoid test output noise
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      
      // Start orchestrator
      await orchestrator.start();
      
      let status = await orchestrator.getStatus();
      expect(status.isRunning).toBe(true);
      
      // Stop orchestrator
      await orchestrator.stop();
      
      status = await orchestrator.getStatus();
      expect(status.isRunning).toBe(false);
      
      consoleSpy.mockRestore();
    });

    it('should not start if already running', async () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      
      await orchestrator.start();
      
      // Try to start again
      await orchestrator.start();
      
      const status = await orchestrator.getStatus();
      expect(status.isRunning).toBe(true);
      
      await orchestrator.stop();
      consoleSpy.mockRestore();
    });

    it('should not stop if not running', async () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      
      // Try to stop when not running
      await orchestrator.stop();
      
      const status = await orchestrator.getStatus();
      expect(status.isRunning).toBe(false);
      
      consoleSpy.mockRestore();
    });
  });

  describe('service coordination', () => {
    it('should coordinate all services during operation', async () => {
      // Mock console.log to avoid test output noise
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      
      // Mock service methods to verify they're called
      const discoverSpy = vi.spyOn(marketDiscoveryService, 'discoverNewMarkets').mockResolvedValue([]);
      const getStatsSpy = vi.spyOn(marketDiscoveryService, 'getDiscoveryStats').mockResolvedValue({
        trackedMarketsCount: 0,
        alertedMarketsCount: 0
      });
      const getTrackedSpy = vi.spyOn(stateManager, 'getTrackedMarkets').mockResolvedValue([]);
      const cleanupSpy = vi.spyOn(stateManager, 'cleanupExpiredMarkets').mockResolvedValue();
      const getCountSpy = vi.spyOn(stateManager, 'getTrackedMarketsCount').mockResolvedValue(0);
      
      // Start orchestrator
      await orchestrator.start();
      
      // Wait a short time for initial cycles to run
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Verify service methods were called
      expect(discoverSpy).toHaveBeenCalled();
      expect(getStatsSpy).toHaveBeenCalled();
      expect(getTrackedSpy).toHaveBeenCalled();
      expect(cleanupSpy).toHaveBeenCalled();
      expect(getCountSpy).toHaveBeenCalled();
      
      await orchestrator.stop();
      
      // Restore mocks
      discoverSpy.mockRestore();
      getStatsSpy.mockRestore();
      getTrackedSpy.mockRestore();
      cleanupSpy.mockRestore();
      getCountSpy.mockRestore();
      consoleSpy.mockRestore();
    });
  });
});