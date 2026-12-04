// dist をサーバーなしで返す（Playwright のリクエスト差し替え）
const fs = require('fs'), path = require('path');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg', '.jpg': 'image/jpeg' };
module.exports = async function route(ctx, dist, origin = 'https://ow.test') {
  await ctx.route(origin + '/**', (r) => {
    let p = decodeURIComponent(new URL(r.request().url()).pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(dist, p);
    if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: 'not found' });
    r.fulfill({ status: 200, headers: { 'content-type': types[path.extname(f)] || 'application/octet-stream' }, body: fs.readFileSync(f) });
  });
};
