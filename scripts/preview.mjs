// Serves the production build and prints the blotter URL for one strategy.
// Usage: npm run preview -- --strategy=async --rate=10000
import { preview } from 'vite';

const STRATEGIES = ['replace', 'sync', 'async', 'raf'];
const arg = (name, fallback) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const strategy = arg('strategy', 'async');
const rate = Number(arg('rate', '1000'));

if (!STRATEGIES.includes(strategy) || !(rate > 0)) {
  console.error(`Usage: npm run preview -- --strategy=<${STRATEGIES.join('|')}> [--rate=1000]`);
  process.exit(1);
}

const server = await preview({ logLevel: 'warn', preview: { port: 4173 } });
console.log(`Simulated blotter (${strategy}, ${rate} ticks/s): ${server.resolvedUrls.local[0]}?strategy=${strategy}&rate=${rate}`);
console.log('Press Ctrl+C to stop.');
