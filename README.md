# Unseen 2 PWA（免签名网页应用版）

彻底绕开 iOS 免费 Apple ID **7 天侧载续期**限制：部署到任意 HTTPS 地址后，用 iPhone Safari 打开并点击 **「分享 → 添加到主屏幕」**，即可作为独立全屏 App 永久使用，同时支持 Android、iPad 与桌面端浏览器。

## 核心能力

- **离线课件阅读**：支持导入本地 PDF（联网按需加载 `pdf.js`）或多选图片打包讲义；内置 3 套离线演示课件；支持双指捏合缩放、双击放大、滑动翻页、缩略图目录与 12 小时临时缓存/常驻切换。
- **BYOK 直连 AI 助手**：自行填入 DeepSeek / OpenAI 兼容 HTTPS 接口与 API Key，密钥仅存本机浏览器，支持自由提问与「仅搜索选择题」双模式。
- **本地学习笔记**：基于 `IndexedDB` 离线持久化，支持 `求助`、`心得分享`、`有趣轶事` 标签筛选、彩色线框标记、写作模板、公开/私密标记、点赞、追评与浏览计数。
- **主题与背景**：支持跟随系统 / 白天 / 黑夜模式及自定义背景图。
- **Service Worker 离线缓存**：首次加载后断网可秒开主界面与演示课件。

## 部署方式（必须使用 HTTPS 才能在 iPhone 安装）

### 方式一：GitHub Pages（免费、推荐）
1. 在 GitHub 新建一个仓库并推送本目录所有文件。
2. 打开仓库 `Settings -> Pages`，选择 `Deploy from a branch`，分支选 `main`、目录选 `/ (root)`。
3. 等待约 1 分钟，用 iPhone Safari 打开生成的 `https://<你的用户名>.github.io/<仓库名>/`，点击「分享 → 添加到主屏幕」。

### 方式二：腾讯云服务器 Nginx
将本目录放到 `/var/www/unseen-pwa/` 并配置 HTTPS 域名证书（Let's Encrypt / 腾讯云免费 SSL），Nginx 示例：

```nginx
location /unseen/ {
    alias /var/www/unseen-pwa/;
    index index.html;
    try_files $uri $uri/ /unseen/index.html;
}
```

## 本地预览

```bash
node -e "const http=require('http'),fs=require('fs'),p=require('path');const m={'.html':'text/html;charset=utf-8','.css':'text/css;charset=utf-8','.js':'text/javascript;charset=utf-8','.png':'image/png','.webmanifest':'application/manifest+json'};http.createServer((q,r)=>{let u=q.url.split('?')[0];if(u==='/')u='/index.html';const f=p.join(process.cwd(),u);if(!fs.existsSync(f)){r.writeHead(404);return r.end('Not Found');}r.writeHead(200,{'Content-Type':m[p.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r);}).listen(8090,()=>console.log('http://127.0.0.1:8090'));"
```
