const express = require('express');
const cors = require('cors');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const app = express();
const PORT = process.env.PORT || 8081; // Allows cloud hosts like Render to inject their own port

app.use(cors());
app.use(express.json());

// Initialize Database
const db = new sqlite3.Database('./market_logs.sqlite', (err) => {
    if (err) {
        console.error("Error opening database:", err.message);
    } else {
        console.log("Connected to the SQLite database.");
        db.run(`CREATE TABLE IF NOT EXISTS market_snapshots (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT,
            gex_bias TEXT,
            dix_bias TEXT,
            heatmap_bias TEXT,
            vix_term_bias TEXT,
            tick_bias TEXT,
            vanna_bias TEXT,
            vp_bias TEXT,
            delta_bias TEXT
        )`);
    }
});

// Serve static files from the current directory
app.use(express.static(path.join(__dirname)));

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Future API endpoints for brokerage execution can go here
app.post('/api/execute-trade', async (req, res) => {
    console.log("🚨 EXECUTION TRIGGERED FROM FRONTEND 🚨");
    console.log("Request Body:", req.body);
    
    const tradeType = req.body.tradeType || 'CALL';
    const webhookUrl = req.body.webhookUrl;

    if (webhookUrl) {
        try {
            await fetch(webhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    content: `🚨 **B.I.A.S. CONFLUENCE MET** 🚨\nAll 4 indicators have achieved FULL ${tradeType === 'CALL' ? 'BULLISH' : 'BEARISH'} ALIGNMENT.\nExecution Triggered: **BUY 0DTE SPY ${tradeType}S**.`
                })
            });
            console.log("Webhook fired successfully.");
        } catch (e) {
            console.error("Failed to fire webhook:", e);
        }
    }

    res.json({ status: "success", message: `Simulated execution successful. Webhook ${webhookUrl ? 'fired' : 'omitted'}.` });
});

// Phase 2: Live Data Relay
// This endpoint pings your maisonrx.life backend to get the real-time status
app.get('/api/market-data', async (req, res) => {
    try {
        // Temporary Mocking of Institutional Feeds
        // In a real production environment, you would connect to Bookmap, TradeOvate, or CBOE endpoints here.

        const generateBias = () => Math.random() > 0.5 ? "BULLISH" : "BEARISH";

        // 1. GEX Profile
        let gexBias = generateBias();
        let gexData = {
            zeroGammaLevel: gexBias === "BULLISH" ? 535.50 : 542.10,
            regime: gexBias === "BULLISH" ? "POSITIVE GAMMA" : "NEGATIVE GAMMA",
            desc: gexBias === "BULLISH" ? "SPY pinned above Zero-Gamma. Low volatility expected." : "SPY below Zero-Gamma. High volatility trend mode active."
        };

        // 2. DIX & Dark Pools
        let dixBias = generateBias();
        let dixData = {
            dixScore: dixBias === "BULLISH" ? 48.2 : 39.5,
            darkPoolMagnet: dixBias === "BULLISH" ? 532.00 : 545.00,
            desc: dixBias === "BULLISH" ? "Massive Dark Pool buying detected at support." : "Institutions unloading heavily into lit markets."
        };

        // 3. Limit Order Heatmaps
        let heatmapBias = generateBias();
        let heatmapData = {
            magnetLevel: heatmapBias === "BULLISH" ? 541.00 : 530.00,
            liquidity: heatmapBias === "BULLISH" ? "$1.2B BUY WALL" : "$2.1B SELL WALL",
            desc: heatmapBias === "BULLISH" ? "Algorithms sweeping towards upside liquidity." : "Algorithms sweeping downwards to execute limit orders."
        };

        // 4. VIX Term Structure
        let vixTermBias = generateBias();
        let vixTermData = {
            vix1d: vixTermBias === "BULLISH" ? 18.5 : 12.1,
            vix9d: vixTermBias === "BULLISH" ? 15.2 : 13.5,
            state: vixTermBias === "BULLISH" ? "BACKWARDATION" : "CONTANGO",
            desc: vixTermBias === "BULLISH" ? "VIX1D spiked above VIX9D. Short-term panic subsiding. Rally expected." : "Normal VIX structure. No immediate reversal edge."
        };

        // 5. NYSE TICK Divergence
        let tickBias = generateBias();
        let tickData = {
            currentTick: tickBias === "BULLISH" ? "+850" : "-950",
            divergence: tickBias === "BULLISH" ? "Bullish Divergence" : "Bearish Trap",
            desc: tickBias === "BULLISH" ? "SPY dropping but TICK surging. Hidden buying." : "SPY pushing highs but 490 stocks selling off. Fake breakout."
        };

        // 6. Vanna & Charm
        let vannaBias = generateBias();
        let vannaData = {
            dealerFlow: vannaBias === "BULLISH" ? "Un-hedging Puts (Buying SPY)" : "Un-hedging Calls (Selling SPY)",
            charmEffect: vannaBias === "BULLISH" ? "End-of-day Ramp Expected" : "End-of-day Dump Expected",
            desc: vannaBias === "BULLISH" ? "VIX crush forcing dealers to buy back short puts." : "Time decay destroying call value; dealers selling SPY."
        };

        // 7. Volume Profile (POC)
        let vpBias = generateBias();
        let vpData = {
            pocLevel: vpBias === "BULLISH" ? 535.00 : 542.00,
            valueArea: vpBias === "BULLISH" ? "Accepting Higher Prices" : "Rejecting Higher Prices",
            desc: vpBias === "BULLISH" ? "SPY breaking above POC. Trapped shorts liquidating." : "SPY failed at VAH. Reverting down to POC magnet."
        };

        // 8. Cumulative Delta (Order Flow Imbalance)
        let deltaBias = generateBias();
        let deltaData = {
            cumDelta: deltaBias === "BULLISH" ? "+45K Contracts" : "-62K Contracts",
            divergence: deltaBias === "BULLISH" ? "Aggressive Market Buying" : "Hidden Institutional Selling",
            desc: deltaBias === "BULLISH" ? "Relentless market buying absorbing limit sell orders." : "SPY green, but cumulative delta plunging. Distribution."
        };

        const mergedData = {
            gex_bias: gexBias,
            dix_bias: dixBias,
            heatmap_bias: heatmapBias,
            vix_term_bias: vixTermBias,
            tick_bias: tickBias,
            vanna_bias: vannaBias,
            vp_bias: vpBias,
            delta_bias: deltaBias,
            raw_gex: gexData,
            raw_dix: dixData,
            raw_heatmap: heatmapData,
            raw_vix_term: vixTermData,
            raw_tick: tickData,
            raw_vanna: vannaData,
            raw_vp: vpData,
            raw_delta: deltaData
        };
        
        // Log to Database
        db.run(`INSERT INTO market_snapshots (timestamp, gex_bias, dix_bias, heatmap_bias, vix_term_bias, tick_bias, vanna_bias, vp_bias, delta_bias) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [new Date().toISOString(), gexBias, dixBias, heatmapBias, vixTermBias, tickBias, vannaBias, vpBias, deltaBias],
            (err) => {
                if (err) console.error("Error logging to DB:", err.message);
            }
        );
        
        res.json(mergedData);
    } catch (error) {
        console.error("Error fetching live market data:", error);
        res.status(500).json({ error: "Failed to fetch terminal data" });
    }
});

app.listen(PORT, () => {
    console.log(`B.I.A.S. Automation Engine is running on http://localhost:${PORT}`);
});
