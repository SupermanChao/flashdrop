#!/usr/bin/env node
'use strict';

const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log(`
  闪电快传 (flashdrop)

  用法：
    flashdrop              启动服务（默认端口 3000）
    flashdrop --port 8080  指定端口
    flashdrop --help/-h    显示帮助

  环境变量：
    FLASHDROP_PORT=8080 flashdrop    同 --port 8080
`);
  process.exit(0);
}

const portIdx = args.findIndex(a => a === '--port' || a === '-p');
if (portIdx !== -1 && args[portIdx + 1]) {
  process.env.PORT = args[portIdx + 1];
}

require('../server.js');
