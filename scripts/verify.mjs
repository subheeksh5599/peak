// Anyone can run this: no keys, no server of ours. It reads every PEAK market
// straight from the chain, rebuilds each index from the stored hourly samples,
// and compares every stored hour with SteamCharts' record for that hour.
//
//   SOLANA_RPC_URL=https://api.devnet.solana.com node scripts/verify.mjs [--hours]
//
// Exit code 1 if any quoted index differs from the one rebuilt from its samples.

import { Keypair } from '@solana/web3.js';
import { connect, readConfig, readMarkets } from '../keeper/src/chain.mjs';
import { history } from '../keeper/src/steam.mjs';
import { checkMarket } from '../keeper/src/verify.mjs';

const rpc = process.env.SOLANA_RPC_URL;
if (!rpc) throw new Error('set SOLANA_RPC_URL');
const { program } = connect(rpc, Keypair.generate()); // read-only: the throwaway key never signs
const config = await readConfig(program);
if (!config) throw new Error('PEAK is not initialised on this cluster');
let bad = 0;
for (const m of await readMarkets(program)) {
  let points = [];
  try { points = (await history(m.appId)).points; } catch { /* SteamCharts down: index check still runs */ }
  const r = checkMarket(m, points, config.params.minSamples);
  if (!r.indexMatches) bad++;
  const { hours, ...summary } = r;
  console.log(JSON.stringify(process.argv.includes('--hours') ? r : summary));
}
process.exit(bad ? 1 : 0);
