#!/usr/bin/env node

/**
 * Clear all data script for Polymarket Notifier
 * This removes all tracked markets and alert history
 */

import fs from 'fs';
import path from 'path';

const dataDir = './data';
const dbFiles = [
  'polymarket-notifier.db',
  'polymarket-notifier.db-shm', 
  'polymarket-notifier.db-wal'
];

console.log('🧹 Clearing Polymarket Notifier data...\n');

// Remove database files
let filesRemoved = 0;
for (const file of dbFiles) {
  const filePath = path.join(dataDir, file);
  if (fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
      console.log(`✅ Removed: ${filePath}`);
      filesRemoved++;
    } catch (error) {
      console.log(`❌ Failed to remove: ${filePath} - ${error.message}`);
    }
  }
}

if (filesRemoved === 0) {
  console.log('ℹ️  No database files found to remove');
} else {
  console.log(`\n🎉 Successfully cleared ${filesRemoved} database file(s)`);
}

console.log('\n📝 Next steps:');
console.log('   1. Run: npm start');
console.log('   2. The notifier will start fresh with no previous data');
console.log('   3. New markets will be discovered and tracked from scratch\n');