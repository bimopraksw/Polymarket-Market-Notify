#!/usr/bin/env node

/**
 * Test script to check Polymarket API connectivity
 */

import { PolymarketApiClient } from '../dist/services/PolymarketApiClient.js';

async function testApi() {
  console.log('🔍 Testing Polymarket API connectivity...\n');
  
  const client = new PolymarketApiClient('https://gamma-api.polymarket.com');
  
  try {
    const markets = await client.fetchMarkets();
    console.log(`✅ Successfully fetched ${markets.length} markets`);
    
    if (markets.length > 0) {
      console.log('\n📊 Sample market:');
      const sample = markets[0];
      console.log(`   ID: ${sample.id}`);
      console.log(`   Question: ${sample.question}`);
      console.log(`   Volume: ${sample.volumeUsd} USD`);
      console.log(`   Active: ${sample.active}`);
      console.log(`   Created: ${sample.createdAt.toISOString()}`);
      console.log(`   URL: ${sample.polymarketUrl}`);
    }
    
    console.log('\n🎉 API test successful!');
    
  } catch (error) {
    console.error('❌ API test failed:', error.message);
    process.exit(1);
  }
}

testApi();