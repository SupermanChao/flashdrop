/**
 * 闪电快传 信令服务器
 * 基于 WebSocket 为 WebRTC 点对点连接提供信令中转
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.FLASHDROP_PORT || process.env.PORT || 3000;

// ─── HTTP 静态文件服务 ────────────────────────────────────────────────────────
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const PUBLIC_DIR = path.join(__dirname, 'public');

const httpServer = http.createServer((req, res) => {
  const filePath = path.join(PUBLIC_DIR, req.url === '/' ? 'index.html' : req.url);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  const ext = path.extname(filePath);

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

// ─── WebSocket 信令 ───────────────────────────────────────────────────────────
const wss = new WebSocketServer({ server: httpServer });

/** @type {Map<string, WebSocket>} 节点ID → WebSocket 连接 */
const peers = new Map();

/**
 * 记录活跃会话：peerId → partnerId
 * 每次两个节点交换信令消息时更新
 */
const sessions = new Map();

function generateId() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function send(ws, payload) {
  if (ws && ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

wss.on('connection', (ws) => {
  // 为新节点分配唯一的 6 位数字 ID
  let id;
  do {
    id = generateId();
  } while (peers.has(id));
  peers.set(id, ws);

  console.log(`[+] 节点连接：${id}  （在线：${peers.size}）`);

  // 将分配的 ID 通知客户端
  send(ws, { type: 'assigned-id', id });

  // ── 消息路由 ──────────────────────────────────────────────────────────────
  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    const { type, to, ...rest } = msg;

    // 所有信令消息都必须携带目标节点 ID
    if (!to) return;

    const target = peers.get(to);
    if (!target) {
      send(ws, { type: 'error', message: `节点 ${to} 不存在` });
      return;
    }

    // 记录两个节点之间的会话关系（仅在首次建立时写入）
    if (sessions.get(id) !== to) {
      sessions.set(id, to);
      sessions.set(to, id);
    }

    // 将消息转发给目标节点，并附上发送方 ID
    send(target, { type, from: id, ...rest });
    console.log(`[~] ${type}：${id} → ${to}`);
  });

  // ── 断开连接时清理 ────────────────────────────────────────────────────────
  ws.on('close', () => {
    peers.delete(id);

    // 通知会话对端该节点已离开
    const partnerId = sessions.get(id);
    if (partnerId) {
      const partnerWs = peers.get(partnerId);
      send(partnerWs, { type: 'peer-left', from: id });
      console.log(`[!] 已通知 ${partnerId}：节点 ${id} 已断开`);
      // 清理双方的会话记录
      sessions.delete(partnerId);
    }
    sessions.delete(id);

    console.log(`[-] 节点断开：${id}  （在线：${peers.size}）`);
  });

  ws.on('error', (err) => {
    console.error(`[!] 节点 ${id} 错误：`, err.message);
  });
});

httpServer.listen(PORT, () => {
  const os = require('os');
  const nets = os.networkInterfaces();
  const lanIPs = Object.values(nets)
    .flat()
    .filter((n) => n.family === 'IPv4' && !n.internal)
    .map((n) => n.address);

  const lines = [
    '',
    '  ⚡ 闪电快传已启动',
    '',
    `  本机访问：  http://localhost:${PORT}`,
    ...lanIPs.map((ip) => `  局域网访问：http://${ip}:${PORT}`),
    '',
    '  使用方法：',
    '    1. 在两台设备上分别用浏览器打开上方的局域网地址',
    '    2. 将一台的 6 位数字 ID 输入到另一台，点击连接',
    '    3. 连接成功后即可互传文件或文字',
    '',
    `  修改端口：  flashdrop --port 8080  （当前端口 ${PORT}）`,
    '',
    '  按 Ctrl+C 停止服务',
    '',
  ];
  console.log(lines.join('\n'));
});
