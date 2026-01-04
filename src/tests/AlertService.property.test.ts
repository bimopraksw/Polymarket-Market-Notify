/**
 * Property-based tests for AlertService
 * Feature: polymarket-notifier, Property 7: Alert Content Completeness
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { AlertService } from '../services/AlertService.js';
import { TrackedMarket, EvaluationResult } from '../models/types.js';

describe('AlertService Property Tests', () => {
  const alertService = new AlertService();

  /**
   * Property 7: Alert Content Completeness
   * For any alert sent by the system, the notification payload SHALL contain all required fields: 
   * market title, Polymarket URL, creation timestamp, age in minutes, volume in USD, and explanation text.
   * **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5, 5.6**
   */
  it('Property 7: Alert Content Completeness', () => {
    fc.assert(
      fc.property(
        // Generate arbitrary market and evaluation data
        fc.record({
          market: fc.record({
            id: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
            question: fc.string({ minLength: 1, maxLength: 200 }).filter(s => s.trim().length > 0),
            slug: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
            createdAt: fc.date({
              min: new Date(Date.now() - 30 * 60 * 1000), // 30 minutes ago
              max: new Date(Date.now() - 1000) // 1 second ago
            }).filter(date => !isNaN(date.getTime())), // Ensure valid date
            createdAtEstimated: fc.boolean(),
            active: fc.constant(true),
            closed: fc.constant(false),
            volumeUsd: fc.integer({ min: 500, max: 10000 }), // Above threshold
            polymarketUrl: fc.webUrl(),
            firstSeenAt: fc.date({
              min: new Date(Date.now() - 30 * 60 * 1000),
              max: new Date()
            }).filter(date => !isNaN(date.getTime())), // Ensure valid date
            lastEvaluatedAt: fc.option(fc.date({
              min: new Date(Date.now() - 30 * 60 * 1000),
              max: new Date()
            }).filter(date => !isNaN(date.getTime())), { nil: null }), // Ensure valid date
            evaluationCount: fc.integer({ min: 0, max: 10 })
          }),
          evaluation: fc.record({
            marketId: fc.string({ minLength: 1, maxLength: 50 }),
            shouldAlert: fc.constant(true),
            reason: fc.string({ minLength: 1, maxLength: 100 }),
            volumeUsd: fc.integer({ min: 500, max: 10000 }),
            marketAgeMinutes: fc.integer({ min: 3, max: 30 })
          })
        }),
        ({ market, evaluation }) => {
          // Ensure market ID matches evaluation
          const trackedMarket: TrackedMarket = { ...market, id: evaluation.marketId };
          const evaluationResult: EvaluationResult = evaluation;

          // Build alert payload
          const payload = alertService.buildAlertPayload(trackedMarket, evaluationResult);

          // Property: All required fields must be present and non-empty
          
          // 5.1: Market title/question
          expect(payload.title).toBeDefined();
          expect(payload.title).toBe(trackedMarket.question);
          expect(payload.title.trim().length).toBeGreaterThan(0);

          // 5.2: Direct Polymarket URL
          expect(payload.url).toBeDefined();
          expect(payload.url).toBe(trackedMarket.polymarketUrl);
          expect(payload.url.trim().length).toBeGreaterThan(0);

          // 5.3: Market creation timestamp
          expect(payload.createdAt).toBeDefined();
          expect(payload.createdAt).toBe(trackedMarket.createdAt.toISOString());

          // 5.4: Market age at alert time in minutes
          expect(payload.ageMinutes).toBeDefined();
          expect(payload.ageMinutes).toBe(evaluationResult.marketAgeMinutes);
          expect(payload.ageMinutes).toBeGreaterThanOrEqual(0);

          // 5.5: Current traded volume in USD
          expect(payload.volumeUsd).toBeDefined();
          expect(payload.volumeUsd).toBe(evaluationResult.volumeUsd);
          expect(payload.volumeUsd).toBeGreaterThanOrEqual(0);

          // 5.6: Trigger explanation text in specific format
          expect(payload.explanation).toBeDefined();
          expect(payload.explanation.trim().length).toBeGreaterThan(0);
          
          // Verify explanation format: "New market (age Xm) reached Y USD traded volume"
          const expectedPattern = /^New market \(age \d+m\) reached [\d,.]+ USD traded volume$/;
          expect(payload.explanation).toMatch(expectedPattern);
          
          // Verify explanation contains correct values
          expect(payload.explanation).toContain(`age ${evaluationResult.marketAgeMinutes}m`);
          expect(payload.explanation).toContain(`${evaluationResult.volumeUsd} USD`);
        }
      ),
      { numRuns: 25 }
    );
  }, 30000); // 30 second timeout for property test
});