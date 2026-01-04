/**
 * Property-based tests for NotifierOrchestrator
 * Feature: polymarket-notifier, Property 1: Exactly-Once Alert Delivery
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { NotifierOrchestrator } from '../services/NotifierOrchestrator.js';
import { StateManager } from '../services/StateManager.js';
import { MarketDiscoveryService } from '../services/MarketDiscoveryService.js';
import { EvaluationScheduler } from '../services/EvaluationScheduler.js';
import { MarketEvaluator } from '../services/MarketEvaluator.js';
import { AlertService } from '../services/AlertService.js';
import { Market, TrackedMarket } from '../models/types.js';
import { defaultConfig } from '../config.js';
import fs from 'fs';

// Mock classes for controlled testing
class MockMarketDiscoveryService {
  private mockMarkets: Market[] = [];

  setMockMarkets(markets: Market[]): void {
    this.mockMarkets = markets;
  }

  async discoverNewMarkets(): Promise<Market[]> {
    return [...this.mockMarkets];
  }
}

class MockAlertService {
  public sentAlerts: Array<{ market: TrackedMarket; evaluation: any }> = [];

  async sendAlert(market: TrackedMarket, evaluation: any): Promise<void> {
    this.sentAlerts.push({ market, evaluation });
  }

  buildAlertPayload(market: TrackedMarket, evaluation: any): any {
    return {
      title: market.question,
      url: market.polymarketUrl,
      createdAt: market.createdAt.toISOString(),
      ageMinutes: evaluation.marketAgeMinutes,
      volumeUsd: evaluation.volumeUsd,
      explanation: `New market (age ${evaluation.marketAgeMinutes}m) reached ${evaluation.volumeUsd} USD traded volume`
    };
  }

  clearSentAlerts(): void {
    this.sentAlerts = [];
  }
}

describe('NotifierOrchestrator Property Tests', () => {
  let stateManager: StateManager;
  let mockDiscoveryService: MockMarketDiscoveryService;
  let evaluationScheduler: EvaluationScheduler;
  let marketEvaluator: MarketEvaluator;
  let mockAlertService: MockAlertService;
  let orchestrator: NotifierOrchestrator;
  const testDbPath = './test-orchestrator-property.db';

  beforeEach(() => {
    // Clean up any existing test database
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }

    stateManager = new StateManager(testDbPath);
    mockDiscoveryService = new MockMarketDiscoveryService();
    evaluationScheduler = new EvaluationScheduler(defaultConfig);
    marketEvaluator = new MarketEvaluator(stateManager, defaultConfig);
    mockAlertService = new MockAlertService();

    orchestrator = new NotifierOrchestrator(
      defaultConfig,
      stateManager,
      mockDiscoveryService as any,
      evaluationScheduler,
      marketEvaluator,
      mockAlertService as any
    );
  });

  afterEach(() => {
    stateManager.close();
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
  });

  /**
   * Property 1: Exactly-Once Alert Delivery
   * For any market that crosses the 500 USD volume threshold within its 30-minute newness window, 
   * the system SHALL send exactly one alert notification, regardless of how many times the market 
   * is evaluated or how many system restarts occur.
   * **Validates: Requirements 3.1, 3.6, 4.6**
   */
  it('Property 1: Exactly-Once Alert Delivery', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate a qualifying market that should trigger an alert
        fc.record({
          id: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
          question: fc.string({ minLength: 1, maxLength: 200 }).filter(s => s.trim().length > 0),
          slug: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
          createdAt: fc.date({
            min: new Date(Date.now() - 25 * 60 * 1000), // 25 minutes ago (within window)
            max: new Date(Date.now() - 5 * 60 * 1000) // 5 minutes ago (past grace period)
          }),
          volumeUsd: fc.integer({ 
            min: defaultConfig.volumeThresholdUsd, 
            max: defaultConfig.volumeThresholdUsd * 5 // Above threshold
          }),
          evaluationCount: fc.integer({ min: 1, max: 5 }) // Multiple evaluations
        }),
        async (marketData) => {
          const market: Market = {
            ...marketData,
            createdAtEstimated: false,
            active: true,
            closed: false,
            polymarketUrl: `https://polymarket.com/${marketData.slug}`
          };

          // Set up mock discovery service to return this market
          mockDiscoveryService.setMockMarkets([market]);

          // Simulate multiple evaluation cycles (as would happen in real system)
          for (let i = 0; i < marketData.evaluationCount; i++) {
            // Discover and track the market (first time only)
            if (i === 0) {
              await mockDiscoveryService.discoverNewMarkets();
              await stateManager.addTrackedMarket(market);
            }

            // Get tracked markets and evaluate them
            const trackedMarkets = await stateManager.getTrackedMarkets();
            const marketsToEvaluate = evaluationScheduler.getMarketsToEvaluate(trackedMarkets);

            for (const trackedMarket of marketsToEvaluate) {
              const evaluation = await marketEvaluator.evaluateMarket(trackedMarket);
              
              if (evaluation.shouldAlert) {
                // Check if already alerted
                const alreadyAlerted = await stateManager.isMarketAlerted(trackedMarket.id);
                
                if (!alreadyAlerted) {
                  await mockAlertService.sendAlert(trackedMarket, evaluation);
                  await stateManager.markMarketAlerted(trackedMarket.id);
                }
              }
            }
          }

          // Simulate system restart by creating new orchestrator with same database
          const currentStateManager = stateManager;
          currentStateManager.close();
          
          const newStateManager = new StateManager(testDbPath);
          const newMockAlertService = new MockAlertService();
          
          const newMarketEvaluator = new MarketEvaluator(newStateManager, defaultConfig);
          
          const newOrchestrator = new NotifierOrchestrator(
            defaultConfig,
            newStateManager,
            mockDiscoveryService as any,
            evaluationScheduler,
            newMarketEvaluator,
            newMockAlertService as any
          );

          try {
            // Simulate more evaluation cycles after restart
            for (let i = 0; i < 2; i++) {
              const trackedMarkets = await newStateManager.getTrackedMarkets();
              const marketsToEvaluate = evaluationScheduler.getMarketsToEvaluate(trackedMarkets);

              for (const trackedMarket of marketsToEvaluate) {
                const evaluation = await newMarketEvaluator.evaluateMarket(trackedMarket);
                
                if (evaluation.shouldAlert) {
                  const alreadyAlerted = await newStateManager.isMarketAlerted(trackedMarket.id);
                  
                  if (!alreadyAlerted) {
                    await newMockAlertService.sendAlert(trackedMarket, evaluation);
                    await newStateManager.markMarketAlerted(trackedMarket.id);
                  }
                }
              }
            }

            // Property: Exactly one alert should have been sent across all evaluations and restarts
            const totalAlerts = mockAlertService.sentAlerts.length + newMockAlertService.sentAlerts.length;
            expect(totalAlerts).toBe(1);

            // Property: The market should be marked as alerted in persistent storage
            const isAlerted = await newStateManager.isMarketAlerted(market.id);
            expect(isAlerted).toBe(true);

            // Property: If an alert was sent, it should be for the correct market
            if (mockAlertService.sentAlerts.length > 0) {
              expect(mockAlertService.sentAlerts[0].market.id).toBe(market.id);
            }
            if (newMockAlertService.sentAlerts.length > 0) {
              expect(newMockAlertService.sentAlerts[0].market.id).toBe(market.id);
            }

          } finally {
            newStateManager.close();
          }
        }
      ),
      { numRuns: 25 }
    );
  }, 60000); // 60 second timeout for property test (longer due to complexity)
});