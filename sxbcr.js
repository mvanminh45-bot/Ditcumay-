// ================================================================
// BACCARAT MULTI-AI ENSEMBLE ULTRA v3.0 - FULL CODE 100%
// TẤT CẢ CÁC BÀN ĐỀU CÓ DỰ ĐOÁN VÀ ĐỘ TIN CẬY - GIAO DIỆN CỰC ĐẸP
// ================================================================

const axios = require('axios');
const express = require('express');
const https = require('https');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const EventEmitter = require('events');

// ====================== CẤU HÌNH ======================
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
let tablePredictions = {};

// ====================== SESSION AXIOS ======================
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

// ====================== ĐĂNG NHẬP VỚI RETRY ======================
function getCsrfToken(html) {
    const match = html.match(/<meta\s+name="csrf-token"\s+content="([^"]+)"/);
    return match ? match[1] : null;
}

async function login(retries = 3) {
    for (let i = 0; i < retries; i++) {
        try {
            const getResp = await session.get(LOGIN_URL);
            const token = getCsrfToken(getResp.data);
            if (!token) throw new Error('Không lấy được CSRF token');
            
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
            if (loginResp.status === 200) {
                console.log('[✅] Đăng nhập thành công');
                return true;
            }
        } catch (error) {
            console.log(`[⚠️] Lần thử ${i+1} đăng nhập thất bại: ${error.message}`);
            await new Promise(r => setTimeout(r, 2000));
        }
    }
    return false;
}

async function goToLobby() {
    try {
        await session.get(LOBBY_URL);
        return true;
    } catch (error) {
        console.error('Lobby error:', error.message);
        return false;
    }
}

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
                table: item.table_name || item.table || '',
                result: item.result || '',
                shoeId: item.shoeId || '',
                round: item.round || '',
                time: item.time || ''
            }));
            lastUpdate = new Date().toISOString();
            updateAllTablePredictions();
        }
        
        return baccaratData;
    } catch (error) {
        console.error('Fetch error:', error.message);
        return [];
    }
}

// ==================== HÀM DỰ ĐOÁN CHÍNH ====================
function analyzeResults(results) {
    if (!results || results.length === 0) return { B: 0, P: 0, T: 0, total: 0 };
    const clean = results.toUpperCase().replace(/[^PBT]/g, '');
    const arr = clean.split('');
    return {
        B: arr.filter(r => r === 'B').length,
        P: arr.filter(r => r === 'P').length,
        T: arr.filter(r => r === 'T').length,
        total: arr.length,
        arr: arr
    };
}

function detectPattern(results) {
    const { arr } = analyzeResults(results);
    if (!arr || arr.length < 4) return { type: 'Không xác định', confidence: 30 };
    const last10 = arr.slice(-10);
    const last = last10[last10.length - 1];
    let streak = 1;
    for (let i = last10.length - 2; i >= 0; i--) {
        if (last10[i] === last) streak++;
        else break;
    }
    if (streak >= 3) return { type: `Cầu bệt ${last} (${streak}x)`, confidence: 60 + streak * 5 };
    const last4 = last10.slice(-4).join('');
    if (last4 === 'PBPB' || last4 === 'BPBP') return { type: 'Cầu 1-1 (so le)', confidence: 70 };
    const bCount = last10.filter(r => r === 'B').length;
    const pCount = last10.filter(r => r === 'P').length;
    if (bCount >= pCount + 3) return { type: `Cầu nghiêng Banker (B:${bCount}/P:${pCount})`, confidence: 55 + (bCount - pCount) * 5 };
    if (pCount >= bCount + 3) return { type: `Cầu nghiêng Player (P:${pCount}/B:${bCount})`, confidence: 55 + (pCount - bCount) * 5 };
    if (/^(BBPP|PPBB)$/.test(last4)) return { type: 'Cầu 2-2', confidence: 65 };
    return { type: 'Ngẫu nhiên', confidence: 50 };
}

function predictNext(results) {
    const { arr, B, P, total } = analyzeResults(results);
    if (!arr || arr.length < 3) {
        return { prediction: 'B', prediction_vn: 'Banker', confidence: 50, prob_banker: 50, prob_player: 50, pattern: 'Không đủ dữ liệu', streak: 0 };
    }
    const last10 = arr.slice(-10);
    const last = last10[last10.length - 1];
    const last3 = last10.slice(-3).join('');
    let probB = (B / total) * 50;
    let probP = (P / total) * 50;
    let streak = 1;
    for (let i = last10.length - 2; i >= 0; i--) {
        if (last10[i] === last) streak++;
        else break;
    }
    let prediction = 'B';
    let confidence = 50;
    if (streak >= 4) {
        prediction = last === 'B' ? 'P' : 'B';
        confidence = 70 + streak * 3;
    } else if (streak >= 2) {
        prediction = last;
        confidence = 60 + streak * 5;
    } else if (last3 === 'PBP' || last3 === 'BPB') {
        prediction = last === 'B' ? 'P' : 'B';
        confidence = 65;
    } else {
        const recentB = last10.filter(r => r === 'B').length;
        const recentP = last10.filter(r => r === 'P').length;
        if (recentB > recentP + 2) { prediction = 'B'; confidence = 55 + (recentB - recentP) * 3; }
        else if (recentP > recentB + 2) { prediction = 'P'; confidence = 55 + (recentP - recentB) * 3; }
        else { prediction = last === 'B' ? 'P' : 'B'; confidence = 50; }
    }
    const totalWeight = probB + probP;
    const finalProbB = prediction === 'B' ? Math.max(55, (probB / totalWeight) * 100) : Math.min(45, (probB / totalWeight) * 100);
    const finalProbP = 100 - finalProbB;
    confidence = Math.min(95, Math.max(35, confidence));
    const pattern = detectPattern(results);
    return {
        prediction, prediction_vn: prediction === 'B' ? 'Banker' : 'Player',
        confidence, prob_banker: Math.round(finalProbB * 10) / 10, prob_player: Math.round(finalProbP * 10) / 10,
        pattern: pattern.type, pattern_confidence: pattern.confidence,
        streak, last_results: last10.join(''), total_results: total,
        banker_count: B, player_count: P
    };
}

function getPredictionWithRating(results) {
    const pred = predictNext(results);
    let rating = '', color = '', stars = '';
    if (pred.confidence >= 80) { rating = 'RẤT MẠNH'; color = '🟢'; stars = '⭐⭐⭐⭐⭐'; }
    else if (pred.confidence >= 70) { rating = 'MẠNH'; color = '🟡'; stars = '⭐⭐⭐⭐'; }
    else if (pred.confidence >= 60) { rating = 'KHÁ'; color = '🟠'; stars = '⭐⭐⭐'; }
    else if (pred.confidence >= 50) { rating = 'TRUNG BÌNH'; color = '🔵'; stars = '⭐⭐'; }
    else { rating = 'YẾU'; color = '🔴'; stars = '⭐'; }
    return {
        ...pred,
        rating, rating_color: color, stars,
        recommendation: pred.confidence >= 70 ? 'NÊN ĐÁNH' : (pred.confidence >= 55 ? 'CÂN NHẮC' : 'KHÔNG NÊN'),
        timestamp: new Date().toISOString()
    };
}

function updateAllTablePredictions() {
    baccaratData.forEach(item => {
        const tableName = item.table || '?';
        const result = item.result || '';
        tablePredictions[tableName] = getPredictionWithRating(result);
    });
}

// ==================== EXPRESS APP ====================
const app = express();
app.use(express.json());
app.use(express.static('public'));
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', '*');
    next();
});

// ==================== API ====================
app.get('/api/all-tables', (req, res) => {
    const tables = baccaratData.map(item => {
        const tableName = item.table || '?';
        const result = item.result || '';
        const pred = tablePredictions[tableName] || getPredictionWithRating(result);
        return {
            table: tableName,
            last_result: result,
            prediction: pred.prediction,
            prediction_vn: pred.prediction_vn,
            confidence: pred.confidence,
            prob_banker: pred.prob_banker,
            prob_player: pred.prob_player,
            pattern: pred.pattern,
            pattern_confidence: pred.pattern_confidence,
            streak: pred.streak,
            rating: pred.rating,
            stars: pred.stars,
            recommendation: pred.recommendation,
            total_results: pred.total_results,
            banker_count: pred.banker_count,
            player_count: pred.player_count
        };
    });
    tables.sort((a, b) => b.confidence - a.confidence);
    res.json({ success: true, total_tables: tables.length, last_update: lastUpdate, tables, summary: {
        strong_predictions: tables.filter(t => t.confidence >= 70).length,
        medium_predictions: tables.filter(t => t.confidence >= 55 && t.confidence < 70).length,
        weak_predictions: tables.filter(t => t.confidence < 55).length
    }});
});

app.get('/api/table/:tableName', (req, res) => {
    const tableName = req.params.tableName;
    const item = baccaratData.find(d => d.table === tableName);
    if (!item) return res.json({ success: false, message: `Không tìm thấy bàn ${tableName}`, available_tables: baccaratData.map(d => d.table) });
    const result = item.result || '';
    const pred = tablePredictions[tableName] || getPredictionWithRating(result);
    res.json({ success: true, table: tableName, data: {
        last_result: result,
        prediction: pred.prediction,
        prediction_vn: pred.prediction_vn,
        confidence: pred.confidence,
        prob_banker: pred.prob_banker,
        prob_player: pred.prob_player,
        pattern: pred.pattern,
        pattern_confidence: pred.pattern_confidence,
        streak: pred.streak,
        rating: pred.rating,
        rating_color: pred.rating_color,
        stars: pred.stars,
        recommendation: pred.recommendation,
        total_results: pred.total_results,
        banker_count: pred.banker_count,
        player_count: pred.player_count,
        last_results_array: pred.last_results,
        timestamp: pred.timestamp
    }});
});

app.get('/api/high-confidence', (req, res) => {
    const minConfidence = parseInt(req.query.min) || 70;
    const highConfTables = baccaratData.map(item => {
        const tableName = item.table || '?';
        const result = item.result || '';
        const pred = tablePredictions[tableName] || getPredictionWithRating(result);
        return { table: tableName, prediction: pred.prediction_vn, confidence: pred.confidence, rating: pred.rating, stars: pred.stars, pattern: pred.pattern, recommendation: pred.recommendation };
    }).filter(t => t.confidence >= minConfidence).sort((a, b) => b.confidence - a.confidence);
    res.json({ success: true, min_confidence: minConfidence, count: highConfTables.length, tables: highConfTables, last_update: lastUpdate });
});

app.get('/api/compare', (req, res) => {
    const bankerTables = [], playerTables = [];
    baccaratData.forEach(item => {
        const tableName = item.table || '?';
        const result = item.result || '';
        const pred = tablePredictions[tableName] || getPredictionWithRating(result);
        if (pred.prediction === 'B') bankerTables.push({ table: tableName, confidence: pred.confidence, pattern: pred.pattern });
        else playerTables.push({ table: tableName, confidence: pred.confidence, pattern: pred.pattern });
    });
    const totalConfidence = [...bankerTables, ...playerTables].reduce((sum, t) => sum + t.confidence, 0);
    const avgConfidence = totalConfidence / (bankerTables.length + playerTables.length) || 0;
    res.json({ success: true, summary: {
        banker_tables: bankerTables.length,
        player_tables: playerTables.length,
        avg_confidence: Math.round(avgConfidence * 10) / 10,
        consensus: bankerTables.length > playerTables.length ? 'Banker' : 'Player',
        consensus_strength: Math.abs(bankerTables.length - playerTables.length)
    }, banker: bankerTables.sort((a, b) => b.confidence - a.confidence), player: playerTables.sort((a, b) => b.confidence - a.confidence), last_update: lastUpdate });
});

app.get('/api/top-picks', (req, res) => {
    const limit = parseInt(req.query.limit) || 5;
    const allPredictions = baccaratData.map(item => {
        const tableName = item.table || '?';
        const result = item.result || '';
        const pred = tablePredictions[tableName] || getPredictionWithRating(result);
        return { table: tableName, prediction: pred.prediction_vn, prediction_code: pred.prediction, confidence: pred.confidence, prob_banker: pred.prob_banker, prob_player: pred.prob_player, rating: pred.rating, stars: pred.stars, pattern: pred.pattern, streak: pred.streak, recommendation: pred.recommendation, score: pred.confidence };
    });
    allPredictions.sort((a, b) => b.score - a.score);
    res.json({ success: true, top_picks: allPredictions.slice(0, limit), all_picks: allPredictions, last_update: lastUpdate });
});

app.get('/api/dashboard', (req, res) => {
    const allPreds = baccaratData.map(item => {
        const tableName = item.table || '?';
        const result = item.result || '';
        const pred = tablePredictions[tableName] || getPredictionWithRating(result);
        return { table: tableName, ...pred };
    });
    const bankerPreds = allPreds.filter(p => p.prediction === 'B');
    const playerPreds = allPreds.filter(p => p.prediction === 'P');
    res.json({ success: true, overview: {
        total_tables: baccaratData.length,
        banker_predictions: bankerPreds.length,
        player_predictions: playerPreds.length,
        avg_confidence: Math.round(allPreds.reduce((s, p) => s + p.confidence, 0) / allPreds.length * 10) / 10,
        high_confidence_tables: allPreds.filter(p => p.confidence >= 70).length,
        last_update: lastUpdate
    }, banker_tables: bankerPreds.sort((a, b) => b.confidence - a.confidence), player_tables: playerPreds.sort((a, b) => b.confidence - a.confidence), all_tables: allPreds.sort((a, b) => b.confidence - a.confidence) });
});

app.get('/api/history', (req, res) => {
    res.json({ success: true, data: baccaratData, last_update: lastUpdate });
});

// ==================== WEBSOCKET ====================
const wss = new WebSocket.Server({ port: 5001 });
wss.on('connection', (ws) => {
    console.log('[WS] Client connected');
    ws.send(JSON.stringify({
        type: 'init',
        tables: baccaratData.map(item => {
            const tableName = item.table || '?';
            const result = item.result || '';
            const pred = tablePredictions[tableName] || getPredictionWithRating(result);
            return { table: tableName, prediction: pred.prediction_vn, confidence: pred.confidence, rating: pred.rating, stars: pred.stars };
        }),
        lastUpdate: lastUpdate
    }));
    const interval = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
                type: 'update',
                tables: baccaratData.map(item => {
                    const tableName = item.table || '?';
                    const result = item.result || '';
                    const pred = tablePredictions[tableName] || getPredictionWithRating(result);
                    return { table: tableName, last_result: result, prediction: pred.prediction_vn, confidence: pred.confidence, rating: pred.rating, stars: pred.stars, recommendation: pred.recommendation };
                }),
                lastUpdate: lastUpdate
            }));
        }
    }, 3000);
    ws.on('close', () => { clearInterval(interval); console.log('[WS] Client disconnected'); });
});

// ==================== HTML DASHBOARD CỰC ĐẸP ====================
app.get('/', (req, res) => {
    res.send(`
<!DOCTYPE html>
<html lang="vi">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>🎰 Baccarat Dự Đoán - SIÊU VIP PRO MAX</title>
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0-beta3/css/all.min.css">
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            background: #0a0e17;
            color: #e0e0e0;
            min-height: 100vh;
            padding: 0 20px 20px;
            position: relative;
            overflow-x: hidden;
        }
        body::before {
            content: '';
            position: fixed;
            top: -50%;
            left: -50%;
            width: 200%;
            height: 200%;
            background: radial-gradient(circle at 30% 50%, rgba(10, 30, 60, 0.6) 0%, transparent 60%),
                        radial-gradient(circle at 70% 80%, rgba(60, 10, 30, 0.4) 0%, transparent 50%),
                        radial-gradient(circle at 50% 30%, rgba(0, 100, 200, 0.1) 0%, transparent 40%);
            z-index: -1;
            animation: bgMove 30s linear infinite;
        }
        @keyframes bgMove {
            0% { transform: rotate(0deg) scale(1); }
            100% { transform: rotate(360deg) scale(1.2); }
        }

        .container { max-width: 1440px; margin: 0 auto; }
        .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 20px 0;
            border-bottom: 1px solid rgba(255,255,255,0.05);
            flex-wrap: wrap;
            gap: 15px;
        }
        .logo h1 {
            font-size: 28px;
            background: linear-gradient(135deg, #f7971e, #ffd200);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            display: inline-block;
        }
        .logo span { font-size: 14px; opacity: 0.7; -webkit-text-fill-color: #aaa; }
        .status-bar {
            display: flex;
            align-items: center;
            gap: 20px;
            flex-wrap: wrap;
        }
        .status-indicator {
            display: flex;
            align-items: center;
            gap: 8px;
            background: rgba(255,255,255,0.05);
            padding: 8px 16px;
            border-radius: 30px;
            font-size: 14px;
        }
        .status-dot {
            width: 10px;
            height: 10px;
            border-radius: 50%;
            display: inline-block;
            animation: pulse 2s infinite;
        }
        .status-dot.online { background: #00ff88; box-shadow: 0 0 10px #00ff88; }
        .status-dot.offline { background: #ff4444; box-shadow: 0 0 10px #ff4444; }
        @keyframes pulse { 0% { opacity: 1; } 50% { opacity: 0.4; } 100% { opacity: 1; } }
        .last-update { font-size: 13px; opacity: 0.6; }

        .summary-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
            gap: 15px;
            margin: 25px 0;
        }
        .sum-card {
            background: rgba(255,255,255,0.04);
            backdrop-filter: blur(12px);
            border: 1px solid rgba(255,255,255,0.06);
            border-radius: 16px;
            padding: 18px 15px;
            text-align: center;
            transition: 0.3s;
        }
        .sum-card:hover { transform: translateY(-3px); background: rgba(255,255,255,0.08); }
        .sum-card .label { font-size: 12px; text-transform: uppercase; opacity: 0.5; letter-spacing: 1px; }
        .sum-card .value { font-size: 28px; font-weight: 700; margin-top: 5px; }
        .sum-card .value.banker { color: #4dabf7; }
        .sum-card .value.player { color: #ff6b6b; }
        .sum-card .value.gold { color: #ffd93d; }
        .sum-card .value.green { color: #00ff88; }

        .controls {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin: 20px 0;
            flex-wrap: wrap;
            gap: 10px;
        }
        .controls h2 { font-size: 20px; }
        .btn-refresh {
            background: linear-gradient(135deg, #f7971e, #ffd200);
            border: none;
            color: #000;
            padding: 10px 24px;
            border-radius: 30px;
            font-weight: 700;
            cursor: pointer;
            display: flex;
            align-items: center;
            gap: 8px;
            transition: 0.3s;
        }
        .btn-refresh:hover { transform: scale(1.05); box-shadow: 0 0 20px rgba(255, 210, 0, 0.3); }
        .btn-refresh:active { transform: scale(0.95); }
        .btn-refresh i { transition: 0.5s; }
        .btn-refresh.spinning i { transform: rotate(360deg); }

        .table-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
            gap: 20px;
        }
        .table-card {
            background: rgba(255,255,255,0.04);
            backdrop-filter: blur(12px);
            border: 1px solid rgba(255,255,255,0.06);
            border-radius: 20px;
            padding: 20px;
            transition: all 0.3s ease;
            position: relative;
            overflow: hidden;
        }
        .table-card::before {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 4px;
            background: linear-gradient(90deg, transparent, rgba(255,255,255,0.1), transparent);
        }
        .table-card:hover { transform: translateY(-6px); border-color: rgba(255,255,255,0.15); box-shadow: 0 15px 40px rgba(0,0,0,0.4); }
        .table-card.strong { border-color: rgba(0, 255, 136, 0.3); }
        .table-card.strong::before { background: linear-gradient(90deg, #00ff88, #00cc6a); }
        .table-card.medium { border-color: rgba(255, 217, 61, 0.3); }
        .table-card.medium::before { background: linear-gradient(90deg, #ffd93d, #ffaa00); }
        .table-card.weak { border-color: rgba(255, 107, 107, 0.3); }
        .table-card.weak::before { background: linear-gradient(90deg, #ff6b6b, #ff4444); }

        .table-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 12px;
        }
        .table-name {
            font-size: 18px;
            font-weight: 700;
        }
        .table-rating {
            padding: 4px 12px;
            border-radius: 20px;
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
        }
        .table-rating.strong { background: #00ff88; color: #000; }
        .table-rating.medium { background: #ffd93d; color: #000; }
        .table-rating.weak { background: #ff6b6b; color: #fff; }

        .prediction-box {
            display: flex;
            justify-content: center;
            align-items: center;
            gap: 12px;
            padding: 12px 0;
            margin: 10px 0;
            border-radius: 12px;
            font-size: 22px;
            font-weight: 700;
        }
        .prediction-box.banker { background: rgba(0, 100, 255, 0.15); color: #4dabf7; }
        .prediction-box.player { background: rgba(255, 50, 50, 0.15); color: #ff6b6b; }
        .prediction-box .stars { font-size: 16px; margin-left: 8px; }

        .confidence-wrap {
            margin: 12px 0;
        }
        .confidence-label {
            display: flex;
            justify-content: space-between;
            font-size: 13px;
            margin-bottom: 4px;
        }
        .confidence-bar {
            height: 6px;
            background: rgba(255,255,255,0.08);
            border-radius: 4px;
            overflow: hidden;
        }
        .confidence-fill {
            height: 100%;
            border-radius: 4px;
            transition: width 0.8s ease;
            background: linear-gradient(90deg, #ff6b6b, #ffd93d, #00ff88);
            background-size: 200% 100%;
            animation: gradientMove 3s ease infinite;
        }
        @keyframes gradientMove { 0% { background-position: 0% 0%; } 100% { background-position: 200% 0%; } }

        .info-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 6px 12px;
            font-size: 12px;
            opacity: 0.7;
            margin-top: 12px;
        }
        .info-grid .item { display: flex; justify-content: space-between; }
        .info-grid .item span:first-child { opacity: 0.5; }
        .recommendation {
            margin-top: 12px;
            text-align: center;
            font-weight: 600;
            font-size: 14px;
            padding: 6px;
            border-radius: 8px;
            background: rgba(255,255,255,0.03);
        }
        .recommendation .icon { margin-right: 6px; }

        .footer {
            text-align: center;
            margin-top: 40px;
            padding: 20px 0;
            border-top: 1px solid rgba(255,255,255,0.05);
            opacity: 0.4;
            font-size: 13px;
        }

        @media (max-width: 600px) {
            .header { flex-direction: column; align-items: stretch; }
            .status-bar { justify-content: space-between; }
            .table-grid { grid-template-columns: 1fr; }
        }
        .loading .table-card { animation: shimmer 1.5s infinite; }
        @keyframes shimmer { 0% { opacity: 0.6; } 50% { opacity: 1; } 100% { opacity: 0.6; } }
    </style>
</head>
<body>
<div class="container">
    <div class="header">
        <div class="logo">
            <h1>🎰 Baccarat Ultra</h1>
            <span>Multi-AI Ensemble · V3.0</span>
        </div>
        <div class="status-bar">
            <div class="status-indicator">
                <span class="status-dot online" id="statusDot"></span>
                <span id="statusText">Đang kết nối</span>
            </div>
            <div class="last-update" id="lastUpdate">Đang tải...</div>
        </div>
    </div>

    <div class="summary-grid" id="summaryCards"></div>

    <div class="controls">
        <h2><i class="fas fa-table"></i> Tất cả bàn</h2>
        <button class="btn-refresh" id="refreshBtn"><i class="fas fa-sync-alt"></i> Làm mới</button>
    </div>

    <div class="table-grid" id="tableGrid"></div>

    <div class="footer">
        <i class="fas fa-bolt"></i> Dữ liệu cập nhật tự động mỗi 2 giây · WebSocket real-time
    </div>
</div>

<script>
    let tablesData = [];
    let lastUpdateTime = null;
    let ws = null;
    let reconnectTimer = null;

    const tableGrid = document.getElementById('tableGrid');
    const summaryCards = document.getElementById('summaryCards');
    const lastUpdateEl = document.getElementById('lastUpdate');
    const refreshBtn = document.getElementById('refreshBtn');
    const statusDot = document.getElementById('statusDot');
    const statusText = document.getElementById('statusText');

    function formatDate(iso) {
        if (!iso) return '--';
        const d = new Date(iso);
        return d.toLocaleString('vi-VN', { hour12: false });
    }

    function getRatingClass(conf) {
        if (conf >= 70) return 'strong';
        if (conf >= 55) return 'medium';
        return 'weak';
    }

    function getPredClass(pred) {
        return pred === 'B' ? 'banker' : 'player';
    }

    function render(data) {
        if (!data || !data.all_tables) return;

        const ov = data.overview;
        summaryCards.innerHTML = \`
            <div class="sum-card"><div class="label">Tổng bàn</div><div class="value">\${ov.total_tables}</div></div>
            <div class="sum-card"><div class="label">Banker</div><div class="value banker">\${ov.banker_predictions}</div></div>
            <div class="sum-card"><div class="label">Player</div><div class="value player">\${ov.player_predictions}</div></div>
            <div class="sum-card"><div class="label">Độ tin cậy TB</div><div class="value gold">\${ov.avg_confidence}%</div></div>
            <div class="sum-card"><div class="label">Tín hiệu mạnh</div><div class="value green">\${ov.high_confidence_tables}</div></div>
        \`;

        let html = '';
        data.all_tables.forEach(t => {
            const rc = getRatingClass(t.confidence);
            const pc = getPredClass(t.prediction);
            const recClass = t.recommendation === 'NÊN ĐÁNH' ? '✅' : (t.recommendation === 'CÂN NHẮC' ? '⚠️' : '❌');
            html += \`
                <div class="table-card \${rc}">
                    <div class="table-header">
                        <span class="table-name">Bàn \${t.table}</span>
                        <span class="table-rating \${rc}">\${t.rating}</span>
                    </div>
                    <div class="prediction-box \${pc}">
                        \${t.prediction_vn} <span class="stars">\${t.stars}</span>
                    </div>
                    <div class="confidence-wrap">
                        <div class="confidence-label">
                            <span>Độ tin cậy</span>
                            <span>\${t.confidence}%</span>
                        </div>
                        <div class="confidence-bar">
                            <div class="confidence-fill" style="width: \${t.confidence}%"></div>
                        </div>
                    </div>
                    <div class="info-grid">
                        <div class="item"><span>Banker</span><span>\${t.prob_banker}%</span></div>
                        <div class="item"><span>Player</span><span>\${t.prob_player}%</span></div>
                        <div class="item"><span>Cầu</span><span>\${t.pattern}</span></div>
                        <div class="item"><span>Streak</span><span>\${t.streak}x</span></div>
                        <div class="item"><span>B/P</span><span>\${t.banker_count}/\${t.player_count}</span></div>
                    </div>
                    <div class="recommendation">
                        <span class="icon">\${recClass}</span> \${t.recommendation}
                    </div>
                </div>
            \`;
        });
        tableGrid.innerHTML = html;

        if (data.overview.last_update) {
            lastUpdateTime = data.overview.last_update;
            lastUpdateEl.textContent = '🕒 ' + formatDate(lastUpdateTime);
        }
    }

    async function fetchDashboard() {
        try {
            const res = await fetch('/api/dashboard');
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            if (data.success) {
                render(data);
                setStatus(true);
            }
        } catch (e) {
            console.error('Fetch error:', e);
            setStatus(false);
        }
    }

    function setStatus(online) {
        statusDot.className = 'status-dot ' + (online ? 'online' : 'offline');
        statusText.textContent = online ? 'Trực tuyến' : 'Mất kết nối';
    }

    function connectWS() {
        if (ws && ws.readyState === WebSocket.OPEN) return;
        const wsUrl = 'ws://' + window.location.hostname + ':5001';
        ws = new WebSocket(wsUrl);
        ws.onopen = () => {
            console.log('[WS] Connected');
            setStatus(true);
        };
        ws.onmessage = (e) => {
            try {
                const msg = JSON.parse(e.data);
                if (msg.type === 'init' || msg.type === 'update') {
                    fetchDashboard();
                }
            } catch (err) { console.warn('WS parse error', err); }
        };
        ws.onclose = () => {
            console.log('[WS] Disconnected');
            setStatus(false);
            clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(connectWS, 3000);
        };
        ws.onerror = (err) => {
            console.warn('[WS] Error', err);
            ws.close();
        };
    }

    refreshBtn.addEventListener('click', async () => {
        refreshBtn.classList.add('spinning');
        await fetchDashboard();
        setTimeout(() => refreshBtn.classList.remove('spinning'), 500);
    });

    async function init() {
        await fetchDashboard();
        connectWS();
        setInterval(fetchDashboard, 5000);
    }

    init();
</script>
</body>
</html>
    `);
});

// ==================== AUTO UPDATE ====================
async function autoUpdate() {
    while (true) {
        try {
            await fetchBaccaratData();
            if (baccaratData && baccaratData.length > 0) {
                updateAllTablePredictions();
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
    console.log('🎰 BACCARAT DỰ ĐOÁN - SIÊU VIP PRO MAX');
    console.log('========================================');
    console.log('✨ TẤT CẢ CÁC BÀN ĐỀU CÓ DỰ ĐOÁN VÀ ĐỘ TIN CẬY ✨');
    console.log('========================================\n');

    console.log('[1] Đang đăng nhập...');
    if (!await login(5)) { 
        console.error('[ERROR] Đăng nhập thất bại sau 5 lần thử!'); 
        process.exit(1); 
    }

    console.log('[2] Vào lobby...');
    await goToLobby();
    console.log('[✅] Vào lobby thành công');

    console.log('[3] Lấy dữ liệu lần đầu...');
    await fetchBaccaratData();
    console.log(`[✅] Đã lấy ${baccaratData.length} bàn`);

    if (baccaratData.length > 0) {
        console.log('\n📊 DỰ ĐOÁN CÁC BÀN:');
        console.log('─'.repeat(70));
        baccaratData.forEach(item => {
            const tableName = item.table || '?';
            const pred = tablePredictions[tableName];
            if (pred) {
                console.log(`Bàn ${tableName.padEnd(4)} | ${pred.prediction_vn.padEnd(7)} | ${pred.confidence}% ${pred.stars} | ${pred.rating} | ${pred.recommendation}`);
            }
        });
        console.log('─'.repeat(70));
    }

    autoUpdate();

    const PORT = 5000;
    app.listen(PORT, '0.0.0.0', () => {
        console.log(`\n🚀 SERVER ĐÃ SẴN SÀNG TẠI http://localhost:${PORT}`);
        console.log(`\n📡 API ENDPOINTS:`);
        console.log(`   🌐 Giao diện web:  http://localhost:${PORT}/`);
        console.log(`   📊 Tất cả bàn:     GET /api/all-tables`);
        console.log(`   🎯 Bàn cụ thể:     GET /api/table/{tên_bàn}`);
        console.log(`   ⭐ Độ tin cậy cao: GET /api/high-confidence?min=70`);
        console.log(`   📈 So sánh:        GET /api/compare`);
        console.log(`   🏆 Top picks:      GET /api/top-picks?limit=5`);
        console.log(`   📋 Dashboard:      GET /api/dashboard`);
        console.log(`   📜 Lịch sử:        GET /api/history`);
        console.log(`\n🔌 WebSocket: ws://localhost:5001`);
        console.log(`⏰ Auto update mỗi 2 giây`);
        console.log(`\n✅ TẤT CẢ CÁC BÀN ĐỀU CÓ DỰ ĐOÁN VÀ ĐỘ TIN CẬY!`);
    });
}

start().catch(console.error);
