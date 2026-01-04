/**
 * Alert Service for sending notifications when markets meet trigger conditions
 */

import { Market, TrackedMarket, EvaluationResult, AlertPayload } from '../models/types.js';

export enum AlertType {
  NEW_MARKET = 'NEW_MARKET',
  VOLUME_THRESHOLD = 'VOLUME_THRESHOLD'
}

/**
 * Service responsible for building and sending alert notifications
 */
export class AlertService {
  /**
   * Build alert payload with all required fields
   */
  buildAlertPayload(market: Market | TrackedMarket, evaluation: EvaluationResult, alertType: AlertType): AlertPayload {
    let explanation: string;
    
    if (alertType === AlertType.NEW_MARKET) {
      explanation = `New market discovered: "${market.question}"`;
    } else {
      explanation = `Market reached ${evaluation.volumeUsd} USD volume threshold (age ${Math.round(evaluation.marketAgeMinutes)}m)`;
    }

    return {
      title: market.question,
      url: market.polymarketUrl,
      createdAt: market.createdAt.toISOString(),
      ageMinutes: evaluation.marketAgeMinutes,
      volumeUsd: evaluation.volumeUsd,
      explanation
    };
  }

  /**
   * Send new market discovery alert
   */
  async sendNewMarketAlert(market: Market | TrackedMarket): Promise<void> {
    const evaluation: EvaluationResult = {
      marketId: market.id,
      shouldAlert: true,
      reason: 'New market discovered',
      volumeUsd: market.volumeUsd,
      marketAgeMinutes: 0 // Just discovered
    };

    const payload = this.buildAlertPayload(market, evaluation, AlertType.NEW_MARKET);
    
    console.log('\n🆕 NEW MARKET DISCOVERED');
    console.log('─'.repeat(60));
    console.log(`📊 ${payload.title}`);
    console.log(`🔗 ${payload.url}`);
    console.log(`💰 Current Volume: ${payload.volumeUsd.toLocaleString()} USD`);
    console.log(`📅 Created: ${new Date(payload.createdAt).toLocaleString()}`);
    console.log(`💡 ${payload.explanation}`);
    console.log('─'.repeat(60));
  }

  /**
   * Send volume threshold alert
   */
  async sendVolumeAlert(market: TrackedMarket, evaluation: EvaluationResult): Promise<void> {
    const payload = this.buildAlertPayload(market, evaluation, AlertType.VOLUME_THRESHOLD);
    
    console.log('\n💰 VOLUME THRESHOLD REACHED');
    console.log('─'.repeat(60));
    console.log(`📊 ${payload.title}`);
    console.log(`🔗 ${payload.url}`);
    console.log(`💰 Volume: ${payload.volumeUsd.toLocaleString()} USD`);
    console.log(`⏰ Age: ${payload.ageMinutes} minutes`);
    console.log(`📅 Created: ${new Date(payload.createdAt).toLocaleString()}`);
    console.log(`💡 ${payload.explanation}`);
    console.log('─'.repeat(60));
  }

  /**
   * Legacy method for backward compatibility
   */
  async sendAlert(market: TrackedMarket, evaluation: EvaluationResult): Promise<void> {
    await this.sendVolumeAlert(market, evaluation);
  }
}