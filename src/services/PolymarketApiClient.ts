/**
 * Polymarket API Client for fetching market data from Gamma API
 * Handles rate limiting, error handling, and data mapping
 */

import fetch from 'node-fetch';
import { Market } from '../models/types.js';

/**
 * Raw market data from Polymarket Gamma API
 */
interface GammaApiMarket {
  id: string;
  question: string;
  slug: string;
  created_at?: string;
  active: boolean;
  closed: boolean;
  volume_usd: number;
}

export class PolymarketApiClient {
  private baseUrl: string;
  private lastRequestTime: number = 0;
  private minRequestInterval: number = 1000; // 1 second between requests

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, ''); // Remove trailing slash
  }

  /**
   * Fetch markets from Gamma API with rate limiting and error handling
   */
  async fetchMarkets(_params: {
    closed?: boolean;
    active?: boolean;
    order?: string;
    ascending?: boolean;
    limit?: number;
  } = {}): Promise<Market[]> {
    await this.enforceRateLimit();

    // Try different API endpoint approaches
    const endpoints = [
      // Try without parameters first
      `${this.baseUrl}/markets`,
      // Try with minimal parameters
      `${this.baseUrl}/markets?limit=50`,
      // Try with different parameter format
      `${this.baseUrl}/markets?closed=false&active=true&limit=50`
    ];

    let lastError: Error | null = null;

    for (const url of endpoints) {
      try {
        console.log(`🔍 Trying API endpoint: ${url}`);
        
        const response = await fetch(url, {
          method: 'GET',
          headers: {
            'Accept': 'application/json',
            'User-Agent': 'polymarket-notifier/1.0.0'
          }
        });

        if (!response.ok) {
          if (response.status === 429) {
            // Rate limited - wait and retry once
            const retryAfter = response.headers.get('retry-after');
            const waitTime = retryAfter ? parseInt(retryAfter) * 1000 : 5000;
            await this.sleep(waitTime);
            continue; // Try next endpoint
          }
          
          if (response.status >= 500) {
            lastError = new Error(`Server error: ${response.status} ${response.statusText}`);
            continue;
          }
          
          lastError = new Error(`API error: ${response.status} ${response.statusText}`);
          continue;
        }

        const data = await response.json() as any;
        console.log(`✅ API response structure:`, Object.keys(data));
        
        // Handle different response formats
        let markets: GammaApiMarket[] = [];
        
        if (Array.isArray(data)) {
          markets = data;
        } else if (data.data && Array.isArray(data.data)) {
          markets = data.data;
        } else if (data.markets && Array.isArray(data.markets)) {
          markets = data.markets;
        } else {
          console.log(`📋 Full response sample:`, JSON.stringify(data, null, 2).substring(0, 500));
          throw new Error('Invalid API response format - no market array found');
        }

        console.log(`📊 Found ${markets.length} markets`);
        return markets.slice(0, 50).map(market => this.mapToMarket(market)); // Limit to 50 for safety

      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        console.log(`❌ Endpoint failed: ${url} - ${lastError.message}`);
        continue;
      }
    }

    // If all endpoints failed, throw the last error
    throw new Error(`Failed to fetch markets from all endpoints: ${lastError?.message || 'Unknown error'}`);
  }

  /**
   * Map raw API data to Market interface
   * Handle missing createdAt with first-seen timestamp fallback
   */
  private mapToMarket(apiMarket: any): Market {
    const now = new Date();
    let createdAt: Date;
    let createdAtEstimated: boolean;

    // Handle different timestamp field names
    const createdAtField = apiMarket.created_at || apiMarket.createdAt || apiMarket.startDate || apiMarket.start_date;
    
    if (createdAtField) {
      createdAt = new Date(createdAtField);
      createdAtEstimated = false;
    } else {
      // Fallback to current timestamp if createdAt is missing
      createdAt = now;
      createdAtEstimated = true;
    }

    // Handle different field name variations
    const id = apiMarket.id || apiMarket.market_id || apiMarket.marketId;
    const question = apiMarket.question || apiMarket.title || apiMarket.description;
    const slug = apiMarket.slug || apiMarket.market_slug || id;
    const active = apiMarket.active !== false; // Default to true if not specified
    const closed = apiMarket.closed === true; // Default to false if not specified
    const volumeUsd = apiMarket.volume_usd || apiMarket.volumeUsd || apiMarket.volume || 0;

    if (!id || !question) {
      console.log(`⚠️  Skipping market with missing required fields:`, apiMarket);
      throw new Error('Market missing required fields (id or question)');
    }

    return {
      id: String(id),
      question: String(question),
      slug: String(slug),
      createdAt,
      createdAtEstimated,
      active,
      closed,
      volumeUsd: Number(volumeUsd) || 0,
      polymarketUrl: `https://polymarket.com/event/${slug}`
    };
  }

  /**
   * Enforce rate limiting between requests
   */
  private async enforceRateLimit(): Promise<void> {
    const now = Date.now();
    const timeSinceLastRequest = now - this.lastRequestTime;
    
    if (timeSinceLastRequest < this.minRequestInterval) {
      const waitTime = this.minRequestInterval - timeSinceLastRequest;
      await this.sleep(waitTime);
    }
    
    this.lastRequestTime = Date.now();
  }

  /**
   * Sleep for specified milliseconds
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Set minimum interval between requests (for testing)
   */
  setMinRequestInterval(intervalMs: number): void {
    this.minRequestInterval = intervalMs;
  }
}