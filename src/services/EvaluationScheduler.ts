/**
 * EvaluationScheduler - Manages adaptive evaluation schedule for tracked markets
 * 
 * Implements the adaptive scheduling logic based on market age:
 * - 0-3 min: Do not evaluate (grace period)
 * - 3-10 min: Evaluate every 20 seconds
 * - 10-30 min: Evaluate every 60 seconds
 * - >30 min: Stop tracking (expire market)
 */

import { TrackedMarket, Config } from '../models/types.js';

export class EvaluationScheduler {
  constructor(private config: Config) {}

  /**
   * Calculate market age in minutes from creation time
   * @param market The market to calculate age for
   * @param currentTime Optional current time (for testing)
   * @returns Market age in minutes
   */
  getMarketAgeMinutes(market: TrackedMarket, currentTime: Date = new Date()): number {
    const ageMs = currentTime.getTime() - market.createdAt.getTime();
    return ageMs / (1000 * 60); // Convert milliseconds to minutes
  }

  /**
   * Get the evaluation interval in seconds based on market age
   * @param market The market to get interval for
   * @param currentTime Optional current time (for testing)
   * @returns Evaluation interval in seconds, or null if market should not be evaluated
   */
  getEvaluationInterval(market: TrackedMarket, currentTime: Date = new Date()): number | null {
    const ageMinutes = this.getMarketAgeMinutes(market, currentTime);

    // Grace period: do not evaluate
    if (ageMinutes < this.config.gracePeriodMinutes) {
      return null;
    }

    // Early period: evaluate every 20 seconds
    if (ageMinutes >= this.config.gracePeriodMinutes && ageMinutes < 10) {
      return this.config.earlyEvaluationIntervalSec;
    }

    // Late period: evaluate every 60 seconds
    if (ageMinutes >= 10 && ageMinutes <= this.config.newnessWindowMinutes) {
      return this.config.lateEvaluationIntervalSec;
    }

    // Expired: do not evaluate
    return null;
  }

  /**
   * Filter markets that are due for evaluation at the current time
   * @param trackedMarkets All currently tracked markets
   * @param currentTime Optional current time (for testing)
   * @returns Markets that should be evaluated now
   */
  getMarketsToEvaluate(trackedMarkets: TrackedMarket[], currentTime: Date = new Date()): TrackedMarket[] {
    return trackedMarkets.filter(market => {
      // Check if market should be expired first
      if (this.shouldExpireMarket(market, currentTime)) {
        return false;
      }

      // Get evaluation interval for this market
      const intervalSec = this.getEvaluationInterval(market, currentTime);
      
      // If no interval (grace period or expired), don't evaluate
      if (intervalSec === null) {
        return false;
      }

      // If never evaluated, evaluate now
      if (market.lastEvaluatedAt === null) {
        return true;
      }

      // Check if enough time has passed since last evaluation
      const timeSinceLastEvaluation = currentTime.getTime() - market.lastEvaluatedAt.getTime();
      const intervalMs = intervalSec * 1000;
      
      return timeSinceLastEvaluation >= intervalMs;
    });
  }

  /**
   * Check if a market should be expired (age > 30 minutes)
   * @param market The market to check
   * @param currentTime Optional current time (for testing)
   * @returns True if market should be expired
   */
  shouldExpireMarket(market: TrackedMarket, currentTime: Date = new Date()): boolean {
    const ageMinutes = this.getMarketAgeMinutes(market, currentTime);
    return ageMinutes > this.config.newnessWindowMinutes;
  }
}