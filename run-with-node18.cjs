/**
 * 此腳本以 Node 24 執行 vite（繞過 Node 22 與 rollup 的 V8 JIT 崩潰問題）
 */
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

// Node 24 可執行檔路徑（由 nvm 安裝）
const NODE24 =
  'C:\\Users\\d1234\\scoop\\apps\\nvm\\current\\nodejs\\nodejs\\node.exe';

const viteBin = path.join(__dirname, 'node_modules', 'vite', 'bin', 'vite.js');

// 將所有傳入的引數轉給 vite
const args = process.argv.slice(2);

// 如果已在 Node 24 執行，直接呼叫 vite 即可
if (process.version.startsWith('v24')) {
  require(viteBin);
} else if (fs.existsSync(NODE24)) {
  const result = spawnSync(NODE24, [viteBin, ...args], {
    stdio: 'inherit',
    env: process.env,
    cwd: __dirname,
  });
  process.exit(result.status ?? 1);
} else {
  // fallback：直接呼叫，如果崩潰就是環境問題
  console.error('找不到 Node 24，嘗試直接執行...');
  require(viteBin);
}
