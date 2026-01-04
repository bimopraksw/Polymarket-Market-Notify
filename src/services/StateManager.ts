/**
 * State Manager for persistent storage using SQLite
 * Handles alerted markets and tracked markets with restart safety
 */

import Database from 'better-sqlite3';
import { Market, TrackedMarket } from '../models/types.js';

export class StateManager {
  private db: Database.Database;

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    this.initializeDatabase();
  }

  /**
   * Initialize database schema
   */
  private initializeDatabase(): void {
    // Enable WAL mode for better concurrency
    this.db.pragma('journal_mode = WAL');
    
    // Create alerted_markets table for volume threshold alerts
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS alerted_markets (
        market_id TEXT PRIMARY KEY,
        alerted_at TEXT NOT NULL,
        volume_usd REAL NOT NULL,
        age_minutes REAL NOT NULL
      )
    `);

    // Create new_market_alerts table for new market discovery alerts
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS new_market_alerts (
        market_id TEXT PRIMARY KEY,
        alerted_at TEXT NOT NULL,
        volume_usd REAL NOT NULL
      )
    `);

    // Create tracked_markets table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS tracked_markets (
        market_id TEXT PRIMARY KEY,
        question TEXT NOT NULL,
        slug TEXT NOT NULL,
        created_at TEXT NOT NULL,
        created_at_estimated INTEGER NOT NULL DEFAULT 0,
        first_seen_at TEXT NOT NULL,
        last_evaluated_at TEXT,
        evaluation_count INTEGER NOT NULL DEFAULT 0,
        last_volume_usd REAL NOT NULL DEFAULT 0,
        active INTEGER NOT NULL DEFAULT 1,
        closed INTEGER NOT NULL DEFAULT 0,
        polymarket_url TEXT NOT NULL
      )
    `);

    // Create index for efficient queries
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_tracked_created_at 
      ON tracked_markets(created_at)
    `);
  }

  /**
   * Check if a market has already been alerted
   */
  async isMarketAlerted(marketId: string): Promise<boolean> {
    const stmt = this.db.prepare('SELECT 1 FROM alerted_markets WHERE market_id = ?');
    const result = stmt.get(marketId);
    return result !== undefined;
  }

  /**
   * Mark a market as alerted
   */
  async markMarketAlerted(marketId: string, volumeUsd: number = 0, ageMinutes: number = 0): Promise<void> {
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO alerted_markets (market_id, alerted_at, volume_usd, age_minutes)
      VALUES (?, ?, ?, ?)
    `);
    
    stmt.run(marketId, new Date().toISOString(), volumeUsd, ageMinutes);
  }

  /**
   * Check if a market has already been alerted for new market discovery
   */
  async isNewMarketAlerted(marketId: string): Promise<boolean> {
    const stmt = this.db.prepare('SELECT 1 FROM new_market_alerts WHERE market_id = ?');
    const result = stmt.get(marketId);
    return result !== undefined;
  }

  /**
   * Mark a market as alerted for new market discovery
   */
  async markNewMarketAlerted(marketId: string, volumeUsd: number = 0): Promise<void> {
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO new_market_alerts (market_id, alerted_at, volume_usd)
      VALUES (?, ?, ?)
    `);
    
    stmt.run(marketId, new Date().toISOString(), volumeUsd);
  }

  /**
   * Get all tracked markets
   */
  async getTrackedMarkets(): Promise<TrackedMarket[]> {
    const stmt = this.db.prepare(`
      SELECT 
        market_id as id,
        question,
        slug,
        created_at,
        created_at_estimated,
        first_seen_at,
        last_evaluated_at,
        evaluation_count,
        last_volume_usd as volumeUsd,
        active,
        closed,
        polymarket_url as polymarketUrl
      FROM tracked_markets
    `);
    
    const rows = stmt.all() as any[];
    
    return rows.map(row => ({
      id: row.id,
      question: row.question,
      slug: row.slug,
      createdAt: new Date(row.created_at),
      createdAtEstimated: Boolean(row.created_at_estimated),
      active: Boolean(row.active),
      closed: Boolean(row.closed),
      volumeUsd: row.volumeUsd,
      polymarketUrl: row.polymarketUrl,
      firstSeenAt: new Date(row.first_seen_at),
      lastEvaluatedAt: row.last_evaluated_at ? new Date(row.last_evaluated_at) : null,
      evaluationCount: row.evaluation_count
    }));
  }

  /**
   * Add a new market to tracking
   */
  async addTrackedMarket(market: Market): Promise<void> {
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO tracked_markets (
        market_id, question, slug, created_at, created_at_estimated,
        first_seen_at, last_evaluated_at, evaluation_count, last_volume_usd,
        active, closed, polymarket_url
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    stmt.run(
      market.id,
      market.question,
      market.slug,
      market.createdAt.toISOString(),
      market.createdAtEstimated ? 1 : 0,
      new Date().toISOString(), // firstSeenAt is current time
      null, // lastEvaluatedAt
      0, // evaluationCount
      market.volumeUsd,
      market.active ? 1 : 0,
      market.closed ? 1 : 0,
      market.polymarketUrl
    );
  }

  /**
   * Update a tracked market's evaluation data
   */
  async updateTrackedMarket(market: TrackedMarket): Promise<void> {
    const stmt = this.db.prepare(`
      UPDATE tracked_markets SET
        question = ?,
        slug = ?,
        created_at = ?,
        created_at_estimated = ?,
        last_evaluated_at = ?,
        evaluation_count = ?,
        last_volume_usd = ?,
        active = ?,
        closed = ?,
        polymarket_url = ?
      WHERE market_id = ?
    `);
    
    stmt.run(
      market.question,
      market.slug,
      market.createdAt.toISOString(),
      market.createdAtEstimated ? 1 : 0,
      market.lastEvaluatedAt ? market.lastEvaluatedAt.toISOString() : null,
      market.evaluationCount,
      market.volumeUsd,
      market.active ? 1 : 0,
      market.closed ? 1 : 0,
      market.polymarketUrl,
      market.id
    );
  }

  /**
   * Remove a market from tracking
   */
  async removeTrackedMarket(marketId: string): Promise<void> {
    const stmt = this.db.prepare('DELETE FROM tracked_markets WHERE market_id = ?');
    stmt.run(marketId);
  }

  /**
   * Clean up expired markets (older than newness window)
   */
  async cleanupExpiredMarkets(newnessWindowMinutes: number): Promise<void> {
    const cutoffTime = new Date(Date.now() - newnessWindowMinutes * 60 * 1000);
    
    const stmt = this.db.prepare(`
      DELETE FROM tracked_markets 
      WHERE created_at < ?
    `);
    
    stmt.run(cutoffTime.toISOString());
  }

  /**
   * Get count of tracked markets (for monitoring)
   */
  async getTrackedMarketsCount(): Promise<number> {
    const stmt = this.db.prepare('SELECT COUNT(*) as count FROM tracked_markets');
    const result = stmt.get() as { count: number };
    return result.count;
  }

  /**
   * Get count of alerted markets (for monitoring)
   */
  async getAlertedMarketsCount(): Promise<number> {
    const stmt = this.db.prepare('SELECT COUNT(*) as count FROM alerted_markets');
    const result = stmt.get() as { count: number };
    return result.count;
  }

  /**
   * Get count of new market alerts (for monitoring)
   */
  async getNewMarketAlertedCount(): Promise<number> {
    const stmt = this.db.prepare('SELECT COUNT(*) as count FROM new_market_alerts');
    const result = stmt.get() as { count: number };
    return result.count;
  }

  /**
   * Close database connection
   */
  close(): void {
    this.db.close();
  }

  /**
   * Execute a transaction with automatic rollback on error
   */
  async transaction<T>(fn: () => T): Promise<T> {
    const transaction = this.db.transaction(fn);
    return transaction();
  }
}