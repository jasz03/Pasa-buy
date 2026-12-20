import { buildApp } from './app.js';

const app = await buildApp();
const address = await app.listen({ host: process.env.HOST || '127.0.0.1', port: Number(process.env.PORT || 3000) });
console.log('PASA-BUY running at ' + address);
