# 🚨 Polymarket Early-Active Market Notifier

A dual-notification system that alerts you about Polymarket markets in two stages:

1. **🆕 New Market Alert** - Immediate notification when a brand new market is discovered
2. **💰 Volume Alert** - Second notification when that market reaches your volume threshold

## 🚀 Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Clear Previous Data (if any)
```bash
npm run clear-data
```

### 3. Build & Run
```bash
npm run build
npm start
```

## 📋 Commands

| Command | Description |
|---------|-------------|
| `npm start` | Run the notifier with default settings |
| `npm run dev` | Run in development mode (no build needed) |
| `npm run clear-data` | Clear all database and start fresh |
| `npm test` | Run all tests |
| `npm run build` | Build TypeScript to JavaScript |
| `npm run test-api` | Test API connectivity only |

## ⚙️ Configuration

### Default Settings
- **Volume Threshold**: 500 USD (for second alert)
- **Newness Window**: 30 minutes  
- **Grace Period**: 3 minutes (before volume evaluation)
- **Discovery Interval**: 30 seconds

### Custom Settings
```bash
# Lower volume threshold for more volume alerts
npm start -- --volume-threshold 100

# Longer newness window to track markets longer
npm start -- --newness-window 60

# Faster discovery for quicker new market alerts
npm start -- --discovery-interval 15

# Custom database location
npm start -- --db-path ./my-custom-db.sqlite
```

### All Options
```bash
npm start -- --help
```

## 📊 What You'll See

### Startup
```
🚀 Polymarket Early-Active Market Notifier
==========================================

📋 Configuration:
   Database Path: ./data/polymarket-notifier.db
   Volume Threshold: 500 USD
   Newness Window: 30 minutes
   Grace Period: 3 minutes
   Discovery Interval: 30 seconds

⚙️  Initializing services...
✅ Services initialized successfully

🟢 Notifier is running and monitoring markets...
📊 Alerts will appear below when markets meet criteria
🔄 Press Ctrl+C to stop gracefully
```

### New Market Alert (First Alert)
```
🆕 NEW MARKET DISCOVERED
────────────────────────────────────────────────────────────
📊 Will Bitcoin reach $100k by end of 2024?
🔗 https://polymarket.com/event/bitcoin-100k-2024
💰 Current Volume: 25 USD
📅 Created: 1/4/2025, 3:30:00 PM
💡 New market discovered: "Will Bitcoin reach $100k by end of 2024?"
────────────────────────────────────────────────────────────
```

### Volume Alert (Second Alert)
```
💰 VOLUME THRESHOLD REACHED
────────────────────────────────────────────────────────────
📊 Will Bitcoin reach $100k by end of 2024?
🔗 https://polymarket.com/event/bitcoin-100k-2024
💰 Volume: 750 USD
⏰ Age: 5 minutes
📅 Created: 1/4/2025, 3:30:00 PM
💡 Market reached 750 USD volume threshold (age 5m)
────────────────────────────────────────────────────────────
```

## 🎯 Two-Stage Alert System

### Stage 1: New Market Discovery 🆕
- **When**: Immediately when a new market is found
- **Purpose**: Get notified about brand new markets before they gain traction
- **Info**: Market title, URL, current volume, creation time

### Stage 2: Volume Threshold 💰  
- **When**: Market reaches your volume threshold (default: 500 USD)
- **Purpose**: Know when a market is gaining real trading activity
- **Info**: Market title, URL, volume reached, market age, creation time

## 🧹 Starting Fresh

If you want to clear all data and start monitoring from scratch:

```bash
npm run clear-data
npm start
```

This removes:
- All tracked markets
- All new market alert history  
- All volume alert history

## 🛑 Stopping

Press `Ctrl+C` to stop gracefully. The notifier will:
- Save current state to database
- Clean up resources  
- Exit cleanly

## 📁 Files Created

- `./data/polymarket-notifier.db` - SQLite database with:
  - Tracked markets (currently being monitored)
  - New market alert history (prevents duplicate new market alerts)
  - Volume alert history (prevents duplicate volume alerts)

## 🔧 How It Works

1. **Discovery**: Polls Polymarket API every 30 seconds for new markets
2. **New Market Alert**: Immediately alerts when a brand new market is found
3. **Tracking**: Monitors new markets for 30 minutes after creation  
4. **Grace Period**: Waits 3 minutes before volume evaluation (lets initial volume settle)
5. **Volume Evaluation**: Checks volume threshold every 20-60 seconds based on market age
6. **Volume Alert**: Sends second notification when market crosses volume threshold
7. **Deduplication**: Never sends the same alert twice (even across restarts)

## 🎯 Perfect For

- **Early Market Discovery**: Be first to know about new markets
- **Volume-Based Trading Signals**: Get alerted when markets gain traction  
- **Market Trend Monitoring**: Track market lifecycle from birth to activity
- **Automated Trading Triggers**: Use alerts as signals for trading bots

## 📈 Example Flow

```
Time 0:00  🆕 "Will it rain tomorrow?" market created
           → NEW MARKET ALERT sent immediately

Time 0:03  Grace period ends, volume evaluation starts
Time 0:05  Volume: 150 USD (below 500 threshold)
Time 0:07  Volume: 750 USD (above 500 threshold)
           → VOLUME ALERT sent

Time 0:30  Market exits newness window, tracking stops
```

---

**Ready to catch markets from birth to boom? Run `npm start` and get both discovery and volume alerts! 🚀**