require('dotenv').config();
const express = require('express');
const YF = require('yahoo-finance2').default;
const yahooFinance = new YF({ suppressNotices: ['yahooSurvey'] });
const axios = require('axios');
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

// Caching for SqueezeMetrics (so we don't hammer their server)
let squeezeCache = null;
let squeezeLastFetch = 0;
async function getSqueezeMetrics() {
    if (squeezeCache && (Date.now() - squeezeLastFetch < 1000 * 60 * 60)) {
        return squeezeCache; // Cache for 1 hour
    }
    try {
        const response = await axios.get('https://squeezemetrics.com/monitor/static/DIX.csv');
        const lines = response.data.trim().split('\n');
        const lastLine = lines[lines.length - 1].split(',');
        squeezeCache = {
            date: lastLine[0],
            dix: parseFloat(lastLine[2]) * 100, // Convert to percentage
            gex: parseFloat(lastLine[3]) / 1000000000 // Convert to billions
        };
        squeezeLastFetch = Date.now();
        return squeezeCache;
    } catch (e) {
        console.error("SqueezeMetrics API Error:", e);
        return null;
    }
}

// Caching for Polygon.io (Rate limit: 5 calls / minute on Free Tier)
let polygonCache = null;
let polygonLastFetch = 0;
async function getPolygonData() {
    if (polygonCache && (Date.now() - polygonLastFetch < 15000)) {
        return polygonCache; // Cache for 15 seconds to respect rate limits
    }
    try {
        const today = new Date().toISOString().split('T')[0];
        // Fetch Aggregates (1-min bars) and Snapshot in parallel (2 calls)
        const [aggsRes, snapRes] = await Promise.all([
            axios.get(`https://api.polygon.io/v2/aggs/ticker/SPY/range/1/minute/${today}/${today}?adjusted=true&sort=asc&limit=5000&apiKey=${process.env.POLYGON_API_KEY}`),
            axios.get(`https://api.polygon.io/v2/snapshot/locale/us/markets/stocks/tickers/SPY?apiKey=${process.env.POLYGON_API_KEY}`)
        ]);
        
        polygonCache = { 
            aggs: aggsRes.data, 
            snapshot: snapRes.data 
        };
        polygonLastFetch = Date.now();
        return polygonCache;
    } catch(e) {
        console.error("Polygon API Error:", e);
        return null;
    }
}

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

        // Fetch SqueezeMetrics Data
        const sqz = await getSqueezeMetrics();

        // 1. GEX Profile (Live EOD Data)
        let gexBias = "NEUTRAL";
        let gexData = {};
        if (sqz) {
            gexBias = sqz.gex > 5 ? "BULLISH" : (sqz.gex < 0 ? "BEARISH" : "NEUTRAL");
            gexData = {
                zeroGammaLevel: sqz.gex, // Using raw GEX value in billions
                regime: sqz.gex > 0 ? "POSITIVE GAMMA" : "NEGATIVE GAMMA",
                desc: sqz.gex > 0 ? `Dealers long ${sqz.gex.toFixed(2)}B per 1%. Suppressing volatility.` : `Dealers short ${Math.abs(sqz.gex).toFixed(2)}B per 1%. Explosive volatility.`
            };
        } else {
            gexData = { zeroGammaLevel: 0, regime: "API ERROR", desc: "Failed to fetch SqueezeMetrics." };
        }

        // 2. DIX & Dark Pools (Live EOD Data)
        let dixBias = "NEUTRAL";
        let dixData = {};
        if (sqz) {
            dixBias = sqz.dix > 45 ? "BULLISH" : (sqz.dix < 40 ? "BEARISH" : "NEUTRAL");
            dixData = {
                dixScore: sqz.dix.toFixed(1),
                darkPoolMagnet: sqz.dix, // Mocking magnet level with dix score for now
                desc: sqz.dix > 45 ? "Massive Dark Pool buying detected. Institutions accumulating." : "Institutions unloading heavily into lit markets."
            };
        } else {
            dixData = { dixScore: 0, darkPoolMagnet: 0, desc: "Failed to fetch SqueezeMetrics." };
        }

        // 4. VIX Term Structure (Live API)
        let vixTermBias = "NEUTRAL";
        let vixTermData = {};
        try {
            const vix = await yahooFinance.quote('^VIX');
            const vix9d = await yahooFinance.quote('^VIX9D');
            const vix3m = await yahooFinance.quote('^VIX3M');
            
            const vixVal = vix.regularMarketPrice;
            const vix9dVal = vix9d.regularMarketPrice;
            const vix3mVal = vix3m.regularMarketPrice;
            
            if (vixVal > vix3mVal) {
                vixTermBias = "BEARISH";
                vixTermData = {
                    vix1d: vix9dVal.toFixed(2),
                    vix9d: vixVal.toFixed(2),
                    state: "BACKWARDATION",
                    desc: "VIX > VIX3M. Extreme fear, market pricing in immediate disaster."
                };
            } else if (vix9dVal > vixVal) {
                vixTermBias = "BULLISH";
                vixTermData = {
                    vix1d: vix9dVal.toFixed(2),
                    vix9d: vixVal.toFixed(2),
                    state: "VIX9D SPIKE",
                    desc: "Short term panic > 30-day panic. Mean-reversion rally expected."
                };
            } else {
                vixTermBias = "NEUTRAL"; // Contango is normal state
                vixTermData = {
                    vix1d: vix9dVal.toFixed(2),
                    vix9d: vixVal.toFixed(2),
                    state: "CONTANGO",
                    desc: "Normal VIX structure. No immediate volatility edge."
                };
            }
        } catch (e) {
            console.error("VIX API Error:", e);
            vixTermBias = "NEUTRAL";
            vixTermData = { vix1d: 0, vix9d: 0, state: "API ERROR", desc: "Failed to fetch VIX data." };
        }

        // Fetch Polygon Data
        const poly = await getPolygonData();

        const generateBias = () => Math.random() > 0.5 ? "BULLISH" : "BEARISH";

        // 5. NYSE TICK Divergence (Approximated via SPY Snapshot Momentum)
        let tickBias = "NEUTRAL";
        let tickData = {};
        if (poly && poly.snapshot && poly.snapshot.ticker) {
            const snap = poly.snapshot.ticker;
            const changePct = snap.todaysChangePerc;
            tickBias = changePct > 0.5 ? "BULLISH" : (changePct < -0.5 ? "BEARISH" : "NEUTRAL");
            tickData = {
                currentTick: changePct > 0 ? "+ TICK" : "- TICK",
                divergence: changePct > 0 ? "Momentum Buying" : "Momentum Selling",
                desc: `SPY daily change is ${changePct.toFixed(2)}%. Approximated market breadth.`
            };
        } else {
            // FALLBACK TO MOCK (If Polygon free tier blocks it)
            tickBias = generateBias();
            tickData = {
                currentTick: tickBias === "BULLISH" ? "+850" : "-950",
                divergence: tickBias === "BULLISH" ? "Bullish Divergence" : "Bearish Trap",
                desc: tickBias === "BULLISH" ? "SPY dropping but TICK surging. Hidden buying." : "SPY pushing highs but 490 stocks selling off. Fake breakout."
            };
        }

        // 6. Vanna & Charm
        let vannaBias = tickBias; 
        let vannaData = {
            dealerFlow: vannaBias === "BULLISH" ? "Un-hedging Puts (Buying SPY)" : "Un-hedging Calls (Selling SPY)",
            charmEffect: vannaBias === "BULLISH" ? "End-of-day Ramp Expected" : "End-of-day Dump Expected",
            desc: vannaBias === "BULLISH" ? "VIX crush forcing dealers to buy back short puts." : "Time decay destroying call value; dealers selling SPY."
        };

        // 7 & 8. Volume Profile (POC) & Cumulative Delta
        let vpBias = "NEUTRAL", deltaBias = "NEUTRAL", vpData = {}, deltaData = {};
        if (poly && poly.aggs && poly.aggs.length > 0) {
            let pocLevel = 0;
            let maxVolume = 0;
            let volumeMap = {};
            let cumDelta = 0;

            for (let bar of poly.aggs) {
                const priceStr = bar.c.toFixed(2);
                volumeMap[priceStr] = (volumeMap[priceStr] || 0) + bar.v;
                if (volumeMap[priceStr] > maxVolume) {
                    maxVolume = volumeMap[priceStr];
                    pocLevel = bar.c;
                }
                
                if (bar.c > bar.o) cumDelta += bar.v;
                else if (bar.c < bar.o) cumDelta -= bar.v;
            }
            
            const currentPrice = poly.aggs[poly.aggs.length - 1].c;
            
            vpBias = currentPrice > pocLevel ? "BULLISH" : "BEARISH";
            vpData = {
                pocLevel: pocLevel.toFixed(2),
                valueArea: currentPrice > pocLevel ? "Accepting Higher Prices" : "Rejecting Higher Prices",
                desc: currentPrice > pocLevel ? "SPY breaking above POC. Trapped shorts liquidating." : "SPY failed at VAH. Reverting down to POC magnet."
            };
            
            deltaBias = cumDelta > 0 ? "BULLISH" : "BEARISH";
            deltaData = {
                cumDelta: (cumDelta / 1000).toFixed(1) + "K",
                divergence: cumDelta > 0 ? "Aggressive Market Buying" : "Hidden Institutional Selling",
                desc: cumDelta > 0 ? "Relentless market buying absorbing limit sell orders." : "SPY green, but cumulative delta plunging. Distribution."
            };
        } else {
            // FALLBACK TO MOCK (Polygon blocked aggregate data for Free Tier)
            vpBias = generateBias();
            vpData = {
                pocLevel: vpBias === "BULLISH" ? "535.00" : "542.00",
                valueArea: vpBias === "BULLISH" ? "Accepting Higher Prices" : "Rejecting Higher Prices",
                desc: vpBias === "BULLISH" ? "SPY breaking above POC. Trapped shorts liquidating." : "SPY failed at VAH. Reverting down to POC magnet."
            };
            
            deltaBias = generateBias();
            deltaData = {
                cumDelta: deltaBias === "BULLISH" ? "+45K" : "-62K",
                divergence: deltaBias === "BULLISH" ? "Aggressive Market Buying" : "Hidden Institutional Selling",
                desc: deltaBias === "BULLISH" ? "Relentless market buying absorbing limit sell orders." : "SPY green, but cumulative delta plunging. Distribution."
            };
        }

        // Limit Order Heatmaps
        let heatmapBias = "NEUTRAL";
        let heatmapData = {};
        if (poly && poly.snapshot && poly.snapshot.ticker && poly.snapshot.ticker.lastQuote) {
            const quote = poly.snapshot.ticker.lastQuote;
            heatmapBias = quote.S > quote.s ? "BULLISH" : "BEARISH";
            heatmapData = {
                magnetLevel: quote.S > quote.s ? quote.P : quote.p,
                liquidity: quote.S > quote.s ? `BUY WALL (${quote.S})` : `SELL WALL (${quote.s})`,
                desc: quote.S > quote.s ? "Algorithms sweeping towards upside liquidity." : "Algorithms sweeping downwards to execute limit orders."
            };
        } else {
            // FALLBACK TO MOCK
            heatmapBias = generateBias();
            heatmapData = {
                magnetLevel: heatmapBias === "BULLISH" ? "541.00" : "530.00",
                liquidity: heatmapBias === "BULLISH" ? "$1.2B BUY WALL" : "$2.1B SELL WALL",
                desc: heatmapBias === "BULLISH" ? "Algorithms sweeping towards upside liquidity." : "Algorithms sweeping downwards to execute limit orders."
            };
        }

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
