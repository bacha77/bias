document.addEventListener('DOMContentLoaded', () => {
    
    const trafficLight = document.getElementById('master-light');
    const statusText = document.getElementById('light-status-text');
    const checklistItems = document.querySelectorAll('#strategy-checklist li');
    const logsContainer = document.getElementById('logs');
    const simulateBtn = document.getElementById('test-simulate-btn');

    function logMessage(msg, type = "INFO") {
        const time = new Date().toLocaleTimeString();
        const color = type === "EXECUTE" ? "#ff3333" : (type === "CONFLUENT" ? "#66fcf1" : "#fff");
        logsContainer.innerHTML += `<div><span class="log-time">[${time}]</span> <span style="color:${color}">${msg}</span></div>`;
        logsContainer.scrollTop = logsContainer.scrollHeight;
    }

    // Sound alert (Web Audio API)
    function playAlertSound() {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const oscillator = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        
        oscillator.type = 'square';
        oscillator.frequency.setValueAtTime(440, audioCtx.currentTime); // 440 Hz
        oscillator.frequency.exponentialRampToValueAtTime(880, audioCtx.currentTime + 0.1);
        
        gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
        gainNode.gain.linearRampToValueAtTime(0.5, audioCtx.currentTime + 0.05);
        gainNode.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.5);
        
        oscillator.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        oscillator.start();
        oscillator.stop(audioCtx.currentTime + 0.5);
    }

    let isExecuting = false;

    async function checkConfluence() {
        if (isExecuting) return; 

        try {
            logMessage("Polling live data from Terminal...", "INFO");
            const response = await fetch('/api/market-data');
            const data = await response.json();
            
            logMessage("Evaluating directional confluence...");

            let bullishCount = 0;
            let bearishCount = 0;
            let totalChecks = 8;
            let requiredConfluence = 6;

            // Helper for evaluating indicators
            function evaluateIndicator(id, bias) {
                const checkEl = document.querySelector(`li[data-check="${id}"]`);
                const hudEl = document.getElementById(`hud-${id}`);
                if (!checkEl || !hudEl) return;
                
                hudEl.innerText = `[${bias}]`;
                if (bias === "BULLISH") { checkEl.classList.add('checked'); bullishCount++; }
                else if (bias === "BEARISH") { checkEl.classList.add('checked'); bearishCount++; }
                else { checkEl.classList.remove('checked'); }
            }

            evaluateIndicator("gex", data.gex_bias);
            evaluateIndicator("dix", data.dix_bias);
            evaluateIndicator("heatmap", data.heatmap_bias);
            evaluateIndicator("vix", data.vix_term_bias);
            evaluateIndicator("tick", data.tick_bias);
            evaluateIndicator("vanna", data.vanna_bias);
            evaluateIndicator("vp", data.vp_bias);
            evaluateIndicator("delta", data.delta_bias);

            // Final Assessment
            if (bullishCount >= requiredConfluence) {
                logMessage(`BULLISH CONFLUENCE ACHIEVED! (${bullishCount}/${totalChecks})`, "CONFLUENT");
                isExecuting = true;
                triggerExecution("CALL");
            } else if (bearishCount >= requiredConfluence) {
                logMessage(`BEARISH CONFLUENCE ACHIEVED! (${bearishCount}/${totalChecks})`, "CONFLUENT");
                isExecuting = true;
                triggerExecution("PUT");
            } else {
                logMessage(`Confluence not met. (Bullish: ${bullishCount}/${totalChecks}, Bearish: ${bearishCount}/${totalChecks})`);
            }
            
            // Populate SPY Movers Dashboard
            updateSpyMoversCards(data);

        } catch (error) {
            logMessage("Error polling data: " + error.message, "EXECUTE");
        }
    }

    // Phase 2: The Polling Loop (Runs every 5 seconds)
    let scanInterval;
    
    function startEngine() {
        logMessage("B.I.A.S. Core Engine Online. Starting Live Polling.");
        scanInterval = setInterval(checkConfluence, 5000);
    }
    
    // Start automatically
    startEngine();

    function triggerExecution(tradeType) {
        logMessage(`ALL SYSTEMS CONFLUENT. FIRING EXECUTION WEBHOOK.`, "CONFLUENT");
        
        // Change UI State
        trafficLight.className = 'traffic-light active-red'; // keep it red for now
        statusText.innerText = `🚨 ALL SYSTEMS CONFLUENT: BUY 0DTE SPY ${tradeType}S NOW 🚨`;
        statusText.className = "status-confluent-red";
        
        playAlertSound();
        
        // Simulate sending trade order to backend
        logMessage(`Sending Market Buy order for 0DTE SPY ${tradeType}S...`, "EXECUTE");
        
        // Get Webhook URL from UI
        const webhookUrl = document.getElementById('webhook-url').value;
        
        fetch('/api/execute-trade', { 
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ 
                tradeType: tradeType,
                webhookUrl: webhookUrl 
            })
        })
            .then(res => res.json())
            .then(data => {
                logMessage(`Broker Response: ${data.message}`, "EXECUTE");
            })
            .catch(err => {
                logMessage("Broker Execution Simulated (No API Connected).", "INFO");
            });

        // Reset after 8 seconds
        setTimeout(() => {
            resetSystem();
        }, 8000);
    }

    function resetSystem() {
        checklistItems.forEach(item => item.classList.remove('checked'));
        trafficLight.className = 'traffic-light';
        statusText.innerText = "SYSTEM STANDBY. WAITING FOR CONFLUENCE.";
        statusText.className = "";
        logMessage("Trade executed. System returning to standby scanning mode.");
    }

    simulateBtn.addEventListener('click', () => {
        logMessage("Initiating manual system check override...");
        checkConfluence();
    });
    
    function updateSpyMoversCards(data) {
        // Helper to set styling
        function setCardState(id, bias, val, desc) {
            const card = document.getElementById(`card-${id}`);
            const valEl = document.getElementById(`val-${id}`);
            const descEl = document.getElementById(`desc-${id}`);
            
            if(!card) return;
            
            valEl.innerText = val;
            descEl.innerText = desc;
            
            card.className = "spy-card"; // reset
            valEl.className = "spy-card-value"; // reset
            
            if(bias === "BULLISH") {
                card.classList.add("border-bullish");
                valEl.classList.add("text-bullish");
            } else if (bias === "BEARISH") {
                card.classList.add("border-bearish");
                valEl.classList.add("text-bearish");
            } else {
                valEl.classList.add("text-neutral");
            }
        }

        // 1. GEX
        if(data.raw_gex) {
            setCardState('gex', data.gex_bias, data.raw_gex.zeroGammaLevel.toFixed(2), data.raw_gex.desc);
        }

        // 2. DIX
        if(data.raw_dix) {
            setCardState('dix', data.dix_bias, data.raw_dix.darkPoolMagnet.toFixed(2), data.raw_dix.desc);
        }

        // 3. Heatmap
        if(data.raw_heatmap) {
            setCardState('heatmap', data.heatmap_bias, data.raw_heatmap.magnetLevel.toFixed(2), data.raw_heatmap.desc);
        }

        // 4. VIX Term
        if(data.raw_vix_term) {
            setCardState('vix', data.vix_term_bias, data.raw_vix_term.state, data.raw_vix_term.desc);
        }
        
        // 5. TICK
        if(data.raw_tick) {
            setCardState('tick', data.tick_bias, data.raw_tick.currentTick, data.raw_tick.desc);
        }

        // 6. Vanna & Charm
        if (data.raw_vanna) {
            setCardState('vanna', data.vanna_bias, data.raw_vanna.dealerFlow, data.raw_vanna.desc);
        }
        
        // 7. Volume Profile
        if (data.raw_vp) {
            setCardState('vp', data.vp_bias, "POC: " + data.raw_vp.pocLevel, data.raw_vp.desc);
        }
        
        // 8. Cumulative Delta
        if (data.raw_delta) {
            setCardState('delta', data.delta_bias, data.raw_delta.cumDelta, data.raw_delta.desc);
        }
    }

});
