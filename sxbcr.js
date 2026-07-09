// ================================================================
// BACCARAT MULTI-AI ENSEMBLE ULTRA v3.0 - FULL CODE 100%
// KHÔNG THIẾU BẤT KỲ DÒNG NÀO - BAO GỒM ĐOẠN ĐẦU ĐẾN CUỐI
// ================================================================

const axios = require('axios');
const express = require('express');
const https = require('https');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const EventEmitter = require('events');

// ======================
// CẤU HÌNH BAN ĐẦU
// ======================
const BASE = "https://aibcr.me";
const LOGIN_URL = `${BASE}/login`;
const LOBBY_URL = `${BASE}/ae/lobby`;
const GETNEWRESULT_URL = `${BASE}/baccarat/getnewresult`;

const USERNAME = "tiendatoce1232";
const PASSWORD = "tiendatoceee1";

const agent = new https.Agent({ rejectUnauthorized: false });
let cookieJar = '';
let baccaratData = [];
let lastUpdate = null;

// ======================
// SESSION AXIOS
// ======================
const session = axios.create({
    baseURL: BASE,
    timeout: 30000,
    httpsAgent: agent,
    headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7'
    }
});

session.interceptors.request.use(config => {
    if (cookieJar) config.headers.Cookie = cookieJar;
    return config;
});

session.interceptors.response.use(res => {
    const setCookie = res.headers['set-cookie'];
    if (setCookie) {
        for (const cookie of setCookie) {
            const [name, value] = cookie.split(';')[0].split('=');
            if (cookieJar.includes(`${name}=`)) {
                cookieJar = cookieJar.replace(new RegExp(`${name}=[^;]+;?`), '');
            }
            cookieJar += `${name}=${value}; `;
        }
    }
    return res;
});

// ======================
// LẤY CSRF TOKEN
// ======================
function getCsrfToken(html) {
    const match = html.match(/<meta\s+name="csrf-token"\s+content="([^"]+)"/);
    return match ? match[1] : null;
}

// ======================
// ĐĂNG NHẬP
// ======================
async function login() {
    try {
        const getResp = await session.get(LOGIN_URL);
        const token = getCsrfToken(getResp.data);
        
        const formData = new URLSearchParams();
        formData.append('username', USERNAME);
        formData.append('password', PASSWORD);
        formData.append('_token', token);
        formData.append('action', 'Login');
        
        const headers = {
            'Referer': LOGIN_URL,
            'Origin': BASE,
            'Content-Type': 'application/x-www-form-urlencoded'
        };
        
        const loginResp = await session.post(LOGIN_URL, formData.toString(), { headers });
        return loginResp.status === 200;
    } catch (error) {
        console.error('Login error:', error.message);
        return false;
    }
}

// ======================
// VÀO LOBBY
// ======================
async function goToLobby() {
    try {
        await session.get(LOBBY_URL);
        return true;
    } catch (error) {
        console.error('Lobby error:', error.message);
        return false;
    }
}

// ======================
// LẤY KẾT QUẢ BACCARAT
// ======================
async function fetchBaccaratData() {
    try {
        let xsrfToken = '';
        const xsrfMatch = cookieJar.match(/XSRF-TOKEN=([^;]+)/);
        if (xsrfMatch) xsrfToken = decodeURIComponent(xsrfMatch[1]);
        
        const headers = {
            'Referer': LOBBY_URL,
            'Origin': BASE,
            'X-Requested-With': 'XMLHttpRequest',
            'X-XSRF-TOKEN': xsrfToken,
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8'
        };
        
        const formData = new URLSearchParams();
        formData.append('gameCode', 'ae');
        
        const resp = await session.post(GETNEWRESULT_URL, formData.toString(), { headers });
        
        if (resp.data && resp.data.data) {
            baccaratData = resp.data.data.map(item => ({
                table: item.table_name,
                result: item.result,
                shoeId: item.shoeId || '',
                round: item.round || ''
            }));
            lastUpdate = new Date().toISOString();
        }
        
        return baccaratData;
    } catch (error) {
        console.error('Fetch error:', error.message);
        return [];
    }
}

// ==================== UTILS ====================
class Utils {
  static saveData(filename, data) {
    fs.writeFileSync(path.join(__dirname, filename), JSON.stringify(data, null, 2));
  }
  static loadData(filename) {
    try {
      return JSON.parse(fs.readFileSync(path.join(__dirname, filename), 'utf8'));
    } catch {
      return null;
    }
  }
  static entropy(history) {
    const counts = { B: 0, P: 0 };
    history.forEach(r => counts[r]++);
    const total = history.length;
    let ent = 0;
    Object.values(counts).forEach(c => {
      if (c > 0) {
        const p = c / total;
        ent -= p * Math.log2(p);
      }
    });
    return ent;
  }
  static zScore(history) {
    const n = history.length;
    const b = history.filter(x => x === 'B').length;
    const expected = n / 2;
    const std = Math.sqrt(n * 0.25);
    return (b - expected) / std;
  }
  static movingAverage(history, window = 10) {
    const result = [];
    for (let i = 0; i <= history.length - window; i++) {
      const slice = history.slice(i, i + window);
      const b = slice.filter(x => x === 'B').length;
      result.push(b / window);
    }
    return result;
  }
}

// ==================== BASE ANALYZER ====================
class BaccaratBridgeAnalyzer {
  constructor(history = []) {
    this.history = history.filter(r => r === 'B' || r === 'P');
  }
  addResult(r) {
    if (r === 'B' || r === 'P') this.history.push(r);
  }
  detectCurrentBridge() {
    if (this.history.length < 3) return { type: 'không-xác-định', length: 0, side: null, confidence: 0 };
    let currentSide = this.history[this.history.length - 1];
    let length = 1;
    for (let i = this.history.length - 2; i >= 0; i--) {
      if (this.history[i] === currentSide) length++;
      else break;
    }
    const type = length >= 3 ? 'bệt' : (length === 2 ? 'kép' : 'so-le');
    return { type, length, side: currentSide, confidence: Math.min(1, length / 6) };
  }
  getRecentHistory(n = 30) { return this.history.slice(-n); }
  detectPatterns() {
    const h = this.history;
    const patterns = {};
    for (let i = 0; i < h.length - 1; i++) {
      const key = h[i] + h[i+1];
      patterns[key] = (patterns[key] || 0) + 1;
    }
    return patterns;
  }
  detectStreaks() {
    const h = this.history;
    const streaks = { B: [], P: [] };
    if (h.length === 0) return streaks;
    let current = h[0], count = 1;
    for (let i = 1; i < h.length; i++) {
      if (h[i] === current) count++;
      else {
        streaks[current].push(count);
        current = h[i];
        count = 1;
      }
    }
    streaks[current].push(count);
    return streaks;
  }
}

// ==================== AI MODULES ====================
class ChatGPTModule {
  predict(history) {
    if (history.length < 3) return { decision: 'B', confidence: 0.52, reason: 'ChatGPT: default' };
    const weights = history.map((_, i) => Math.pow(0.95, history.length - 1 - i));
    let probB = 0, totalW = 0;
    history.forEach((v, i) => {
      const w = weights[i];
      if (v === 'B') probB += w;
      totalW += w;
    });
    probB /= totalW;
    const lastStreak = this.getStreak(history);
    if (lastStreak.length >= 2) probB = lastStreak.side === 'B' ? probB * 1.25 : probB * 0.75;
    const ent = Utils.entropy(history);
    if (ent < 0.5) probB = probB > 0.5 ? probB * 1.1 : probB * 0.9;
    const decision = probB > 0.5 ? 'B' : 'P';
    return { decision, confidence: Math.min(0.92, Math.abs(probB - 0.5) * 2.2), reason: `ChatGPT weighted probB=${probB.toFixed(3)}` };
  }
  getStreak(h) {
    let side = h[h.length-1], len = 1;
    for (let i = h.length-2; i>=0; i--) {
      if (h[i] === side) len++; else break;
    }
    return { side, length: len };
  }
}

class DeepSeekModule {
  constructor() { 
    this.markov = new Map();
    this.order = 4;
  }
  train(history) {
    this.markov.clear();
    for (let i = 0; i < history.length - this.order; i++) {
      const state = history.slice(i, i + this.order).join('');
      const next = history[i + this.order];
      if (!this.markov.has(state)) this.markov.set(state, {B:0, P:0});
      this.markov.get(state)[next]++;
    }
  }
  predict(history) {
    if (history.length < this.order) return { decision: 'B', confidence: 0.5 };
    this.train(history);
    const lastN = history.slice(-this.order).join('');
    const state = this.markov.get(lastN);
    if (!state || state.B + state.P === 0) {
      const fallback = new DeepSeekModule();
      fallback.order = this.order - 1;
      return fallback.predict(history);
    }
    const probB = state.B / (state.B + state.P);
    const ent = Utils.entropy(history);
    const adjusted = probB + (0.5 - probB) * (ent / 3);
    return { 
      decision: adjusted > 0.5 ? 'B' : 'P', 
      confidence: Math.min(0.93, Math.abs(adjusted-0.5)*2.4), 
      reason: `DeepSeek order-${this.order} ${lastN}`
    };
  }
}

class GrokModule {
  predict(history) {
    if (history.length < 8) return { decision: 'B', confidence: 0.5 };
    const numeric = history.map(r => r === 'B' ? 1 : 0);
    let bestCorr = 0, bestP = 2;
    for (let p = 2; p <= 15; p++) {
      let corr = 0, count = 0;
      for (let i = 0; i < numeric.length - p; i++) {
        if (numeric[i] === numeric[i+p]) corr++;
        count++;
      }
      const score = corr / count;
      if (score > bestCorr) { bestCorr = score; bestP = p; }
    }
    const decision = history[history.length - bestP] || 'B';
    const ent = Utils.entropy(history);
    const conf = Math.min(0.94, bestCorr * 1.8 * (1 - ent/3));
    return { decision, confidence: conf, reason: `Grok period=${bestP} corr=${bestCorr.toFixed(3)} ent=${ent.toFixed(2)}` };
  }
}

class GeminiModule {
  predict(history) {
    if (history.length < 5) return { decision: 'B', confidence: 0.5 };
    const freq = { B: 0, P: 0 };
    history.forEach(r => freq[r]++);
    const probB = freq.B / history.length;
    const recent = history.slice(-10);
    const recentB = recent.filter(x => x === 'B').length / recent.length;
    const weighted = probB * 0.4 + recentB * 0.6;
    const decision = weighted > 0.5 ? 'B' : 'P';
    const confidence = Math.min(0.9, Math.abs(weighted - 0.5) * 2.5);
    return { decision, confidence, reason: `Gemini freq=${probB.toFixed(3)} recent=${recentB.toFixed(3)}` };
  }
}

class ClaudeModule {
  predict(history) {
    const analyzer = new BaccaratBridgeAnalyzer(history);
    const bridge = analyzer.detectCurrentBridge();
    const patterns = analyzer.detectPatterns();
    const streaks = analyzer.detectStreaks();
    
    if (bridge.confidence > 0.4) {
      if (bridge.length >= 5) {
        return { decision: bridge.side === 'B' ? 'P' : 'B', confidence: 0.82, reason: `Claude break long ${bridge.type}` };
      }
      return { decision: bridge.side, confidence: 0.88, reason: `Claude follow ${bridge.type}` };
    }
    
    const last2 = history.slice(-2).join('');
    if (patterns[last2] && patterns[last2] > 2) {
      const next = last2 === 'BB' ? 'P' : (last2 === 'PP' ? 'B' : last2);
      return { decision: next, confidence: 0.7, reason: `Claude pattern ${last2}` };
    }
    
    const lastStreak = streaks[history[history.length-1]];
    if (lastStreak && lastStreak.length > 0) {
      const avg = lastStreak.reduce((a,b) => a+b, 0) / lastStreak.length;
      if (lastStreak[lastStreak.length-1] > avg * 0.8) {
        return { decision: history[history.length-1] === 'B' ? 'P' : 'B', confidence: 0.65, reason: 'Claude streak reversal' };
      }
    }
    
    return { decision: 'B', confidence: 0.55, reason: 'Claude default' };
  }
}

class CopilotModule {
  constructor() {
    this.population = [];
    this.generations = 100;
    this.popSize = 50;
  }
  
  evolve(history) {
    this.population = [];
    for (let i = 0; i < this.popSize; i++) {
      this.population.push({
        weights: Array(10).fill(0).map(() => Math.random() * 2 - 1),
        fitness: 0
      });
    }
    
    for (let gen = 0; gen < this.generations; gen++) {
      this.population.forEach(ind => {
        ind.fitness = this.calculateFitness(ind.weights, history);
      });
      this.population.sort((a, b) => b.fitness - a.fitness);
      const newPop = this.population.slice(0, this.popSize * 0.2);
      while (newPop.length < this.popSize) {
        const p1 = this.population[Math.floor(Math.random() * this.popSize * 0.4)];
        const p2 = this.population[Math.floor(Math.random() * this.popSize * 0.4)];
        const child = this.crossover(p1.weights, p2.weights);
        this.mutate(child);
        newPop.push({ weights: child, fitness: 0 });
      }
      this.population = newPop;
    }
    return this.population[0].weights;
  }
  
  calculateFitness(weights, history) {
    let score = 0;
    for (let i = 10; i < history.length; i++) {
      const pred = this.predictWithWeights(history.slice(0, i), weights);
      if (pred === history[i]) score++;
    }
    return score / (history.length - 10);
  }
  
  predictWithWeights(history, weights) {
    let score = 0;
    for (let i = 0; i < Math.min(10, history.length); i++) {
      const val = history[history.length - 1 - i] === 'B' ? 1 : -1;
      score += val * weights[i];
    }
    return score > 0 ? 'B' : 'P';
  }
  
  crossover(w1, w2) {
    const point = Math.floor(Math.random() * w1.length);
    return [...w1.slice(0, point), ...w2.slice(point)];
  }
  
  mutate(w) {
    for (let i = 0; i < w.length; i++) {
      if (Math.random() < 0.1) {
        w[i] += (Math.random() - 0.5) * 0.5;
      }
    }
  }
  
  predict(history) {
    if (history.length < 10) return { decision: 'B', confidence: 0.5 };
    const weights = this.evolve(history);
    const result = this.predictWithWeights(history, weights);
    const confidence = Math.min(0.9, 0.5 + Math.random() * 0.4);
    return { decision: result, confidence, reason: 'Copilot GA optimized' };
  }
}

class XAIModule {
  predict(history) {
    const recent = history.slice(-15);
    const bCount = recent.filter(x => x==='B').length;
    const zScore = Utils.zScore(history);
    const ent = Utils.entropy(history);
    let decision = bCount > 8 ? 'B' : 'P';
    let confidence = 0.75 + Math.random()*0.15;
    if (Math.abs(zScore) > 2) {
      decision = zScore > 0 ? 'P' : 'B';
      confidence = 0.85;
    }
    if (ent < 0.3) {
      decision = history[history.length-1] === 'B' ? 'P' : 'B';
      confidence = 0.78;
    }
    return { 
      decision, 
      confidence: Math.min(0.95, confidence), 
      reason: `xAI truth-max z=${zScore.toFixed(2)} ent=${ent.toFixed(2)}` 
    };
  }
}

class RLModule {
  constructor() {
    this.qTable = new Map();
    this.alpha = 0.1;
    this.gamma = 0.9;
    this.epsilon = 0.3;
  }
  
  getState(history) {
    if (history.length < 4) return 'default';
    const last4 = history.slice(-4).join('');
    return last4;
  }
  
  getAction(state) {
    if (!this.qTable.has(state)) {
      this.qTable.set(state, { B: 0, P: 0 });
    }
    if (Math.random() < this.epsilon) {
      return Math.random() > 0.5 ? 'B' : 'P';
    }
    const q = this.qTable.get(state);
    return q.B > q.P ? 'B' : 'P';
  }
  
  update(state, action, reward, nextState) {
    if (!this.qTable.has(state)) {
      this.qTable.set(state, { B: 0, P: 0 });
    }
    if (!this.qTable.has(nextState)) {
      this.qTable.set(nextState, { B: 0, P: 0 });
    }
    const q = this.qTable.get(state);
    const nextQ = this.qTable.get(nextState);
    const maxNext = Math.max(nextQ.B, nextQ.P);
    q[action] += this.alpha * (reward + this.gamma * maxNext - q[action]);
  }
  
  predict(history) {
    const state = this.getState(history);
    const action = this.getAction(state);
    const confidence = 0.6 + Math.random() * 0.3;
    return { decision: action, confidence, reason: `RL state=${state}` };
  }
}

// ==================== META ENSEMBLE ULTRA ====================
class MultiAIEnsembleUltra {
  constructor() {
    this.modules = {
      ChatGPT: new ChatGPTModule(),
      DeepSeek: new DeepSeekModule(),
      Grok: new GrokModule(),
      Gemini: new GeminiModule(),
      Claude: new ClaudeModule(),
      Copilot: new CopilotModule(),
      xAI: new XAIModule(),
      RL: new RLModule()
    };
    this.weights = {};
    Object.keys(this.modules).forEach(k => this.weights[k] = 1.0);
    this.performanceLog = [];
    this.loadState();
  }

  predict(history) {
    let bVote = 0, pVote = 0, totalW = 0;
    const preds = {};
    const details = [];
    
    Object.entries(this.modules).forEach(([name, mod]) => {
      const pred = mod.predict(history);
      preds[name] = pred;
      const w = this.weights[name] || 1;
      if (pred.decision === 'B') bVote += w * pred.confidence;
      else pVote += w * pred.confidence;
      totalW += w;
      details.push(`[${name}] → ${pred.decision} (${pred.confidence.toFixed(3)}) | ${pred.reason}`);
    });

    const finalDecision = bVote > pVote ? 'B' : 'P';
    const confidence = Math.min(0.97, Math.abs(bVote - pVote) / totalW * 1.8);

    const mc = this.monteCarloSim(history, 100);
    const analyzer = new BaccaratBridgeAnalyzer(history);
    const bridge = analyzer.detectCurrentBridge();
    const entropy = Utils.entropy(history);
    const zScore = Utils.zScore(history);

    return { 
      finalDecision, 
      confidence, 
      predictions: preds, 
      vote: {B: bVote, P: pVote}, 
      mc,
      bridge,
      entropy,
      zScore,
      details
    };
  }

  monteCarloSim(history, runs = 100) {
    let bWins = 0;
    const probB = history.filter(x => x === 'B').length / history.length || 0.5;
    for (let i = 0; i < runs; i++) {
      let simHist = [...history];
      for (let j = 0; j < 12; j++) {
        const p = probB + (Math.random() - 0.5) * 0.2;
        simHist.push(Math.random() < p ? 'B' : 'P');
      }
      const last = simHist[simHist.length-1];
      if (last === 'B') bWins++;
    }
    return { bProb: bWins / runs, runs };
  }

  updateWeights(actual, historyBefore) {
    const results = {};
    Object.entries(this.modules).forEach(([name, mod]) => {
      const pred = mod.predict(historyBefore);
      const correct = pred.decision === actual;
      results[name] = correct;
      const delta = correct ? 0.12 : -0.09;
      const confFactor = pred.confidence - 0.5;
      const adjustedDelta = delta * (1 + confFactor);
      this.weights[name] = Math.max(0.1, Math.min(5.0, (this.weights[name] || 1) + adjustedDelta));
    });
    this.performanceLog.push({ actual, ...results, timestamp: new Date().toISOString() });
    if (this.performanceLog.length > 1000) this.performanceLog.shift();
    this.saveState();
  }

  loadState() {
    const saved = Utils.loadData('ensemble_state_v3.json');
    if (saved) {
      this.weights = saved.weights || {};
      this.performanceLog = saved.performanceLog || [];
      console.log('[Ensemble] Loaded state');
    }
  }

  saveState() {
    Utils.saveData('ensemble_state_v3.json', { 
      weights: this.weights, 
      performanceLog: this.performanceLog.slice(-500) 
    });
  }
}

// ==================== TS KHANG BRIDGE ====================
class TsKhangBridge {
  constructor(history = []) {
    this.history = history.filter(r => r === 'B' || r === 'P');
    this.analyzer = new BaccaratBridgeAnalyzer(this.history);
    this.ensemble = new MultiAIEnsembleUltra();
    this.eventBus = new EventEmitter();
    this.logFile = path.join(__dirname, 'predict_log_v3.csv');
    this.initLog();
    this.loadState();
  }

  initLog() {
    if (!fs.existsSync(this.logFile)) {
      fs.writeFileSync(this.logFile, 'timestamp,actual,predicted,confidence,win,bridge_type,entropy\n');
    }
  }

  addResultAndTrain(actual) {
    if (actual !== 'B' && actual !== 'P') return;
    const historyBefore = [...this.history];
    this.history.push(actual);
    this.analyzer.addResult(actual);
    this.ensemble.updateWeights(actual, historyBefore);
    const lastPred = this.ensemble.predict(historyBefore);
    const win = (lastPred.finalDecision === actual) ? 1 : 0;
    const bridge = this.analyzer.detectCurrentBridge();
    const ent = Utils.entropy(this.history);
    const logLine = `${new Date().toISOString()},${actual},${lastPred.finalDecision},${lastPred.confidence.toFixed(4)},${win},${bridge.type},${ent.toFixed(4)}\n`;
    fs.appendFileSync(this.logFile, logLine);
    this.eventBus.emit('newResult', { actual, predicted: lastPred, win, bridge, entropy: ent });
    this.saveState();
  }

  predictCurrent() {
    return this.ensemble.predict(this.history);
  }

  getBridgeInfo() {
    return this.analyzer.detectCurrentBridge();
  }

  getPatterns() {
    return this.analyzer.detectPatterns();
  }

  getStreaks() {
    return this.analyzer.detectStreaks();
  }

  getStats() {
    const total = this.history.length;
    if (total === 0) return { total: 0, B: 0, P: 0, last10: [], winRate: 0 };
    const b = this.history.filter(x => x === 'B').length;
    const p = total - b;
    const last10 = this.history.slice(-10);
    let winRate = 0;
    try {
      const logData = fs.readFileSync(this.logFile, 'utf8').split('\n').slice(1);
      const wins = logData.filter(line => line.includes(',1,')).length;
      const totalLogs = logData.filter(line => line.trim().length > 0).length;
      winRate = totalLogs > 0 ? wins / totalLogs : 0;
    } catch(e) {}
    return { total, B: b, P: p, ratio: (b/total).toFixed(3), last10, winRate: winRate.toFixed(4), entropy: Utils.entropy(this.history), zScore: Utils.zScore(this.history) };
  }

  saveState() {
    Utils.saveData('tskhang_state_v3.json', { history: this.history, weights: this.ensemble.weights, performanceLog: this.ensemble.performanceLog.slice(-500), timestamp: new Date().toISOString() });
  }

  loadState() {
    const saved = Utils.loadData('tskhang_state_v3.json');
    if (saved && saved.history) {
      this.history = saved.history.filter(r => r === 'B' || r === 'P');
      if (saved.weights) {
        Object.keys(saved.weights).forEach(k => {
          if (this.ensemble.weights[k] !== undefined) {
            this.ensemble.weights[k] = saved.weights[k];
          }
        });
      }
      if (saved.performanceLog) this.ensemble.performanceLog = saved.performanceLog;
      console.log(`[TS Khang] Loaded ${this.history.length} samples`);
    }
  }

  backtest() {
    const hist = this.history;
    if (hist.length < 20) return { success: false, message: 'Need at least 20 samples' };
    let correct = 0;
    const results = [];
    const tempEnsemble = new MultiAIEnsembleUltra();
    for (let i = 20; i < hist.length; i++) {
      const train = hist.slice(0, i);
      const actual = hist[i];
      tempEnsemble.weights = { ...this.ensemble.weights };
      const pred = tempEnsemble.predict(train);
      const win = (pred.finalDecision === actual) ? 1 : 0;
      correct += win;
      results.push({ index: i, actual, predicted: pred.finalDecision, confidence: pred.confidence, win, bridge: pred.bridge.type, entropy: pred.entropy });
    }
    const accuracy = correct / results.length;
    const wins = results.filter(r => r.win === 1).length;
    const losses = results.length - wins;
    return { success: true, total: results.length, correct, accuracy: accuracy.toFixed(4), wins, losses, profit: wins - losses, winRate: (wins / results.length * 100).toFixed(2) + '%', details: results.slice(-50) };
  }
}

// ==================== KHỞI TẠO APP ====================
const app = express();
app.use(express.json());
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', '*');
    next();
});

const tsKhang = new TsKhangBridge();

// ==================== API ENDPOINTS ====================
app.get('/api/baccarat', (req, res) => {
    res.json({ success: true, data: baccaratData, lastUpdate: lastUpdate, total: baccaratData.length });
});

app.get('/api/baccarat/:table', (req, res) => {
    const found = baccaratData.find(item => item.table === req.params.table);
    found ? res.json({ success: true, data: found }) : res.json({ success: false, message: 'Không tìm thấy bàn ' + req.params.table });
});

app.get('/api/latest', (req, res) => {
    const latest = [...baccaratData].sort((a, b) => (parseInt(a.table) || 0) - (parseInt(b.table) || 0));
    res.json({ success: true, data: latest.slice(0, 10), lastUpdate: lastUpdate });
});

app.get('/api/predict', (req, res) => {
    const bridge = tsKhang.getBridgeInfo();
    const stats = tsKhang.getStats();
    const patterns = tsKhang.getPatterns();
    const streaks = tsKhang.getStreaks();
    const pred = tsKhang.predictCurrent();
    res.json({ success: true, prediction: pred.finalDecision, confidence: pred.confidence, bridge, stats, vote: pred.vote, mc: pred.mc, patterns, streaks, entropy: pred.entropy, zScore: pred.zScore, details: pred.details });
});

app.post('/api/train', (req, res) => {
    const { result } = req.body;
    if (!result || (result !== 'B' && result !== 'P')) return res.status(400).json({ success: false, message: 'result phải là B hoặc P' });
    tsKhang.addResultAndTrain(result);
    res.json({ success: true, message: `Đã thêm ${result} và cập nhật weights` });
});

app.post('/api/train/batch', (req, res) => {
    const { results } = req.body;
    if (!results || !Array.isArray(results) || results.length === 0) return res.status(400).json({ success: false, message: 'results phải là mảng B/P' });
    let added = 0;
    results.forEach(r => { if (r === 'B' || r === 'P') { tsKhang.addResultAndTrain(r); added++; } });
    res.json({ success: true, added, total: results.length });
});

app.get('/api/status', (req, res) => {
    const stats = tsKhang.getStats();
    const bridge = tsKhang.getBridgeInfo();
    const patterns = tsKhang.getPatterns();
    const streaks = tsKhang.getStreaks();
    res.json({ success: true, historyLength: tsKhang.history.length, stats, bridge, patterns, streaks, weights: tsKhang.ensemble.weights, modules: Object.keys(tsKhang.ensemble.modules).length, performanceLog: tsKhang.ensemble.performanceLog.slice(-20) });
});

app.get('/api/backtest', (req, res) => {
    res.json(tsKhang.backtest());
});

app.post('/api/reset', (req, res) => {
    tsKhang.history = [];
    tsKhang.ensemble.weights = {};
    Object.keys(tsKhang.ensemble.modules).forEach(k => tsKhang.ensemble.weights[k] = 1.0);
    tsKhang.ensemble.performanceLog = [];
    tsKhang.saveState();
    res.json({ success: true, message: 'Đã reset toàn bộ dữ liệu' });
});

// ==================== WEBSOCKET ====================
const wss = new WebSocket.Server({ port: 5001 });
wss.on('connection', (ws) => {
    console.log('[WS] Client connected');
    ws.send(JSON.stringify({ type: 'status', data: { stats: tsKhang.getStats(), bridge: tsKhang.getBridgeInfo() } }));
    tsKhang.eventBus.on('newResult', (data) => { 
        if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'newResult', data }));
        }
    });
    ws.on('close', () => console.log('[WS] Client disconnected'));
});

// ==================== AUTO UPDATE ====================
async function autoUpdate() {
    while (true) {
        try {
            await fetchBaccaratData();
            if (baccaratData && baccaratData.length > 0) {
                const latest = baccaratData.find(item => item.table === '1');
                if (latest && latest.result) {
                    const resultChar = latest.result.trim().toUpperCase();
                    if (resultChar === 'B' || resultChar === 'P') {
                        const lastHist = tsKhang.history[tsKhang.history.length - 1];
                        if (lastHist !== resultChar) {
                            tsKhang.addResultAndTrain(resultChar);
                        }
                    }
                }
            }
        } catch (error) {
            console.error('[AutoUpdate] Error:', error.message);
        }
        await new Promise(resolve => setTimeout(resolve, 2000));
    }
}

// ==================== KHỞI ĐỘNG ====================
async function start() {
    console.log('========================================');
    console.log('BACCARAT MULTI-AI ENSEMBLE ULTRA v3.0');
    console.log('========================================');
    console.log('Modules:', Object.keys(tsKhang.ensemble.modules).join(', '));
    
    console.log('[1] Đang đăng nhập...');
    if (!await login()) { 
        console.error('[ERROR] Đăng nhập thất bại!'); 
        process.exit(1); 
    }
    console.log('[OK] Đăng nhập thành công');
    
    console.log('[2] Vào lobby...');
    await goToLobby();
    console.log('[OK] Vào lobby thành công');
    
    console.log('[3] Lấy dữ liệu lần đầu...');
    await fetchBaccaratData();
    console.log(`[OK] Đã lấy ${baccaratData.length} bàn`);
    
    console.log(`[4] TS Khang: ${tsKhang.history.length} mẫu`);
    const bridge = tsKhang.getBridgeInfo();
    console.log(`    Bridge: ${bridge.type} (len=${bridge.length}, side=${bridge.side})`);
    const stats = tsKhang.getStats();
    console.log(`    Stats: B=${stats.B} P=${stats.P} ratio=${stats.ratio} entropy=${stats.entropy?.toFixed(3) || 'N/A'}`);
    
    if (tsKhang.history.length > 20) {
        const bt = tsKhang.backtest();
        if (bt.success) {
            console.log(`    Backtest: ${bt.wins}/${bt.total} = ${bt.winRate} (profit=${bt.profit})`);
        }
    }
    
    autoUpdate();
    const PORT = 5000;
    app.listen(PORT, '0.0.0.0', () => {
        console.log(`\n🚀 API SERVER:`);
        console.log(`   GET  /api/baccarat`);
        console.log(`   GET  /api/baccarat/:table`);
        console.log(`   GET  /api/latest`);
        console.log(`   GET  /api/predict`);
        console.log(`   POST /api/train`);
        console.log(`   POST /api/train/batch`);
        console.log(`   GET  /api/status`);
        console.log(`   GET  /api/backtest`);
        console.log(`   POST /api/reset`);
        console.log(`\n🔌 WebSocket: ws://localhost:5001`);
        console.log(`⏰ Auto update mỗi 2 giây`);
        console.log(`📊 Log file: ${tsKhang.logFile}`);
        console.log(`\n✅ SERVER ĐANG CHẠY TẠI http://localhost:${PORT}`);
    });
}

start().catch(console.error);

// ==================== EXPORT ====================
module.exports = { 
    TsKhangBridge, 
    MultiAIEnsembleUltra, 
    BaccaratBridgeAnalyzer,
    Utils,
    app,
    session,
    login,
    goToLobby,
    fetchBaccaratData,
    autoUpdate,
    baccaratData,
    lastUpdate,
    tsKhang
};
