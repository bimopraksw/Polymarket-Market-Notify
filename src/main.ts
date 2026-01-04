#!/usr/bin/env node

/**
 * Polymarket Early-Active Market Notifier - CLI Entry Point
 * 
 * Parses command-line arguments for config overrides, initializes all services,
 * and starts the orchestrator with graceful shutdown handling.
 */

import { getConfig } from './config.js';
import { Config } from './models/types.js';
import { StateManager } from './services/StateManager.js';
import { PolymarketApiClient } from './services/PolymarketApiClient.js';
import { MarketDiscoveryService } from './services/MarketDiscoveryService.js';
import { EvaluationScheduler } from './services/EvaluationScheduler.js';
import { MarketEvaluator } from './services/MarketEvaluator.js';
import { AlertService } from './services/AlertService.js';
import { NotifierOrchestrator } from './services/NotifierOrchestrator.js';
import { mkdir } from 'fs/promises';
import { dirname } from 'path';

/**
 * Parse command-line arguments for configuration overrides
 */
function parseCommandLineArgs(): Partial<Config> {
  const args = process.argv.slice(2);
  const overrides: Partial<Config> = {};

  // Check for help flag first
  if (args.includes('--help') || args.includes('-h')) {
    printUsage();
    process.exit(0);
  }

  for (let i = 0; i < args.length; i += 2) {
    const key = args[i];
    const value = args[i + 1];

    if (!key) {
      continue;
    }

    switch (key) {
      case '--db-path':
        if (!value) {
          console.error('Error: --db-path requires a value');
          process.exit(1);
        }
        overrides.dbPath = value;
        break;
      case '--volume-threshold':
        if (!value) {
          console.error('Error: --volume-threshold requires a value');
          process.exit(1);
        }
        const volumeThreshold = parseFloat(value);
        if (!isNaN(volumeThreshold) && volumeThreshold > 0) {
          overrides.volumeThresholdUsd = volumeThreshold;
        } else {
          console.error('Error: --volume-threshold must be a positive number');
          process.exit(1);
        }
        break;
      case '--newness-window':
        if (!value) {
          console.error('Error: --newness-window requires a value');
          process.exit(1);
        }
        const newnessWindow = parseInt(value);
        if (!isNaN(newnessWindow) && newnessWindow > 0) {
          overrides.newnessWindowMinutes = newnessWindow;
        } else {
          console.error('Error: --newness-window must be a positive integer');
          process.exit(1);
        }
        break;
      case '--grace-period':
        if (!value) {
          console.error('Error: --grace-period requires a value');
          process.exit(1);
        }
        const gracePeriod = parseInt(value);
        if (!isNaN(gracePeriod) && gracePeriod >= 0) {
          overrides.gracePeriodMinutes = gracePeriod;
        } else {
          console.error('Error: --grace-period must be a non-negative integer');
          process.exit(1);
        }
        break;
      case '--discovery-interval':
        if (!value) {
          console.error('Error: --discovery-interval requires a value');
          process.exit(1);
        }
        const discoveryInterval = parseInt(value);
        if (!isNaN(discoveryInterval) && discoveryInterval > 0) {
          overrides.discoveryIntervalSec = discoveryInterval;
        } else {
          console.error('Error: --discovery-interval must be a positive integer');
          process.exit(1);
        }
        break;
      case '--early-eval-interval':
        if (!value) {
          console.error('Error: --early-eval-interval requires a value');
          process.exit(1);
        }
        const earlyInterval = parseInt(value);
        if (!isNaN(earlyInterval) && earlyInterval > 0) {
          overrides.earlyEvaluationIntervalSec = earlyInterval;
        } else {
          console.error('Error: --early-eval-interval must be a positive integer');
          process.exit(1);
        }
        break;
      case '--late-eval-interval':
        if (!value) {
          console.error('Error: --late-eval-interval requires a value');
          process.exit(1);
        }
        const lateInterval = parseInt(value);
        if (!isNaN(lateInterval) && lateInterval > 0) {
          overrides.lateEvaluationIntervalSec = lateInterval;
        } else {
          console.error('Error: --late-eval-interval must be a positive integer');
          process.exit(1);
        }
        break;
      case '--api-base-url':
        if (!value) {
          console.error('Error: --api-base-url requires a value');
          process.exit(1);
        }
        overrides.gammaApiBaseUrl = value;
        break;
      default:
        console.error(`Error: Unknown argument: ${key}`);
        console.log('Use --help to see available options.');
        process.exit(1);
    }
  }

  return overrides;
}

/**
 * Print usage information
 */
function printUsage(): void {
  console.log(`
Polymarket Early-Active Market Notifier

Usage: node dist/main.js [options]
   or: npm start [-- options]

Options:
  --db-path <path>              Database file path (default: ./data/polymarket-notifier.db)
  --volume-threshold <number>   Volume threshold in USD (default: 500)
  --newness-window <minutes>    Newness window in minutes (default: 30)
  --grace-period <minutes>      Grace period in minutes (default: 3)
  --discovery-interval <sec>    Discovery polling interval in seconds (default: 30)
  --early-eval-interval <sec>   Early evaluation interval in seconds (default: 20)
  --late-eval-interval <sec>    Late evaluation interval in seconds (default: 60)
  --api-base-url <url>          Polymarket Gamma API base URL
  --help, -h                    Show this help message

Examples:
  node dist/main.js
  node dist/main.js --help
  node dist/main.js --volume-threshold 1000 --newness-window 60
  npm start
  npm start -- --volume-threshold 1000 --newness-window 60
  npm start -- --db-path ./custom/path/db.sqlite --discovery-interval 15
  `);
}

/**
 * Ensure database directory exists
 */
async function ensureDbDirectory(dbPath: string): Promise<void> {
  try {
    const dbDir = dirname(dbPath);
    await mkdir(dbDir, { recursive: true });
  } catch (error) {
    console.error(`Failed to create database directory: ${error}`);
    process.exit(1);
  }
}

/**
 * Initialize all services with the given configuration
 */
async function initializeServices(config: Config): Promise<NotifierOrchestrator> {
  try {
    // Ensure database directory exists
    await ensureDbDirectory(config.dbPath);

    // Initialize core services
    const stateManager = new StateManager(config.dbPath);
    const apiClient = new PolymarketApiClient(config.gammaApiBaseUrl);
    const alertService = new AlertService();
    const marketDiscoveryService = new MarketDiscoveryService(
      apiClient,
      stateManager,
      alertService,
      config.newnessWindowMinutes
    );
    const evaluationScheduler = new EvaluationScheduler(config);
    const marketEvaluator = new MarketEvaluator(stateManager, config);

    // Initialize orchestrator
    const orchestrator = new NotifierOrchestrator(
      config,
      stateManager,
      marketDiscoveryService,
      evaluationScheduler,
      marketEvaluator,
      alertService
    );

    return orchestrator;

  } catch (error) {
    console.error(`Failed to initialize services: ${error}`);
    process.exit(1);
  }
}

/**
 * Main entry point
 */
async function main(): Promise<void> {
  // ASCII Art Banner
  console.log(`
██████╗  ██████╗ ██╗  ██╗   ██╗███╗   ███╗ █████╗ ██████╗ ██╗  ██╗███████╗████████╗
██╔══██╗██╔═══██╗██║  ╚██╗ ██╔╝████╗ ████║██╔══██╗██╔══██╗██║ ██╔╝██╔════╝╚══██╔══╝
██████╔╝██║   ██║██║   ╚████╔╝ ██╔████╔██║███████║██████╔╝█████╔╝ █████╗     ██║   
██╔═══╝ ██║   ██║██║    ╚██╔╝  ██║╚██╔╝██║██╔══██║██╔══██╗██╔═██╗ ██╔══╝     ██║   
██║     ╚██████╔╝███████╗██║   ██║ ╚═╝ ██║██║  ██║██║  ██║██║  ██╗███████╗   ██║   
╚═╝      ╚═════╝ ╚══════╝╚═╝   ╚═╝     ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝╚══════╝   ╚═╝   
                                                                                     
███╗   ██╗ ██████╗ ████████╗██╗███████╗██╗███████╗██████╗                          
████╗  ██║██╔═══██╗╚══██╔══╝██║██╔════╝██║██╔════╝██╔══██╗                         
██╔██╗ ██║██║   ██║   ██║   ██║█████╗  ██║█████╗  ██████╔╝                         
██║╚██╗██║██║   ██║   ██║   ██║██╔══╝  ██║██╔══╝  ██╔══██╗                         
██║ ╚████║╚██████╔╝   ██║   ██║██║     ██║███████╗██║  ██║                         
╚═╝  ╚═══╝ ╚═════╝    ╚═╝   ╚═╝╚═╝     ╚═╝╚══════╝╚═╝  ╚═╝                         
`);
  
  console.log('🚀 Polymarket Early-Active Market Notifier');
  console.log('📡 Dual-Stage Alert System: Discovery + Volume Threshold');
  console.log('👨‍💻 Created by: oxblurryface');
  console.log('==========================================\n');

  try {
    // Parse command-line arguments
    const configOverrides = parseCommandLineArgs();
    
    // Get configuration with overrides
    const config = getConfig(configOverrides);
    
    // Log configuration in a clean format
    console.log('📋 Configuration:');
    console.log(`   Database Path: ${config.dbPath}`);
    console.log(`   Volume Threshold: ${config.volumeThresholdUsd} USD`);
    console.log(`   Newness Window: ${config.newnessWindowMinutes} minutes`);
    console.log(`   Grace Period: ${config.gracePeriodMinutes} minutes`);
    console.log(`   Discovery Interval: ${config.discoveryIntervalSec} seconds`);
    console.log(`   API Base URL: ${config.gammaApiBaseUrl}`);
    console.log('');

    // Initialize services
    console.log('⚙️  Initializing services...');
    const orchestrator = await initializeServices(config);
    console.log('✅ Services initialized successfully\n');

    // Setup graceful shutdown
    let isShuttingDown = false;
    
    const gracefulShutdown = async (signal: string) => {
      if (isShuttingDown) {
        console.log('\n🔴 Force shutdown...');
        process.exit(1);
      }
      
      isShuttingDown = true;
      console.log(`\n🛑 Received ${signal}, shutting down gracefully...`);
      
      try {
        await orchestrator.stop();
        console.log('✅ Shutdown complete');
        process.exit(0);
      } catch (error) {
        console.error('❌ Error during shutdown:', error);
        process.exit(1);
      }
    };

    // Handle shutdown signals
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

    // Handle uncaught exceptions
    process.on('uncaughtException', (error) => {
      console.error('❌ Uncaught exception:', error);
      gracefulShutdown('uncaughtException');
    });

    process.on('unhandledRejection', (reason, promise) => {
      console.error('❌ Unhandled rejection at:', promise, 'reason:', reason);
      gracefulShutdown('unhandledRejection');
    });

    // Start the orchestrator
    await orchestrator.start();

    // Keep the process running
    console.log('🟢 Notifier is running and monitoring markets...');
    console.log('📊 Alerts will appear below when markets meet criteria');
    console.log('🔄 Press Ctrl+C to stop gracefully\n');
    console.log('─'.repeat(60));

  } catch (error) {
    console.error('❌ Failed to start notifier:', error);
    process.exit(1);
  }
}

// Run main function if this file is executed directly
if (process.argv[1] && process.argv[1].endsWith('main.js')) {
  main().catch((error) => {
    console.error('❌ Fatal error:', error);
    process.exit(1);
  });
}