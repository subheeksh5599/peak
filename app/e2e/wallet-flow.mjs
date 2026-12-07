// Drives the console like a user, with a real wallet, against devnet.
//
// The page gets a Wallet Standard wallet ("PEAK E2E") registered before any
// app code runs; it holds no key. Every signature request crosses to this
// Node process, which signs with the keypair file at PEAK_E2E_KEY. So the
// transactions are the ones the app builds, signed and sent as a browser
// wallet would.
//
//   node app/e2e/wallet-flow.mjs <step> [args]
//     faucet                 connect, claim test USDC from the page
//     deposit <usdc>         Pool page: deposit
//     withdraw <shares>      Pool page: withdraw
//     open <appId> <long|short> <usdc> <leverage>   market page: place an order
//     close <appId>          Positions page: close the newest open position in that game
//     cancel <appId>         Positions page: cancel the newest pending order in that game
//     look <hash-route>      load a route, report text and errors
//
// Env: PEAK_E2E_URL (site origin), PEAK_E2E_KEY (keypair path), PLAYWRIGHT_DIR
// (a node_modules holding playwright-core and @solana/web3.js), PEAK_E2E_SHOTS (dir).

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const need = (k) => {
  const v = process.env[k];
  if (!v) throw new Error(`set ${k}`);
  return v;
};
const req = createRequire(path.join(need('PLAYWRIGHT_DIR'), 'x.js'));
const { chromium } = req('playwright-core');
const { Keypair, VersionedTransaction, Connection } = req('@solana/web3.js');

const URL0 = need('PEAK_E2E_URL');
const SHOTS = need('PEAK_E2E_SHOTS');
const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(need('PEAK_E2E_KEY'), 'utf8'))));
const conn = new Connection('https://api.devnet.solana.com', 'confirmed');
const [step, ...args] = process.argv.slice(2);
const out = { step, args, wallet: kp.publicKey.toBase58(), signed: [], errors: [], http: [] };

const SHIM = `(() => {
  const PK = new Uint8Array(${JSON.stringify(Array.from(kp.publicKey.toBytes()))});
  const account = { address: ${JSON.stringify(kp.publicKey.toBase58())}, publicKey: PK, chains: ['solana:devnet', 'solana:testnet', 'solana:mainnet'], features: ['solana:signTransaction'], label: 'e2e' };
  const listeners = {};
  let connected = false;
  const emit = (e, p) => (listeners[e] || []).forEach((l) => l(p));
  const wallet = {
    version: '1.0.0', name: 'PEAK E2E',
    icon: 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#131313"/></svg>'),
    chains: account.chains,
    get accounts() { return connected ? [account] : []; },
    features: {
      'standard:connect': { version: '1.0.0', connect: async () => { connected = true; emit('change', { accounts: [account] }); return { accounts: [account] }; } },
      'standard:disconnect': { version: '1.0.0', disconnect: async () => { connected = false; emit('change', { accounts: [] }); } },
      'standard:events': { version: '1.0.0', on: (e, l) => { (listeners[e] = listeners[e] || []).push(l); return () => { listeners[e] = listeners[e].filter((x) => x !== l); }; } },
      'solana:signTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy', 0],
        signTransaction: async (...inputs) => Promise.all(inputs.map(async (i) => ({ signedTransaction: new Uint8Array(await window.__e2eSign(Array.from(i.transaction))) }))) },
    },
  };
  const reg = (api) => api.register(wallet);
  window.addEventListener('wallet-standard:app-ready', (e) => reg(e.detail));
  window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: reg }));
})();`;

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.exposeFunction('__e2eSign', async (bytes) => {
  const tx = VersionedTransaction.deserialize(Uint8Array.from(bytes));
  tx.sign([kp]);
  out.signed.push({ at: new Date().toISOString(), instructions: tx.message.compiledInstructions.length });
  return Array.from(tx.serialize());
});
await ctx.addInitScript(SHIM);
const page = await ctx.newPage();
page.on('pageerror', (e) => out.errors.push(String(e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error') out.errors.push(m.text().slice(0, 300)); });
page.on('response', (r) => { if (r.status() >= 400) out.http.push(`${r.status()} ${r.url().slice(0, 120)}`); });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function enabled(locator, ms = 60_000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if ((await locator.count()) && (await locator.first().isEnabled())) return true;
    await wait(500);
  }
  return false;
}
async function go(route) {
  await page.goto(`${URL0}/app/${route}`);
  await page.waitForLoadState('domcontentloaded');
}
async function connect() {
  const btn = page.getByRole('button', { name: /Connect/ });
  await btn.first().waitFor({ timeout: 30_000 });
  await btn.first().click();
  await page.getByRole('button', { name: /USDC/ }).first().waitFor({ timeout: 30_000 });
  await wait(1500);
}
async function shot(name) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const p = path.join(SHOTS, `${name}.png`);
  await page.screenshot({ path: p });
  out.shots = [...(out.shots ?? []), p];
}
async function toastText() {
  await wait(1000);
  return page.locator('[data-slot="toast-title"], [role="status"], [role="alert"]').allInnerTexts().catch(() => []);
}
async function lastSigConfirmed(before) {
  // The durable signal: a new signature from this wallet, confirmed on chain.
  for (let i = 0; i < 40; i++) {
    const sigs = await conn.getSignaturesForAddress(kp.publicKey, { limit: 5 });
    const fresh = sigs.filter((s) => !before.has(s.signature));
    if (fresh.length) return fresh.map((s) => ({ sig: s.signature, err: s.err }));
    await wait(1500);
  }
  return [];
}
const sigsNow = async () => new Set((await conn.getSignaturesForAddress(kp.publicKey, { limit: 20 })).map((s) => s.signature));

try {
  if (step === 'look') {
    await go(args[0] ?? '#/');
    await wait(5000);
    out.text = (await page.locator('main').innerText()).slice(0, 1500);
    await shot(`look-${(args[0] ?? 'markets').replace(/\W+/g, '-')}`);
  } else {
    await go(step === 'open' ? `#/market/${args[0]}` : step === 'deposit' || step === 'withdraw' ? '#/pool' : step === 'close' || step === 'cancel' ? '#/positions' : '#/');
    await connect();
    const before = await sigsNow();
    if (step === 'faucet') {
      const f = page.getByTestId('faucet');
      if (!(await f.count())) throw new Error('no faucet button: this wallet already holds test USDC');
      await f.click();
      await page.getByTestId('faucet').waitFor({ state: 'detached', timeout: 60_000 }).catch(() => {});
      out.toasts = await toastText();
    } else if (step === 'deposit' || step === 'withdraw') {
      if (step === 'withdraw') await page.getByRole('tab', { name: 'Withdraw' }).click();
      await page.getByLabel(step === 'deposit' ? 'Test USDC to deposit' : 'Shares to withdraw').fill(args[0]);
      const b = page.getByTestId('pool-submit');
      if (!(await enabled(b, 20_000))) throw new Error(`button stays disabled: ${await b.innerText()}`);
      await b.click();
      out.chain = await lastSigConfirmed(before);
      out.toasts = await toastText();
    } else if (step === 'open') {
      const [, side, amount, lev] = args;
      await page.getByRole('radio', { name: side === 'short' ? /Short/ : /Long/ }).or(page.getByRole('button', { name: side === 'short' ? /Short: players/ : /Long: players/ })).first().click();
      await page.getByLabel('Collateral in test USDC').fill(amount);
      const levNow = Number((await page.locator('text=/^\\d+\\.\\dx$/').first().innerText()).replace('x', ''));
      const slider = page.getByRole('slider', { name: 'Leverage' });
      await slider.focus();
      const steps = Math.round((Number(lev) - levNow) / 0.5);
      for (let i = 0; i < Math.abs(steps); i++) await page.keyboard.press(steps > 0 ? 'ArrowRight' : 'ArrowLeft');
      const b = page.getByTestId('place-order');
      out.button = await b.innerText();
      if (!(await enabled(b, 5_000))) throw new Error(`order button disabled: ${out.button}`);
      await b.click();
      out.chain = await lastSigConfirmed(before);
      out.toasts = await toastText();
    } else if (step === 'close' || step === 'cancel') {
      await wait(4000);
      const name = step === 'close' ? 'Close' : 'Cancel';
      // Pick the row by the game's listed name, read from the same API the page uses.
      const markets = await (await fetch(`${URL0}/api/markets`)).json().catch(() => ({ markets: [] }));
      const game = (markets.markets ?? []).find((m) => String(m.appId) === String(args[0]))?.name;
      if (!game) throw new Error(`no market for appId ${args[0]}`);
      out.game = game;
      const esc = game.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const b = page.getByRole('row').filter({ has: page.getByRole('link', { name: new RegExp(esc, 'i') }) }).getByRole('button', { name }).first();
      if (!(await enabled(b, 20_000))) throw new Error(`no ${name} button`);
      await b.click();
      out.chain = await lastSigConfirmed(before);
      out.toasts = await toastText();
    }
    await wait(3000);
    await shot(`${step}-${args.join('-')}`);
  }
} catch (e) {
  out.failed = String(e?.message ?? e).slice(0, 400);
  await shot(`failed-${step}`).catch(() => {});
} finally {
  await browser.close();
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.failed ? 1 : 0);
}
