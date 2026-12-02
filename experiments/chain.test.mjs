// Day-one chain checks. Read-only, keyless, no dependencies: plain JSON-RPC over fetch.
// Run: node --test experiments/
import { test } from "node:test";
import assert from "node:assert/strict";

const PROGRAM_ID = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";
const SOL_USD_FEED = "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE"; // price update account, shard 0
const SOL_USD_FEED_ID = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
const PYTH_RECEIVER = "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ";
const DEVNET_USDC = "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ";
const RPC = {
  devnet: process.env.DEVNET_RPC_URL || "https://api.devnet.solana.com",
  mainnet: process.env.MAINNET_RPC_URL || "https://api.mainnet-beta.solana.com",
};

async function rpc(cluster, method, params) {
  const res = await fetch(RPC[cluster], {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const body = await res.json();
  if (body.error) throw new Error(`${cluster} ${method}: ${JSON.stringify(body.error)}`);
  return body.result;
}

async function program(cluster) {
  const r = await rpc(cluster, "getAccountInfo", [PROGRAM_ID, { encoding: "jsonParsed" }]);
  const pd = r.value.data.parsed.info.programData;
  const d = await rpc(cluster, "getAccountInfo", [pd, { encoding: "jsonParsed" }]);
  return { slot: r.context.slot, value: r.value, authority: d.value.data.parsed.info.authority };
}

function readPriceUpdate(buf) {
  // PriceUpdateV2: discriminator(8) write_authority(32) verification_level(1 or 2) price_message
  let o = 8 + 32;
  o += buf[o] === 1 ? 1 : 2;
  const feedId = buf.subarray(o, o + 32).toString("hex");
  o += 32;
  const price = buf.readBigInt64LE(o);
  const expo = buf.readInt32LE(o + 16);
  const publishTime = Number(buf.readBigInt64LE(o + 20));
  return { feedId, price: Number(price) * 10 ** expo, publishTime };
}

for (const cluster of ["devnet", "mainnet"]) {
  test(`the market program is deployed and executable on ${cluster}`, async () => {
    const p = await program(cluster);
    assert.equal(p.value.executable, true);
    assert.equal(p.value.owner, "BPFLoaderUpgradeab1e11111111111111111111111");
    console.log(`  ${cluster} slot ${p.slot}: program executable, upgrade authority ${p.authority}`);
  });

  test(`the SOL/USD price account on ${cluster} is fresh and is the SOL/USD feed`, async () => {
    const r = await rpc(cluster, "getAccountInfo", [SOL_USD_FEED, { encoding: "base64" }]);
    assert.equal(r.value.owner, PYTH_RECEIVER);
    const u = readPriceUpdate(Buffer.from(r.value.data[0], "base64"));
    const age = Math.floor(Date.now() / 1000) - u.publishTime;
    assert.equal(u.feedId, SOL_USD_FEED_ID);
    assert.ok(age < 300, `feed is ${age}s old`);
    assert.ok(u.price > 0);
    console.log(`  ${cluster} slot ${r.context.slot}: SOL/USD ${u.price.toFixed(4)}, ${age}s old`);
  });
}

test("the devnet test USDC mint exists with 6 decimals", async () => {
  const r = await rpc("devnet", "getAccountInfo", [DEVNET_USDC, { encoding: "jsonParsed" }]);
  assert.equal(r.value.data.parsed.type, "mint");
  assert.equal(r.value.data.parsed.info.decimals, 6);
  console.log(`  devnet slot ${r.context.slot}: test USDC supply ${r.value.data.parsed.info.supply}`);
});
