/**
 * Market Evaluator for checking trigger conditions
 * Evaluates markets against all alert criteria and fetches fresh data when needed
 */

import { TrackedMarket, EvaluationResult, Market, Config } from '../models/types.js';
import { StateManager } from './StateManager.js';

export class MarketEvaluator {
  private stateManager: StateManager;
  private config: Config;

  constructor(stateManager: StateManager, config: Config) {
    this.stateManager = stateManager;
    this.config = config;
  }

  /**
   * Evaluate a market against all trigger conditions
   * Returns EvaluationResult indicating whether to alert and why
   */
  async evaluateMarket(market: TrackedMarket): Promise<EvaluationResult> {
    const marketAgeMinutes = this.getMarketAgeMinutes(market);
    
    // Check if already alerted (deduplication)
    const alreadyAlerted = await this.stateManager.isMarketAlerted(market.id);
    if (alreadyAlerted) {
      return {
        marketId: market.id,
        shouldAlert: false,
        reason: 'Market already alerted',
        volumeUsd: market.volumeUsd,
        marketAgeMinutes
      };
    }

    // Check market status (must be active, not closed/resolved)
    if (!market.active || market.closed) {
      return {
        marketId: market.id,
        shouldAlert: false,
        reason: 'Market is not active or is closed',
        volumeUsd: market.volumeUsd,
        marketAgeMinutes
      };
    }

    // Check grace period (market age must be >= 3 minutes)
    if (marketAgeMinutes < this.config.gracePeriodMinutes) {
      return {
        marketId: market.id,
        shouldAlert: false,
        reason: `Market age ${marketAgeMinutes.toFixed(1)}m is within grace period (${this.config.gracePeriodMinutes}m)`,
        volumeUsd: market.volumeUsd,
        marketAgeMinutes
      };
    }

    // Check newness window (market age must be <= 30 minutes)
    if (marketAgeMinutes > this.config.newnessWindowMinutes) {
      return {
        marketId: market.id,
        shouldAlert: false,
        reason: `Market age ${marketAgeMinutes.toFixed(1)}m exceeds newness window (${this.config.newnessWindowMinutes}m)`,
        volumeUsd: market.volumeUsd,
        marketAgeMinutes
      };
    }

    // Fetch fresh market data to get current volume
    let currentMarket: Market;
    try {
      currentMarket = await this.refreshMarketData(market.id);
    } catch (error) {
      return {
        marketId: market.id,
        shouldAlert: false,
        reason: `Failed to fetch current market data: ${error instanceof Error ? error.message : 'Unknown error'}`,
        volumeUsd: market.volumeUsd,
        marketAgeMinutes
      };
    }

    // Update market status from fresh data
    if (!currentMarket.active || currentMarket.closed) {
      return {
        marketId: market.id,
        shouldAlert: false,
        reason: 'Market is no longer active (from fresh data)',
        volumeUsd: currentMarket.volumeUsd,
        marketAgeMinutes
      };
    }

    // Check volume threshold (must be >= 500 USD)
    if (currentMarket.volumeUsd < this.config.volumeThresholdUsd) {
      return {
        marketId: market.id,
        shouldAlert: false,
        reason: `Volume ${currentMarket.volumeUsd} USD is below threshold (${this.config.volumeThresholdUsd} USD)`,
        volumeUsd: currentMarket.volumeUsd,
        marketAgeMinutes
      };
    }

    // All conditions met - should alert
    return {
      marketId: market.id,
      shouldAlert: true,
      reason: `All conditions met: active market, age ${marketAgeMinutes.toFixed(1)}m, volume ${currentMarket.volumeUsd} USD`,
      volumeUsd: currentMarket.volumeUsd,
      marketAgeMinutes
    };
  }

  /**
   * Fetch latest market data from Polymarket Gamma API
   * This would normally make an HTTP request, but for now returns the existing market
   * TODO: Implement actual API call when MarketDiscoveryService is available
   */
  async refreshMarketData(marketId: string): Promise<Market> {
    // For now, we'll simulate fetching fresh data by returning the tracked market
    // In a real implementation, this would make an HTTP request to:
    // GET ${this.config.gammaApiBaseUrl}/markets/${marketId}
    
    // Get the current tracked market data
    const trackedMarkets = await this.stateManager.getTrackedMarkets();
    const market = trackedMarkets.find(m => m.id === marketId);
    
    if (!market) {
      throw new Error(`Market ${marketId} not found in tracked markets`);
    }

    // Return as Market interface (without tracking fields)
    return {
      id: market.id,
      question: market.question,
      slug: market.slug,
      createdAt: market.createdAt,
      createdAtEstimated: market.createdAtEstimated,
      active: market.active,
      closed: market.closed,
      volumeUsd: market.volumeUsd,
      polymarketUrl: market.polymarketUrl
    };
  }

  /**
   * Calculate market age in minutes from creation time
   */
  private getMarketAgeMinutes(market: TrackedMarket): number {
    const now = new Date();
    const ageMs = now.getTime() - market.createdAt.getTime();
    return ageMs / (1000 * 60); // Convert to minutes
  }
}