import { buildApp } from './app.js';

// TRUST_PROXY: address of the HTTPS proxy in front of the app, for example 127.0.0.1.
const app = await buildApp({ trustProxy: process.env.TRUST_PROXY || false });
// Close the database cleanly so recent writes are not left only in the -wal file.
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.close().then(() => process.exit(0)));
const address = await app.listen({ host: process.env.HOST || '127.0.0.1', port: Number(process.env.PORT || 3000) });
console.log('PASA-BUY running at ' + address);
