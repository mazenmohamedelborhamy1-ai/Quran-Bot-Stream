const http = require('http');

const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Bot is running! 🕌');
});

server.listen(PORT, () => {
  console.log(`[KeepAlive] HTTP server running on port ${PORT}`);
});
