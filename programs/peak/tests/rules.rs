//! Rule tests for the PEAK program, run against the compiled program in a
//! local Solana VM (LiteSVM). Each test name states the rule it proves.

use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    anchor_spl::token::spl_token,
    litesvm::LiteSVM,
    peak::{ConfigParams, Market, Side},
    solana_account::Account,
    solana_clock::Clock,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_program_pack::Pack,
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const T0_HOUR: i64 = 500_000; // an arbitrary clock hour (unix time / 3600)
const USDC: u64 = 1_000_000;
const APP: u32 = 730;

struct Env {
    svm: LiteSVM,
    admin: Keypair,
    keeper: Keypair,
    mint: Pubkey,
    hour: i64,
}

fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &peak::id()).0
}
fn config() -> Pubkey { pda(&[b"config"]) }
fn vault() -> Pubkey { pda(&[b"vault"]) }
fn lp_mint() -> Pubkey { pda(&[b"lp"]) }
fn market() -> Pubkey { pda(&[b"market", &APP.to_le_bytes()]) }
fn position(owner: &Pubkey, side: Side) -> Pubkey {
    pda(&[b"position", market().as_ref(), owner.as_ref(), &[side as u8]])
}

fn params(keeper: Pubkey) -> ConfigParams {
    ConfigParams {
        keeper,
        max_leverage_bps: 30_000,     // 3x
        maintenance_bps: 1_000,       // 10% of size
        open_fee_bps: 10,             // 0.1%
        liquidation_fee_bps: 100,     // 1% of size
        max_profit_bps: 10_000,       // a position can win at most its own size
        max_jump_bps: 3_000,          // 30% in one hour is held
        funding_bps_per_day: 100,     // 1% a day at full imbalance
        min_samples: 3,
        max_staleness_secs: 7_200,
    }
}

impl Env {
    fn new() -> Self {
        let mut svm = LiteSVM::new();
        let bytes = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/peak.so"));
        svm.add_program(peak::id(), bytes).unwrap();
        let admin = Keypair::new();
        let keeper = Keypair::new();
        svm.airdrop(&admin.pubkey(), 10_000_000_000).unwrap();
        svm.airdrop(&keeper.pubkey(), 1_000_000_000).unwrap();
        let mint = Pubkey::new_unique();
        let mut m = spl_token::state::Mint::default();
        m.decimals = 6;
        m.is_initialized = true;
        let mut data = vec![0u8; spl_token::state::Mint::LEN];
        m.pack_into_slice(&mut data);
        let lamports = svm.minimum_balance_for_rent_exemption(data.len());
        svm.set_account(mint, Account { lamports, data, owner: spl_token::ID, executable: false, rent_epoch: 0 }).unwrap();
        let mut env = Env { svm, admin, keeper, mint, hour: T0_HOUR };
        env.set_time(T0_HOUR * 3600 + 60);
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::InitConfig { p: params(env.keeper.pubkey()) }.data(),
            peak::accounts::InitConfig {
                admin: env.admin.pubkey(),
                config: config(),
                collateral_mint: mint,
                vault: vault(),
                lp_mint: lp_mint(),
                token_program: spl_token::ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        let admin = env.admin.insecure_clone();
        env.send(ix, &[&admin]).unwrap();
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::ListMarket { app_id: APP }.data(),
            peak::accounts::ListMarket {
                admin: env.admin.pubkey(),
                config: config(),
                market: market(),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        env.send(ix, &[&admin]).unwrap();
        env
    }

    fn set_time(&mut self, unix: i64) {
        let mut c: Clock = self.svm.get_sysvar();
        c.unix_timestamp = unix;
        self.svm.set_sysvar(&c);
    }

    fn send(&mut self, ix: Instruction, signers: &[&Keypair]) -> Result<(), String> {
        self.svm.expire_blockhash();
        let bh = self.svm.latest_blockhash();
        let msg = Message::new_with_blockhash(&[ix], Some(&signers[0].pubkey()), &bh);
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
        self.svm.send_transaction(tx).map(|_| ()).map_err(|e| e.meta.logs.join("\n"))
    }

    fn token_account(&mut self, owner: &Pubkey, mint: Pubkey, amount: u64) -> Pubkey {
        let addr = Pubkey::new_unique();
        let mut a = spl_token::state::Account::default();
        a.mint = mint;
        a.owner = *owner;
        a.amount = amount;
        a.state = spl_token::state::AccountState::Initialized;
        let mut data = vec![0u8; spl_token::state::Account::LEN];
        a.pack_into_slice(&mut data);
        let lamports = self.svm.minimum_balance_for_rent_exemption(data.len());
        self.svm.set_account(addr, Account { lamports, data, owner: spl_token::ID, executable: false, rent_epoch: 0 }).unwrap();
        addr
    }

    fn balance(&self, token: &Pubkey) -> u64 {
        spl_token::state::Account::unpack(&self.svm.get_account(token).unwrap().data).unwrap().amount
    }

    fn user(&mut self, usdc: u64) -> (Keypair, Pubkey) {
        let k = Keypair::new();
        self.svm.airdrop(&k.pubkey(), 1_000_000_000).unwrap();
        let t = self.token_account(&k.pubkey(), self.mint, usdc);
        (k, t)
    }

    fn market(&self) -> Market {
        let data = self.svm.get_account(&market()).unwrap().data;
        Market::try_deserialize(&mut data.as_slice()).unwrap()
    }

    /// Advance one clock hour and post that hour's sample as the keeper.
    fn sample(&mut self, players: u64) -> Result<(), String> {
        self.hour += 1;
        self.set_time(self.hour * 3600 + 60);
        let keeper = self.keeper.insecure_clone();
        self.post(&keeper, self.hour, players)
    }

    fn post(&mut self, signer: &Keypair, hour: i64, players: u64) -> Result<(), String> {
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::PostSample { hour, players }.data(),
            peak::accounts::PostSample { keeper: signer.pubkey(), config: config(), market: market() }.to_account_metas(None),
        );
        self.send(ix, &[signer])
    }

    fn deposit(&mut self, lp: &Keypair, token: Pubkey, lp_token: Pubkey, amount: u64) -> Result<(), String> {
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::DepositLiquidity { amount }.data(),
            self.liq_accounts(lp, token, lp_token),
        );
        self.send(ix, &[lp])
    }

    fn withdraw(&mut self, lp: &Keypair, token: Pubkey, lp_token: Pubkey, shares: u64) -> Result<(), String> {
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::WithdrawLiquidity { shares }.data(),
            self.liq_accounts(lp, token, lp_token),
        );
        self.send(ix, &[lp])
    }

    fn liq_accounts(&self, lp: &Keypair, token: Pubkey, lp_token: Pubkey) -> Vec<anchor_lang::solana_program::instruction::AccountMeta> {
        peak::accounts::Liquidity {
            owner: lp.pubkey(),
            config: config(),
            vault: vault(),
            lp_mint: lp_mint(),
            owner_token: token,
            owner_lp: lp_token,
            token_program: spl_token::ID,
        }
        .to_account_metas(None)
    }

    fn open(&mut self, who: &Keypair, token: Pubkey, side: Side, collateral: u64, leverage_bps: u64) -> Result<(), String> {
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::OpenPosition { side, collateral, leverage_bps }.data(),
            peak::accounts::OpenPosition {
                owner: who.pubkey(),
                config: config(),
                market: market(),
                position: position(&who.pubkey(), side),
                vault: vault(),
                owner_token: token,
                token_program: spl_token::ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[who])
    }

    fn close(&mut self, who: &Keypair, token: Pubkey, side: Side) -> Result<(), String> {
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::ClosePosition {}.data(),
            peak::accounts::ClosePosition {
                owner: who.pubkey(),
                config: config(),
                market: market(),
                position: position(&who.pubkey(), side),
                vault: vault(),
                owner_token: token,
                token_program: spl_token::ID,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[who])
    }

    fn liquidate(&mut self, liquidator: &Keypair, liq_token: Pubkey, owner: &Pubkey, owner_token: Pubkey, side: Side) -> Result<(), String> {
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::Liquidate {}.data(),
            peak::accounts::Liquidate {
                liquidator: liquidator.pubkey(),
                owner: *owner,
                config: config(),
                market: market(),
                position: position(owner, side),
                vault: vault(),
                owner_token,
                liquidator_token: liq_token,
                token_program: spl_token::ID,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[liquidator])
    }

    /// A ready index at `players` and a pool funded with `pool` USDC.
    fn ready(players: u64, pool: u64) -> Self {
        let mut env = Env::new();
        for _ in 0..3 {
            env.sample(players).unwrap();
        }
        let (lp, t) = env.user(pool);
        let lpt = env.token_account(&lp.pubkey(), lp_mint(), 0);
        env.deposit(&lp, t, lpt, pool).unwrap();
        env
    }
}

fn err_has(r: Result<(), String>, code: &str) {
    let logs = r.expect_err("expected the program to refuse");
    assert!(logs.contains(code), "expected {code}, logs:\n{logs}");
}

#[test]
fn index_is_the_mean_of_accepted_hourly_samples_once_enough_exist() {
    let mut env = Env::new();
    env.sample(1_000_000).unwrap();
    env.sample(1_100_000).unwrap();
    assert_eq!(env.market().index, 0, "two samples must not quote an index");
    env.sample(1_200_000).unwrap();
    assert_eq!(env.market().index, 1_100_000);
}

#[test]
fn only_the_keeper_can_post_a_sample() {
    let mut env = Env::new();
    let stranger = Keypair::new();
    env.svm.airdrop(&stranger.pubkey(), 1_000_000_000).unwrap();
    env.hour += 1;
    env.set_time(env.hour * 3600 + 60);
    err_has(env.post(&stranger, env.hour, 1_000_000), "NotKeeper");
}

#[test]
fn a_sample_for_the_same_hour_or_a_future_hour_is_refused() {
    let mut env = Env::new();
    env.sample(1_000_000).unwrap();
    let keeper = env.keeper.insecure_clone();
    err_has(env.post(&keeper, env.hour, 1_000_001), "HourNotNewer");
    err_has(env.post(&keeper, env.hour + 5, 1_000_001), "HourInFuture");
}

#[test]
fn a_one_hour_spike_is_held_and_blocks_trading_until_the_next_hour_settles_it() {
    let mut env = Env::ready(100_000, 1_000 * USDC);
    env.sample(300_000).unwrap(); // +200% in an hour: held
    let m = env.market();
    assert_eq!(m.held, 300_000);
    assert_eq!(m.index, 100_000, "a held sample must not move the index");
    let (t, tt) = env.user(100 * USDC);
    err_has(env.open(&t, tt, Side::Long, 100 * USDC, 20_000), "SampleHeld");
    env.sample(102_000).unwrap(); // back near normal: the spike is dropped
    let m = env.market();
    assert_eq!(m.held, 0);
    assert_eq!(m.index, (100_000 * 3 + 102_000) / 4);
}

#[test]
fn a_long_is_paid_its_share_of_the_rise_in_players() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (t, tt) = env.user(100 * USDC);
    env.open(&t, tt, Side::Long, 100 * USDC, 20_000).unwrap(); // 2x
    // three more hours at 130,000: index (100k*3 + 130k*3) / 6 = 115,000, +15%
    for _ in 0..3 {
        env.sample(130_000).unwrap();
    }
    assert_eq!(env.market().index, 115_000);
    env.close(&t, tt, Side::Long).unwrap();
    // posted 99.9 after the 0.1% fee, size 199.8, +15% = +29.97.
    // Only longs are open, so they pay the full 1%/day on 199.8 for 3 hours = 0.24975.
    // 99.9 + 29.97 - 0.24975 = 129.62025 (one unit of rounding from hourly accrual)
    let got = env.balance(&tt);
    assert!(got.abs_diff(129_620_250) <= 2, "got {got}");
}

#[test]
fn a_short_is_paid_when_players_leave() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (t, tt) = env.user(100 * USDC);
    env.open(&t, tt, Side::Short, 100 * USDC, 10_000).unwrap(); // 1x
    for _ in 0..3 {
        env.sample(80_000).unwrap();
    }
    assert_eq!(env.market().index, 90_000);
    env.close(&t, tt, Side::Short).unwrap();
    // size 99.9, -10% pays +9.99; shorts alone pay 1%/day on 99.9 for 3 hours = 0.124875
    let got = env.balance(&tt);
    assert!(got.abs_diff(109_765_125) <= 2, "got {got}");
}

#[test]
fn profit_never_exceeds_the_reserve_the_pool_set_aside() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (t, tt) = env.user(100 * USDC);
    env.open(&t, tt, Side::Long, 100 * USDC, 10_000).unwrap();
    let mut p = 100_000u64;
    for _ in 0..30 {
        p = p * 125 / 100; // each step under the 30% breaker
        env.sample(p).unwrap();
    }
    assert!(env.market().index > 300_000);
    env.close(&t, tt, Side::Long).unwrap();
    // posted 99.9, size 99.9, profit capped at 100% of size: at most 199.8 back
    assert!(env.balance(&tt) <= 199_800_000, "paid {}", env.balance(&tt));
}

#[test]
fn a_position_the_pool_cannot_cover_is_refused() {
    let mut env = Env::ready(100_000, 100 * USDC);
    let (t, tt) = env.user(1_000 * USDC);
    err_has(env.open(&t, tt, Side::Long, 1_000 * USDC, 30_000), "PoolTooSmall");
}

#[test]
fn liquidity_backing_open_positions_cannot_be_withdrawn() {
    let mut env = Env::new();
    for _ in 0..3 {
        env.sample(100_000).unwrap();
    }
    let (lp, t) = env.user(1_000 * USDC);
    let lpt = env.token_account(&lp.pubkey(), lp_mint(), 0);
    env.deposit(&lp, t, lpt, 1_000 * USDC).unwrap();
    let (tr, trt) = env.user(400 * USDC);
    env.open(&tr, trt, Side::Long, 400 * USDC, 20_000).unwrap(); // reserves ~799
    err_has(env.withdraw(&lp, t, lpt, 1_000 * USDC), "LiquidityReserved");
    env.withdraw(&lp, t, lpt, 100 * USDC).unwrap();
}

#[test]
fn trading_stops_when_the_index_goes_stale() {
    let mut env = Env::ready(100_000, 1_000 * USDC);
    env.set_time(env.hour * 3600 + 3 * 3600);
    let (t, tt) = env.user(100 * USDC);
    err_has(env.open(&t, tt, Side::Long, 100 * USDC, 10_000), "IndexStale");
}

#[test]
fn a_healthy_position_cannot_be_liquidated() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (t, tt) = env.user(100 * USDC);
    env.open(&t, tt, Side::Long, 100 * USDC, 30_000).unwrap();
    let (liq, lt) = env.user(0);
    err_has(env.liquidate(&liq, lt, &t.pubkey(), tt, Side::Long), "Healthy");
}

#[test]
fn liquidation_pays_the_liquidator_a_fee_and_returns_the_rest_to_the_trader() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (t, tt) = env.user(100 * USDC);
    env.open(&t, tt, Side::Long, 100 * USDC, 30_000).unwrap(); // 3x, size 299.7
    // three hours at 76,000: index (100k*3 + 76k*3) / 6 = 88,000, -12%
    for _ in 0..3 {
        env.sample(76_000).unwrap();
    }
    assert_eq!(env.market().index, 88_000);
    // equity = 99.9 - 299.7*12% = 63.9, above 10% of size (29.97): still healthy
    let (liq, lt) = env.user(0);
    err_has(env.liquidate(&liq, lt, &t.pubkey(), tt, Side::Long), "Healthy");
    // six hours at 55,000: index (300k + 228k + 330k) / 12 = 71,500, -28.5%
    for _ in 0..6 {
        env.sample(55_000).unwrap();
    }
    assert_eq!(env.market().index, 71_500);
    // equity = 99.9 - 299.7*28.5% = 14.5 (less funding), under 29.97
    env.liquidate(&liq, lt, &t.pubkey(), tt, Side::Long).unwrap();
    let fee = env.balance(&lt);
    let back = env.balance(&tt);
    assert!(fee > 0 && fee <= 2_997_000, "liquidator got {fee}");
    assert!(back > 0, "trader got nothing back");
    assert!(env.svm.get_account(&position(&t.pubkey(), Side::Long)).map_or(true, |a| a.lamports == 0));
}

#[test]
fn the_heavier_side_pays_funding_and_a_balanced_book_pays_none() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (a, at) = env.user(100 * USDC);
    let (b, bt) = env.user(100 * USDC);
    env.open(&a, at, Side::Long, 100 * USDC, 10_000).unwrap();
    env.open(&b, bt, Side::Short, 100 * USDC, 10_000).unwrap();
    for _ in 0..24 {
        env.sample(100_000).unwrap();
    }
    let m = env.market();
    assert_eq!(m.cum_funding_long, 0);
    assert_eq!(m.cum_funding_short, 0);
    env.close(&b, bt, Side::Short).unwrap();
    for _ in 0..24 {
        env.sample(100_000).unwrap();
    }
    let m = env.market();
    // one day with only longs open: they owe 1% of size
    assert!(m.cum_funding_long > 0 && m.cum_funding_short == 0);
    env.close(&a, at, Side::Long).unwrap();
    let got = env.balance(&at);
    assert!(got < 99_900_000 && got > 98_800_000, "got {got}");
}
