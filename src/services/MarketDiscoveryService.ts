/**
 * Market Discovery Service for finding and tracking new Polymarket markets
 * Sends immediate alerts for new market discoveries and tracks them for volume alerts
 */

import { Market } from '../models/types.js';
import { PolymarketApiClient } from './PolymarketApiClient.js';
import { StateManager } from './StateManager.js';
import { AlertService } from './AlertService.js';

export class MarketDiscoveryService {
  private apiClient: PolymarketApiClient;
  private stateManager: StateManager;
  private alertService: AlertService;
  private newnessWindowMinutes: number;

  constructor(
    apiClient: PolymarketApiClient,
    stateManager: StateManager,
    alertService: AlertService,
    newnessWindowMinutes: number = 30
  ) {
    this.apiClient = apiClient;
    this.stateManager = stateManager;
    this.alertService = alertService;
    this.newnessWindowMinutes = newnessWindowMinutes;
  }

  /**
   * Discover new markets and add them to tracking
   * Sends immediate alerts for new discoveries
   * Returns the list of newly discovered markets
   */
  async discoverNewMarkets(): Promise<Market[]> {
    try {
      // Fetch latest markets from API
      const apiMarkets = await this.apiClient.fetchMarkets({
        closed: false,
        active: true,
        order: 'created_at',
        ascending: false,
        limit: 100
      });

      // Filter to only new markets within the newness window
      const newMarkets = this.filterNewMarkets(apiMarkets);

      // Get currently tracked market IDs
      const trackedMarkets = await this.stateManager.getTrackedMarkets();
      const trackedMarketIds = new Set(trackedMarkets.map(m => m.id));

      // Filter out already-tracked markets
      const marketsToTrack = newMarkets.filter(market => 
        !trackedMarketIds.has(market.id)
      );

      // Process each new market
      for (const market of marketsToTrack) {
        // Add to tracking
        await this.stateManager.addTrackedMarket(market);
        
        // Check if we've already sent a new market alert
        const alreadyAlertedForNewMarket = await this.stateManager.isNewMarketAlerted(market.id);
        
        if (!alreadyAlertedForNewMarket) {
          // Send new market alert
          await this.alertService.sendNewMarketAlert(market);
          
          // Mark as alerted for new market discovery
          await this.stateManager.markNewMarketAlerted(market.id, market.volumeUsd);
        }
      }

      return marketsToTrack;

    } catch (error) {
      // Log error but don't throw - discovery should be resilient
      console.error('Error during market discovery:', error);
      return [];
    }
  }

  /**
   * Filter markets to only include those within the newness window
   */
  private filterNewMarkets(markets: Market[]): Market[] {
    const now = new Date();
    const cutoffTime = new Date(now.getTime() - this.newnessWindowMinutes * 60 * 1000);

    return markets.filter(market => {
      // Only include markets created within the newness window
      return market.createdAt >= cutoffTime;
    });
  }

  /**
   * Get statistics about discovery process (for monitoring)
   */
  async getDiscoveryStats(): Promise<{
    trackedMarketsCount: number;
    volumeAlertedMarketsCount: number;
    newMarketAlertedCount: number;
  }> {
    const [trackedCount, volumeAlertedCount] = await Promise.all([
      this.stateManager.getTrackedMarketsCount(),
      this.stateManager.getAlertedMarketsCount()
    ]);

    // Count new market alerts
    const newMarketAlertedCount = await this.getNewMarketAlertedCount();

    return {
      trackedMarketsCount: trackedCount,
      volumeAlertedMarketsCount: volumeAlertedCount,
      newMarketAlertedCount
    };
  }

  /**
   * Get count of new market alerts (helper method)
   */
  private async getNewMarketAlertedCount(): Promise<number> {
    // We'll add this method to StateManager
    try {
      return await this.stateManager.getNewMarketAlertedCount();
    } catch (error) {
      console.error('Error getting new market alerted count:', error);
      return 0;
    }
  }
}