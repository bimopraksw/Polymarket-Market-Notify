/**
 * NotifierOrchestrator - Main orchestration loop for the Polymarket Early-Active Market Notifier
 * 
 * Coordinates all services:
 * - StateManager: Persistent storage
 * - MarketDiscoveryService: Finding new markets
 * - EvaluationScheduler: Determining when to evaluate markets
 * - MarketEvaluator: Checking trigger conditions
 * - AlertService: Sending notifications
 * 
 * Handles graceful shutdown and cleanup of expired markets
 */

import { Config, TrackedMarket } from '../models/types.js';
import { StateManager } from './StateManager.js';
import { MarketDiscoveryService } from './MarketDiscoveryService.js';
import { EvaluationScheduler } from './EvaluationScheduler.js';
import { MarketEvaluator } from './MarketEvaluator.js';
import { AlertService } from './AlertService.js';

export class NotifierOrchestrator {
  private config: Config;
  private stateManager: StateManager;
  private marketDiscoveryService: MarketDiscoveryService;
  private evaluationScheduler: EvaluationScheduler;
  private marketEvaluator: MarketEvaluator;
  private alertService: AlertService;
  
  private isRunning: boolean = false;
  private discoveryInterval: NodeJS.Timeout | null = null;
  private evaluationInterval: NodeJS.Timeout | null = null;
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(
    config: Config,
    stateManager: StateManager,
    marketDiscoveryService: MarketDiscoveryService,
    evaluationScheduler: EvaluationScheduler,
    marketEvaluator: MarketEvaluator,
    alertService: AlertService
  ) {
    this.config = config;
    this.stateManager = stateManager;
    this.marketDiscoveryService = marketDiscoveryService;
    this.evaluationScheduler = evaluationScheduler;
    this.marketEvaluator = marketEvaluator;
    this.alertService = alertService;
  }

  /**
   * Start the main orchestration loop
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      console.log('NotifierOrchestrator is already running');
      return;
    }

    console.log('Starting Polymarket Early-Active Market Notifier...');
    this.isRunning = true;

    // Setup graceful shutdown handlers
    this.setupShutdownHandlers();

    // Initial cleanup of expired markets
    await this.cleanupExpiredMarkets();

    // Start discovery cycle
    this.startDiscoveryCycle();

    // Start evaluation cycle
    this.startEvaluationCycle();

    // Start periodic cleanup cycle (every 5 minutes)
    this.startCleanupCycle();

    console.log('NotifierOrchestrator started successfully');
    console.log(`Discovery interval: ${this.config.discoveryIntervalSec}s`);
    console.log(`Grace period: ${this.config.gracePeriodMinutes}m`);
    console.log(`Newness window: ${this.config.newnessWindowMinutes}m`);
    console.log(`Volume threshold: ${this.config.volumeThresholdUsd} USD`);
  }

  /**
   * Stop the orchestration loop gracefully
   */
  async stop(): Promise<void> {
    if (!this.isRunning) {
      console.log('NotifierOrchestrator is not running');
      return;
    }

    console.log('Stopping NotifierOrchestrator...');
    this.isRunning = false;

    // Clear all intervals
    if (this.discoveryInterval) {
      clearInterval(this.discoveryInterval);
      this.discoveryInterval = null;
    }

    if (this.evaluationInterval) {
      clearInterval(this.evaluationInterval);
      this.evaluationInterval = null;
    }

    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }

    // Final cleanup and state persistence
    await this.cleanupExpiredMarkets();

    console.log('NotifierOrchestrator stopped gracefully');
  }

  /**
   * Start the market discovery cycle
   */
  private startDiscoveryCycle(): void {
    // Run discovery immediately
    this.runDiscoveryCycle();

    // Schedule periodic discovery
    this.discoveryInterval = setInterval(() => {
      if (this.isRunning) {
        this.runDiscoveryCycle();
      }
    }, this.config.discoveryIntervalSec * 1000);
  }

  /**
   * Run a single discovery cycle
   */
  private async runDiscoveryCycle(): Promise<void> {
    try {
      const newMarkets = await this.marketDiscoveryService.discoverNewMarkets();
      
      if (newMarkets.length > 0) {
        console.log(`Discovered ${newMarkets.length} new markets`);
        
        // Log market details for monitoring
        for (const market of newMarkets) {
          const ageMinutes = (Date.now() - market.createdAt.getTime()) / (1000 * 60);
          console.log(`  - ${market.question} (age: ${ageMinutes.toFixed(1)}m, volume: ${market.volumeUsd} USD)`);
        }
      }

      // Log discovery statistics
      const stats = await this.marketDiscoveryService.getDiscoveryStats();
      console.log(`Discovery stats - Tracked: ${stats.trackedMarketsCount}, New Market Alerts: ${stats.newMarketAlertedCount}, Volume Alerts: ${stats.volumeAlertedMarketsCount}`);

    } catch (error) {
      console.error('Error in discovery cycle:', error);
    }
  }

  /**
   * Start the market evaluation cycle
   */
  private startEvaluationCycle(): void {
    // Run evaluation immediately
    this.runEvaluationCycle();

    // Schedule periodic evaluation (every 10 seconds for responsive checking)
    this.evaluationInterval = setInterval(() => {
      if (this.isRunning) {
        this.runEvaluationCycle();
      }
    }, 10 * 1000); // 10 seconds
  }

  /**
   * Run a single evaluation cycle
   */
  private async runEvaluationCycle(): Promise<void> {
    try {
      // Get all tracked markets
      const trackedMarkets = await this.stateManager.getTrackedMarkets();
      
      if (trackedMarkets.length === 0) {
        return; // No markets to evaluate
      }

      // Get markets due for evaluation
      const marketsToEvaluate = this.evaluationScheduler.getMarketsToEvaluate(trackedMarkets);
      
      if (marketsToEvaluate.length === 0) {
        return; // No markets due for evaluation
      }

      console.log(`Evaluating ${marketsToEvaluate.length} markets...`);

      // Evaluate each market
      for (const market of marketsToEvaluate) {
        await this.evaluateMarket(market);
      }

    } catch (error) {
      console.error('Error in evaluation cycle:', error);
    }
  }

  /**
   * Evaluate a single market and handle the result
   */
  private async evaluateMarket(market: TrackedMarket): Promise<void> {
    try {
      // Evaluate market against trigger conditions
      const evaluation = await this.marketEvaluator.evaluateMarket(market);
      
      // Update market's evaluation metadata
      const updatedMarket: TrackedMarket = {
        ...market,
        lastEvaluatedAt: new Date(),
        evaluationCount: market.evaluationCount + 1,
        volumeUsd: evaluation.volumeUsd // Update with fresh volume data
      };
      
      await this.stateManager.updateTrackedMarket(updatedMarket);

      // Log evaluation result
      console.log(`Evaluated ${market.question.substring(0, 50)}... - ${evaluation.reason}`);

      // If should alert, send notification and mark as alerted
      if (evaluation.shouldAlert) {
        console.log(`🚨 ALERT TRIGGERED for market: ${market.question}`);
        
        // Send alert
        await this.alertService.sendAlert(updatedMarket, evaluation);
        
        // Mark as alerted to prevent duplicates
        await this.stateManager.markMarketAlerted(
          market.id,
          evaluation.volumeUsd,
          evaluation.marketAgeMinutes
        );
        
        console.log(`Alert sent and market marked as alerted: ${market.id}`);
      }

    } catch (error) {
      console.error(`Error evaluating market ${market.id}:`, error);
    }
  }

  /**
   * Start the cleanup cycle for expired markets
   */
  private startCleanupCycle(): void {
    // Schedule periodic cleanup (every 5 minutes)
    this.cleanupInterval = setInterval(() => {
      if (this.isRunning) {
        this.cleanupExpiredMarkets();
      }
    }, 5 * 60 * 1000); // 5 minutes
  }

  /**
   * Clean up expired markets (older than newness window)
   */
  private async cleanupExpiredMarkets(): Promise<void> {
    try {
      const beforeCount = await this.stateManager.getTrackedMarketsCount();
      
      await this.stateManager.cleanupExpiredMarkets(this.config.newnessWindowMinutes);
      
      const afterCount = await this.stateManager.getTrackedMarketsCount();
      const cleanedCount = beforeCount - afterCount;
      
      if (cleanedCount > 0) {
        console.log(`Cleaned up ${cleanedCount} expired markets (older than ${this.config.newnessWindowMinutes}m)`);
      }

    } catch (error) {
      console.error('Error during cleanup:', error);
    }
  }

  /**
   * Setup graceful shutdown handlers for SIGINT and SIGTERM
   */
  private setupShutdownHandlers(): void {
    const shutdown = async (signal: string) => {
      console.log(`\nReceived ${signal}, shutting down gracefully...`);
      await this.stop();
      process.exit(0);
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  }

  /**
   * Get current status for monitoring
   */
  async getStatus(): Promise<{
    isRunning: boolean;
    trackedMarketsCount: number;
    alertedMarketsCount: number;
    config: Config;
  }> {
    const [trackedCount, alertedCount] = await Promise.all([
      this.stateManager.getTrackedMarketsCount(),
      this.stateManager.getAlertedMarketsCount()
    ]);

    return {
      isRunning: this.isRunning,
      trackedMarketsCount: trackedCount,
      alertedMarketsCount: alertedCount,
      config: this.config
    };
  }
}