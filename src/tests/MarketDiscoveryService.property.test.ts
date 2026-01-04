/**
 * Property-based tests for MarketDiscoveryService
 * Feature: polymarket-notifier, Property 9: Market Discovery Tracking
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { MarketDiscoveryService } from '../services/MarketDiscoveryService.js';
import { StateManager } from '../services/StateManager.js';
import { Market } from '../models/types.js';
import fs from 'fs';

// Mock API client for property testing
class MockPolymarketApiClient {
  private mockMarkets: Market[] = [];

  setMockMarkets(markets: Market[]): void {
    this.mockMarkets = markets;
  }

  async fetchMarkets(): Promise<Market[]> {
    return [...this.mockMarkets];
  }
}

describe('MarketDiscoveryService Property Tests', () => {
  let stateManager: StateManager;
  let mockApiClient: MockPolymarketApiClient;
  let discoveryService: MarketDiscoveryService;
  const testDbPath = './test-discovery-property.db';

  beforeEach(() => {
    // Clean up any existing test database
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }

    stateManager = new StateManager(testDbPath);
    mockApiClient = new MockPolymarketApiClient();
    discoveryService = new MarketDiscoveryService(
      mockApiClient as any, 
      stateManager, 
      30
    );
  });

  afterEach(() => {
    stateManager.close();
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
  });

  /**
   * Property 9: Market Discovery Tracking
   * For any newly discovered market from the Polymarket API, 
   * the system SHALL add it to the tracked_markets state with correct metadata
   * **Validates: Requirements 1.3**
   */
  it('Property 9: Market Discovery Tracking', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate arbitrary markets within the newness window with unique IDs
        fc.array(
          fc.record({
            id: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
            question: fc.string({ minLength: 1, maxLength: 200 }).filter(s => s.trim().length > 0),
            slug: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
            createdAt: fc.date({
              min: new Date(Date.now() - 25 * 60 * 1000), // 25 minutes ago (within 30min window)
              max: new Date() // now
            }),
            createdAtEstimated: fc.boolean(),
            active: fc.constant(true), // Only active markets for discovery
            closed: fc.constant(false), // Only non-closed markets
            volumeUsd: fc.float({ min: 0, max: 10000, noNaN: true }),
            polymarketUrl: fc.webUrl()
          }),
          { minLength: 0, maxLength: 10 }
        ).map(markets => {
          // Ensure unique IDs by appending index to duplicates
          const seenIds = new Set<string>();
          return markets.map((market, index) => {
            let uniqueId = market.id;
            let counter = 0;
            while (seenIds.has(uniqueId)) {
              uniqueId = `${market.id}_${counter}`;
              counter++;
            }
            seenIds.add(uniqueId);
            return { ...market, id: uniqueId };
          });
        }),
        async (generatedMarkets) => {
          // Set up mock API to return the generated markets
          mockApiClient.setMockMarkets(generatedMarkets);

          // Discover new markets
          const discoveredMarkets = await discoveryService.discoverNewMarkets();

          // Get tracked markets from state
          const trackedMarkets = await stateManager.getTrackedMarkets();

          // Property: All discovered markets should be added to tracked_markets with correct metadata
          for (const discoveredMarket of discoveredMarkets) {
            const trackedMarket = trackedMarkets.find(tm => tm.id === discoveredMarket.id);
            
            expect(trackedMarket).toBeDefined();
            if (trackedMarket) {
              // Verify all required metadata is preserved
              expect(trackedMarket.id).toBe(discoveredMarket.id);
              expect(trackedMarket.question).toBe(discoveredMarket.question);
              expect(trackedMarket.slug).toBe(discoveredMarket.slug);
              expect(trackedMarket.createdAt.getTime()).toBe(discoveredMarket.createdAt.getTime());
              expect(trackedMarket.volumeUsd).toBe(discoveredMarket.volumeUsd);
              expect(trackedMarket.active).toBe(discoveredMarket.active);
              expect(trackedMarket.closed).toBe(discoveredMarket.closed);
              expect(trackedMarket.polymarketUrl).toBe(discoveredMarket.polymarketUrl);
              expect(trackedMarket.createdAtEstimated).toBe(discoveredMarket.createdAtEstimated);
              
              // Verify tracking-specific fields are set
              expect(trackedMarket.firstSeenAt).toBeInstanceOf(Date);
              expect(trackedMarket.evaluationCount).toBe(0);
              expect(trackedMarket.lastEvaluatedAt).toBeNull();
            }
          }

          // Property: No duplicate markets should be tracked
          const trackedIds = trackedMarkets.map(tm => tm.id);
          const uniqueIds = new Set(trackedIds);
          expect(trackedIds.length).toBe(uniqueIds.size);
        }
      ),
      { numRuns: 25 }
    );
  }, 30000); // 30 second timeout for property test
});