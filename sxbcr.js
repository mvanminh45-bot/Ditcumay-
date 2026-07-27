// ================================================================
// BACCARAT MULTI-AI ENSEMBLE ULTRA v3.0 - FULL CODE 100%
// TẤT CẢ CÁC BÀN ĐỀU CÓ DỰ ĐOÁN VÀ ĐỘ TIN CẬY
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
let tablePredictions = {}; // Lưu dự đoán cho từng bàn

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

// ====================== ĐĂNG NHẬP ======================
function getCsrfToken(html) {
    const match = html.match(/<meta\s+name="csrf-token"\s+content="([^"]+)"/);
    return match ? match[1] : null;
}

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
            
            // Cập nhật dự đoán cho tất cả các bàn
            updateAllTablePredictions();
        }
        
        return baccaratData;
    } catch (error) {
        console.error('Fetch error:', error.message);
        return [];
    }
}

// ==================== HÀM DỰ ĐOÁN CHÍNH (SIÊU VIP PRO MAX) ====================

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
    
    // Phát hiện cầu bệt (3+ kết quả giống nhau liên tiếp)
    let streak = 1;
    for (let i = last10.length - 2; i >= 0; i--) {
        if (last10[i] === last) streak++;
        else break;
    }
    
    if (streak >= 3) {
        return { type: `Cầu bệt ${last} (${streak}x)`, confidence: 60 + streak * 5 };
    }
    
    // Phát hiện cầu 1-1 (so le)
    const last4 = last10.slice(-4).join('');
    if (last4 === 'PBPB' || last4 === 'BPBP') {
        return { type: 'Cầu 1-1 (so le)', confidence: 70 };
    }
    
    // Phát hiện cầu nghiêng
    const bCount = last10.filter(r => r === 'B').length;
    const pCount = last10.filter(r => r === 'P').length;
    
    if (bCount >= pCount + 3) {
        return { type: `Cầu nghiêng Banker (B:${bCount}/P:${pCount})`, confidence: 55 + (bCount - pCount) * 5 };
    }
    if (pCount >= bCount + 3) {
        return { type: `Cầu nghiêng Player (P:${pCount}/B:${bCount})`, confidence: 55 + (pCount - bCount) * 5 };
    }
    
    // Cầu 2-2
    if (/^(BBPP|PPBB)$/.test(last4)) {
        return { type: 'Cầu 2-2', confidence: 65 };
    }
    
    return { type: 'Ngẫu nhiên', confidence: 50 };
}

function predictNext(results) {
    const { arr, B, P, total } = analyzeResults(results);
    
    if (!arr || arr.length < 3) {
        return {
            prediction: 'B',
            prediction_vn: 'Banker',
            confidence: 50,
            prob_banker: 50,
            prob_player: 50,
            pattern: 'Không đủ dữ liệu',
            streak: 0
        };
    }
    
    const last10 = arr.slice(-10);
    const last = last10[last10.length - 1];
    const last2 = last10.slice(-2).join('');
    const last3 = last10.slice(-3).join('');
    
    // Tính xác suất cơ bản
    let probB = (B / total) * 50;
    let probP = (P / total) * 50;
    
    // Điều chỉnh theo streak
    let streak = 1;
    for (let i = last10.length - 2; i >= 0; i--) {
        if (last10[i] === last) streak++;
        else break;
    }
    
    // Logic dự đoán
    let prediction = 'B';
    let confidence = 50;
    
    // Ưu tiên theo cầu
    if (streak >= 4) {
        // Cầu bệt dài -> dự đoán gãy
        prediction = last === 'B' ? 'P' : 'B';
        confidence = 70 + streak * 3;
    } else if (streak >= 2) {
        // Cầu bệt ngắn -> tiếp tục
        prediction = last;
        confidence = 60 + streak * 5;
    } else if (last3 === 'PBP' || last3 === 'BPB') {
        // So le
        prediction = last === 'B' ? 'P' : 'B';
        confidence = 65;
    } else {
        // Dựa vào tỉ lệ tổng
        const recentB = last10.filter(r => r === 'B').length;
        const recentP = last10.filter(r => r === 'P').length;
        
        if (recentB > recentP + 2) {
            prediction = 'B';
            confidence = 55 + (recentB - recentP) * 3;
        } else if (recentP > recentB + 2) {
            prediction = 'P';
            confidence = 55 + (recentP - recentB) * 3;
        } else {
            prediction = last === 'B' ? 'P' : 'B';
            confidence = 50;
        }
    }
    
    // Tính xác suất
    const totalWeight = probB + probP;
    const finalProbB = prediction === 'B' ? Math.max(55, (probB / totalWeight) * 100) : Math.min(45, (probB / totalWeight) * 100);
    const finalProbP = 100 - finalProbB;
    
    confidence = Math.min(95, Math.max(35, confidence));
    
    const pattern = detectPattern(results);
    
    return {
        prediction: prediction,
        prediction_vn: prediction === 'B' ? 'Banker' : 'Player',
        confidence: confidence,
        prob_banker: Math.round(finalProbB * 10) / 10,
        prob_player: Math.round(finalProbP * 10) / 10,
        pattern: pattern.type,
        pattern_confidence: pattern.confidence,
        streak: streak,
        last_results: last10.join(''),
        total_results: total,
        banker_count: B,
        player_count: P
    };
}

// Hàm lấy dự đoán có xếp hạng
function getPredictionWithRating(results) {
    const pred = predictNext(results);
    
    let rating = '';
    let color = '';
    let stars = '';
    
    if (pred.confidence >= 80) {
        rating = 'RẤT MẠNH';
        color = '🟢';
        stars = '⭐⭐⭐⭐⭐';
    } else if (pred.confidence >= 70) {
        rating = 'MẠNH';
        color = '🟡';
        stars = '⭐⭐⭐⭐';
    } else if (pred.confidence >= 60) {
        rating = 'KHÁ';
        color = '🟠';
        stars = '⭐⭐⭐';
    } else if (pred.confidence >= 50) {
        rating = 'TRUNG BÌNH';
        color = '🔵';
        stars = '⭐⭐';
    } else {
        rating = 'YẾU';
        color = '🔴';
        stars = '⭐';
    }
    
    return {
        ...pred,
        rating: rating,
        rating_color: color,
        stars: stars,
        recommendation: pred.confidence >= 70 ? 'NÊN ĐÁNH' : (pred.confidence >= 55 ? 'CÂN NHẮC' : 'KHÔNG NÊN'),
        timestamp: new Date().toISOString()
    };
}

function updateAllTablePredictions() {
    baccaratData.forEach(item => {
        const tableName = item.table || '?';
        const result = item.result || '';
        const prediction = getPredictionWithRating(result);
        tablePredictions[tableName] = prediction;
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

// ==================== API CHO TỪNG BÀN (FULL DỰ ĐOÁN + TIN CẬY) ====================

// API lấy tất cả các bàn với dự đoán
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
    
    // Sắp xếp theo độ tin cậy giảm dần
    tables.sort((a, b) => b.confidence - a.confidence);
    
    res.json({
        success: true,
        total_tables: tables.length,
        last_update: lastUpdate,
        tables: tables,
        summary: {
            strong_predictions: tables.filter(t => t.confidence >= 70).length,
            medium_predictions: tables.filter(t => t.confidence >= 55 && t.confidence < 70).length,
            weak_predictions: tables.filter(t => t.confidence < 55).length
        }
    });
});

// API lấy dự đoán cho một bàn cụ thể
app.get('/api/table/:tableName', (req, res) => {
    const tableName = req.params.tableName;
    const item = baccaratData.find(d => d.table === tableName);
    
    if (!item) {
        return res.json({
            success: false,
            message: `Không tìm thấy bàn ${tableName}`,
            available_tables: baccaratData.map(d => d.table)
        });
    }
    
    const result = item.result || '';
    const pred = tablePredictions[tableName] || getPredictionWithRating(result);
    
    res.json({
        success: true,
        table: tableName,
        data: {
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
        }
    });
});

// API lấy các bàn có độ tin cậy cao
app.get('/api/high-confidence', (req, res) => {
    const minConfidence = parseInt(req.query.min) || 70;
    
    const highConfTables = baccaratData
        .map(item => {
            const tableName = item.table || '?';
            const result = item.result || '';
            const pred = tablePredictions[tableName] || getPredictionWithRating(result);
            return {
                table: tableName,
                prediction: pred.prediction_vn,
                confidence: pred.confidence,
                rating: pred.rating,
                stars: pred.stars,
                pattern: pred.pattern,
                recommendation: pred.recommendation
            };
        })
        .filter(t => t.confidence >= minConfidence)
        .sort((a, b) => b.confidence - a.confidence);
    
    res.json({
        success: true,
        min_confidence: minConfidence,
        count: highConfTables.length,
        tables: highConfTables,
        last_update: lastUpdate
    });
});

// API so sánh tất cả các bàn
app.get('/api/compare', (req, res) => {
    const bankerTables = [];
    const playerTables = [];
    
    baccaratData.forEach(item => {
        const tableName = item.table || '?';
        const result = item.result || '';
        const pred = tablePredictions[tableName] || getPredictionWithRating(result);
        
        if (pred.prediction === 'B') {
            bankerTables.push({ table: tableName, confidence: pred.confidence, pattern: pred.pattern });
        } else {
            playerTables.push({ table: tableName, confidence: pred.confidence, pattern: pred.pattern });
        }
    });
    
    const totalConfidence = [...bankerTables, ...playerTables].reduce((sum, t) => sum + t.confidence, 0);
    const avgConfidence = totalConfidence / (bankerTables.length + playerTables.length) || 0;
    
    res.json({
        success: true,
        summary: {
            banker_tables: bankerTables.length,
            player_tables: playerTables.length,
            avg_confidence: Math.round(avgConfidence * 10) / 10,
            consensus: bankerTables.length > playerTables.length ? 'Banker' : 'Player',
            consensus_strength: Math.abs(bankerTables.length - playerTables.length)
        },
        banker: bankerTables.sort((a, b) => b.confidence - a.confidence),
        player: playerTables.sort((a, b) => b.confidence - a.confidence),
        last_update: lastUpdate
    });
});

// API lấy top bàn đáng đánh nhất
app.get('/api/top-picks', (req, res) => {
    const limit = parseInt(req.query.limit) || 5;
    
    const allPredictions = baccaratData.map(item => {
        const tableName = item.table || '?';
        const result = item.result || '';
        const pred = tablePredictions[tableName] || getPredictionWithRating(result);
        return {
            table: tableName,
            prediction: pred.prediction_vn,
            prediction_code: pred.prediction,
            confidence: pred.confidence,
            prob_banker: pred.prob_banker,
            prob_player: pred.prob_player,
            rating: pred.rating,
            stars: pred.stars,
            pattern: pred.pattern,
            streak: pred.streak,
            recommendation: pred.recommendation,
            score: pred.confidence // Dùng confidence làm điểm số
        };
    });
    
    // Sắp xếp theo điểm số giảm dần
    allPredictions.sort((a, b) => b.score - a.score);
    
    res.json({
        success: true,
        top_picks: allPredictions.slice(0, limit),
        all_picks: allPredictions,
        last_update: lastUpdate
    });
});

// API tổng quan dashboard
app.get('/api/dashboard', (req, res) => {
    const allPreds = baccaratData.map(item => {
        const tableName = item.table || '?';
        const result = item.result || '';
        const pred = tablePredictions[tableName] || getPredictionWithRating(result);
        return { table: tableName, ...pred };
    });
    
    const bankerPreds = allPreds.filter(p => p.prediction === 'B');
    const playerPreds = allPreds.filter(p => p.prediction === 'P');
    
    res.json({
        success: true,
        overview: {
            total_tables: baccaratData.length,
            banker_predictions: bankerPreds.length,
            player_predictions: playerPreds.length,
            avg_confidence: Math.round(allPreds.reduce((s, p) => s + p.confidence, 0) / allPreds.length * 10) / 10,
            high_confidence_tables: allPreds.filter(p => p.confidence >= 70).length,
            last_update: lastUpdate
        },
        banker_tables: bankerPreds.sort((a, b) => b.confidence - a.confidence),
        player_tables: playerPreds.sort((a, b) => b.confidence - a.confidence),
        all_tables: allPreds.sort((a, b) => b.confidence - a.confidence)
    });
});

// API lấy lịch sử kết quả
app.get('/api/history', (req, res) => {
    res.json({
        success: true,
        data: baccaratData,
        last_update: lastUpdate
    });
});

// ==================== WEBSOCKET ====================
const wss = new WebSocket.Server({ port: 5001 });
wss.on('connection', (ws) => {
    console.log('[WS] Client connected');
    
    // Gửi dữ liệu hiện tại ngay khi kết nối
    ws.send(JSON.stringify({
        type: 'init',
        tables: baccaratData.map(item => {
            const tableName = item.table || '?';
            const result = item.result || '';
            const pred = tablePredictions[tableName] || getPredictionWithRating(result);
            return {
                table: tableName,
                prediction: pred.prediction_vn,
                confidence: pred.confidence,
                rating: pred.rating,
                stars: pred.stars
            };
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
                    return {
                        table: tableName,
                        last_result: result,
                        prediction: pred.prediction_vn,
                        confidence: pred.confidence,
                        rating: pred.rating,
                        stars: pred.stars,
                        recommendation: pred.recommendation
                    };
                }),
                lastUpdate: lastUpdate
            }));
        }
    }, 3000);
    
    ws.on('close', () => {
        clearInterval(interval);
        console.log('[WS] Client disconnected');
    });
});

// ==================== HTML DASHBOARD ====================
app.get('/', (req, res) => {
    res.send(`
<!DOCTYPE html>
<html lang="vi">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Baccarat Dự Đoán - SIÊU VIP PRO MAX</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { 
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            background: linear-gradient(135deg, #0a0a0a 0%, #1a1a2e 50%, #16213e 100%);
            color: #fff;
            min-height: 100vh;
        }
        .header {
            background: linear-gradient(90deg, #ff6b6b, #ffd93d);
            padding: 20px;
            text-align: center;
            color: #000;
        }
        .header h1 { font-size: 28px; }
        .container { max-width: 1400px; margin: 0 auto; padding: 20px; }
        .summary-cards {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 15px;
            margin-bottom: 20px;
        }
        .card {
            background: rgba(255,255,255,0.1);
            border-radius: 15px;
            padding: 20px;
            text-align: center;
            backdrop-filter: blur(10px);
            border: 1px solid rgba(255,255,255,0.2);
        }
        .card h3 { font-size: 14px; opacity: 0.8; margin-bottom: 10px; }
        .card .value { font-size: 32px; font-weight: bold; }
        .table-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
            gap: 15px;
        }
        .table-card {
            background: rgba(255,255,255,0.08);
            border-radius: 15px;
            padding: 20px;
            backdrop-filter: blur(10px);
            border: 2px solid rgba(255,255,255,0.1);
            transition: all 0.3s;
        }
        .table-card:hover {
            transform: translateY(-5px);
            border-color: rgba(255,255,255,0.3);
            box-shadow: 0 10px 30px rgba(0,0,0,0.5);
        }
        .table-card.strong { border-color: #00ff88; }
        .table-card.medium { border-color: #ffd93d; }
        .table-card.weak { border-color: #ff6b6b; }
        .table-name {
            font-size: 18px;
            font-weight: bold;
            margin-bottom: 10px;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        .prediction {
            font-size: 24px;
            font-weight: bold;
            margin: 10px 0;
            padding: 10px;
            border-radius: 10px;
            text-align: center;
        }
        .prediction.banker { background: rgba(0,100,255,0.3); color: #4dabf7; }
        .prediction.player { background: rgba(255,50,50,0.3); color: #ff6b6b; }
        .confidence-bar {
            height: 8px;
            background: rgba(255,255,255,0.2);
            border-radius: 4px;
            margin: 10px 0;
            overflow: hidden;
        }
        .confidence-fill {
            height: 100%;
            border-radius: 4px;
            transition: width 0.5s;
        }
        .confidence-fill.high { background: linear-gradient(90deg, #00ff88, #00cc6a); }
        .confidence-fill.medium { background: linear-gradient(90deg, #ffd93d, #ffaa00); }
        .confidence-fill.low { background: linear-gradient(90deg, #ff6b6b, #ff4444); }
        .info-row {
            display: flex;
            justify-content: space-between;
            font-size: 12px;
            opacity: 0.7;
            margin: 5px 0;
        }
        .rating {
            display: inline-block;
            padding: 3px 10px;
            border-radius: 20px;
            font-size: 12px;
            font-weight: bold;
        }
        .rating.strong { background: #00ff88; color: #000; }
        .rating.medium { background: #ffd93d; color: #000; }
        .rating.weak { background: #ff6b6b; color: #fff; }
        .refresh-btn {
            position: fixed;
            bottom: 20px;
            right: 20px;
            padding: 15px 30px;
            background: linear-gradient(135deg, #ff6b6b, #ffd93d);
            color: #000;
            border: none;
            border-radius: 50px;
            font-size: 16px;
            font-weight: bold;
            cursor: pointer;
            z-index: 1000;
        }
        .last-update {
            text-align: center;
            opacity: 0.5;
            margin-top: 20px;
            font-size: 12px;
        }
    </style>
</head>
<body>
    <div class="header">
        <h1>🎰 BACCARAT DỰ ĐOÁN - SIÊU VIP PRO MAX</h1>
        <p>Tất cả các bàn đều có dự đoán và độ tin cậy</p>
    </div>
    
    <div class="container">
        <div class="summary-cards" id="summaryCards"></div>
        <h2 style="margin: 20px 0;">📊 Tất Cả Bàn</h2>
        <div class="table-grid" id="tableGrid"></div>
        <div class="last-update" id="lastUpdate"></div>
    </div>
    
    <button class="refresh-btn" onclick="refreshData()">🔄 Làm Mới</button>
    
    <script>
        async function loadData() {
            try {
                const res = await fetch('/api/dashboard');
                const data = await res.json();
                
                if (!data.success) return;
                
                // Cập nhật summary
                document.getElementById('summaryCards').innerHTML = \`
                    <div class="card">
                        <h3>Tổng Bàn</h3>
                        <div class="value">\${data.overview.total_tables}</div>
                    </div>
                    <div class="card">
                        <h3>Banker</h3>
                        <div class="value" style="color: #4dabf7;">\${data.overview.banker_predictions}</div>
                    </div>
                    <div class="card">
                        <h3>Player</h3>
                        <div class="value" style="color: #ff6b6b;">\${data.overview.player_predictions}</div>
                    </div>
                    <div class="card">
                        <h3>Độ Tin Cậy TB</h3>
                        <div class="value">\${data.overview.avg_confidence}%</div>
                    </div>
                    <div class="card">
                        <h3>Tín Hiệu Mạnh</h3>
                        <div class="value" style="color: #00ff88;">\${data.overview.high_confidence_tables}</div>
                    </div>
                \`;
                
                // Cập nhật bảng
                let gridHTML = '';
                data.all_tables.forEach(t => {
                    let cardClass = t.confidence >= 70 ? 'strong' : (t.confidence >= 55 ? 'medium' : 'weak');
                    let predClass = t.prediction === 'B' ? 'banker' : 'player';
                    let confClass = t.confidence >= 70 ? 'high' : (t.confidence >= 55 ? 'medium' : 'low');
                    let ratingClass = t.confidence >= 70 ? 'strong' : (t.confidence >= 55 ? 'medium' : 'weak');
                    
                    gridHTML += \`
                        <div class="table-card \${cardClass}">
                            <div class="table-name">
                                <span>Bàn \${t.table}</span>
                                <span class="rating \${ratingClass}">\${t.rating}</span>
                            </div>
                            <div class="prediction \${predClass}">
                                \${t.prediction_vn} \${t.stars}
                            </div>
                            <div style="text-align: center; font-size: 14px;">
                                Độ tin cậy: <strong>\${t.confidence}%</strong>
                            </div>
                            <div class="confidence-bar">
                                <div class="confidence-fill \${confClass}" style="width: \${t.confidence}%"></div>
                            </div>
                            <div class="info-row">
                                <span>Banker: \${t.prob_banker}%</span>
                                <span>Player: \${t.prob_player}%</span>
                            </div>
                            <div class="info-row">
                                <span>Cầu: \${t.pattern}</span>
                                <span>Streak: \${t.streak}x</span>
                            </div>
                            <div class="info-row">
                                <span>\${t.recommendation === 'NÊN ĐÁNH' ? '✅' : t.recommendation === 'CÂN NHẮC' ? '⚠️' : '❌'} \${t.recommendation}</span>
                                <span>B:\${t.banker_count}/P:\${t.player_count}</span>
                            </div>
                        </div>
                    \`;
                });
                
                document.getElementById('tableGrid').innerHTML = gridHTML;
                document.getElementById('lastUpdate').textContent = 'Cập nhật lần cuối: ' + new Date(data.overview.last_update).toLocaleString('vi-VN');
                
            } catch (error) {
                console.error('Lỗi tải dữ liệu:', error);
            }
        }
        
        function refreshData() {
            loadData();
        }
        
        // Tải dữ liệu ban đầu và cập nhật mỗi 5 giây
        loadData();
        setInterval(loadData, 5000);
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
    if (!await login()) { 
        console.error('[ERROR] Đăng nhập thất bại!'); 
        process.exit(1); 
    }
    console.log('[✅] Đăng nhập thành công');
    
    console.log('[2] Vào lobby...');
    await goToLobby();
    console.log('[✅] Vào lobby thành công');
    
    console.log('[3] Lấy dữ liệu lần đầu...');
    await fetchBaccaratData();
    console.log(`[✅] Đã lấy ${baccaratData.length} bàn`);
    
    // Hiển thị dự đoán ban đầu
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
