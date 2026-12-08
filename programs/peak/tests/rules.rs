//! Rule tests for the PEAK program, run against the compiled program in a
//! local Solana VM (LiteSVM). Each test name states the rule it proves.

use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{
            instruction::{AccountMeta, Instruction},
            system_program,
        },
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    anchor_spl::token::spl_token,
    litesvm::LiteSVM,
    peak::{ConfigParams, Guard, Market, Position, Side, Status, MAX_KEEPERS},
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
    keepers: Vec<Keypair>,
    mint: Pubkey,
    hour: i64,
    markets: Vec<u32>,
}

fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &peak::id()).0
}
fn config() -> Pubkey { pda(&[b"config"]) }
fn vault() -> Pubkey { pda(&[b"vault"]) }
fn lp_mint() -> Pubkey { pda(&[b"lp"]) }
fn market_of(app: u32) -> Pubkey { pda(&[b"market", &app.to_le_bytes()]) }
fn market() -> Pubkey { market_of(APP) }
fn guard_of(app: u32) -> Pubkey { pda(&[b"guard", &app.to_le_bytes()]) }
fn guard() -> Pubkey { guard_of(APP) }
fn position(owner: &Pubkey, id: u64) -> Pubkey {
    pda(&[b"position", market().as_ref(), owner.as_ref(), &id.to_le_bytes()])
}

/// The configuration every test starts from; a test may change any field.
fn params(keepers: &[Keypair]) -> ConfigParams {
    let mut ks = [Pubkey::default(); MAX_KEEPERS];
    for (i, k) in keepers.iter().enumerate() {
        ks[i] = k.pubkey();
    }
    ConfigParams {
        keepers: ks,
        keeper_count: keepers.len() as u8,
        quorum: 2,                     // two of three keepers must agree
        vote_tolerance_bps: 500,       // within 5% of the median
        max_leverage_bps: 30_000,      // 3x
        maintenance_bps: 1_000,        // 10% of size
        open_fee_bps: 10,              // 0.1%
        liquidation_fee_bps: 100,      // 1% of size
        max_profit_bps: 10_000,        // a position can win at most its own size
        max_jump_bps: 3_000,           // 30% in one hour is held
        funding_bps_per_day: 100,      // 1% a day at full imbalance
        skew_scale: 1_000_000_000 * USDC, // premium is a rounding error unless a test lowers this
        max_premium_bps: 2_000,        // premium never above 20% either way
        trend_hours: 3,                // compare the last 3 hours with the same 3 a day earlier
        max_trend_bps: 2_000,          // target within 20% of the 24h mean
        drift_hours: 24,               // drift funding spreads the target gap over a day
        oi_per_player: USDC,           // 1 USDC of open interest per player in the index
        min_samples: 3,
        max_staleness_secs: 7_200,
    }
}

impl Env {
    fn new() -> Self {
        Env::with(|_| {})
    }

    fn with(tweak: impl FnOnce(&mut ConfigParams)) -> Self {
        let mut svm = LiteSVM::new();
        let bytes = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/peak.so"));
        svm.add_program(peak::id(), bytes).unwrap();
        let admin = Keypair::new();
        let keepers: Vec<Keypair> = (0..3).map(|_| Keypair::new()).collect();
        svm.airdrop(&admin.pubkey(), 10_000_000_000).unwrap();
        for k in &keepers {
            svm.airdrop(&k.pubkey(), 1_000_000_000).unwrap();
        }
        let mint = Pubkey::new_unique();
        let mut m = spl_token::state::Mint::default();
        m.decimals = 6;
        m.is_initialized = true;
        let mut data = vec![0u8; spl_token::state::Mint::LEN];
        m.pack_into_slice(&mut data);
        let lamports = svm.minimum_balance_for_rent_exemption(data.len());
        svm.set_account(mint, Account { lamports, data, owner: spl_token::ID, executable: false, rent_epoch: 0 }).unwrap();
        let mut p = params(&keepers);
        tweak(&mut p);
        let mut env = Env { svm, admin, keepers, mint, hour: T0_HOUR, markets: vec![] };
        env.set_time(T0_HOUR * 3600 + 60);
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::InitConfig { p }.data(),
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
        env.list(APP).unwrap();
        env
    }

    fn list(&mut self, app: u32) -> Result<(), String> {
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::ListMarket { app_id: app }.data(),
            peak::accounts::ListMarket { admin: self.admin.pubkey(), config: config(), market: market_of(app), system_program: system_program::ID }
                .to_account_metas(None),
        );
        let admin = self.admin.insecure_clone();
        self.send(ix, &[&admin])?;
        self.markets.push(app);
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::InitGuard {}.data(),
            peak::accounts::InitGuard { payer: self.admin.pubkey(), market: market_of(app), guard: guard_of(app), system_program: system_program::ID }
                .to_account_metas(None),
        );
        self.send(ix, &[&admin])
    }

    /// Keeper `k` votes to pause new positions until `until_hour` (0 withdraws).
    fn pause_vote(&mut self, k: usize, until_hour: i64) -> Result<(), String> {
        let keeper = self.keepers[k].insecure_clone();
        self.pause_as(&keeper, until_hour)
    }

    fn pause_as(&mut self, signer: &Keypair, until_hour: i64) -> Result<(), String> {
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::PostEvent { until_hour }.data(),
            peak::accounts::PostEvent { keeper: signer.pubkey(), config: config(), guard: guard() }.to_account_metas(None),
        );
        self.send(ix, &[signer])
    }

    fn guard(&self) -> Guard {
        let data = self.svm.get_account(&guard()).unwrap().data;
        Guard::try_deserialize(&mut data.as_slice()).unwrap()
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

    fn position(&self, owner: &Pubkey, id: u64) -> Position {
        let data = self.svm.get_account(&position(owner, id)).unwrap().data;
        Position::try_deserialize(&mut data.as_slice()).unwrap()
    }

    fn advance_hour(&mut self) {
        self.hour += 1;
        self.set_time(self.hour * 3600 + 60);
    }

    /// Advance one clock hour; keepers 0 and 1 both post `players`.
    fn sample(&mut self, players: u64) -> Result<(), String> {
        self.advance_hour();
        self.vote(0, self.hour, players)?;
        self.vote(1, self.hour, players)
    }

    fn vote(&mut self, k: usize, hour: i64, players: u64) -> Result<(), String> {
        let keeper = self.keepers[k].insecure_clone();
        self.post_as(&keeper, hour, players)
    }

    fn post_as(&mut self, signer: &Keypair, hour: i64, players: u64) -> Result<(), String> {
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::PostSample { hour, players }.data(),
            peak::accounts::PostSample { keeper: signer.pubkey(), config: config(), market: market() }.to_account_metas(None),
        );
        self.send(ix, &[signer])
    }

    fn liq_ix(&self, lp: &Keypair, token: Pubkey, lp_token: Pubkey, data: Vec<u8>, markets: &[Pubkey]) -> Instruction {
        let mut metas = peak::accounts::Liquidity {
            owner: lp.pubkey(),
            config: config(),
            vault: vault(),
            lp_mint: lp_mint(),
            owner_token: token,
            owner_lp: lp_token,
            token_program: spl_token::ID,
        }
        .to_account_metas(None);
        metas.extend(markets.iter().map(|m| AccountMeta::new_readonly(*m, false)));
        Instruction::new_with_bytes(peak::id(), &data, metas)
    }

    fn all_markets(&self) -> Vec<Pubkey> {
        self.markets.iter().map(|a| market_of(*a)).collect()
    }

    fn deposit(&mut self, lp: &Keypair, token: Pubkey, lp_token: Pubkey, amount: u64) -> Result<(), String> {
        let ms = self.all_markets();
        let ix = self.liq_ix(lp, token, lp_token, peak::instruction::DepositLiquidity { amount }.data(), &ms);
        self.send(ix, &[lp])
    }

    fn withdraw(&mut self, lp: &Keypair, token: Pubkey, lp_token: Pubkey, shares: u64) -> Result<(), String> {
        let ms = self.all_markets();
        let ix = self.liq_ix(lp, token, lp_token, peak::instruction::WithdrawLiquidity { shares }.data(), &ms);
        self.send(ix, &[lp])
    }

    fn open(&mut self, who: &Keypair, token: Pubkey, id: u64, side: Side, collateral: u64, leverage_bps: u64) -> Result<(), String> {
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::OpenPosition { id, side, collateral, leverage_bps }.data(),
            peak::accounts::OpenPosition {
                owner: who.pubkey(),
                config: config(),
                market: market(),
                guard: guard(),
                position: position(&who.pubkey(), id),
                vault: vault(),
                owner_token: token,
                token_program: spl_token::ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[who])
    }

    /// Anyone may crank a fill; keeper 0 does it here.
    fn fill(&mut self, owner: &Pubkey, id: u64) -> Result<(), String> {
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::FillPosition {}.data(),
            peak::accounts::Crank { cranker: self.keepers[0].pubkey(), config: config(), market: market(), guard: guard(), position: position(owner, id) }
                .to_account_metas(None),
        );
        let k = self.keepers[0].insecure_clone();
        self.send(ix, &[&k])
    }

    fn cancel(&mut self, who: &Keypair, token: Pubkey, id: u64) -> Result<(), String> {
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::CancelOrder {}.data(),
            peak::accounts::CancelOrder {
                owner: who.pubkey(),
                config: config(),
                market: market(),
                position: position(&who.pubkey(), id),
                vault: vault(),
                owner_token: token,
                token_program: spl_token::ID,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[who])
    }

    fn close(&mut self, who: &Keypair, id: u64) -> Result<(), String> {
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::ClosePosition {}.data(),
            peak::accounts::RequestClose { owner: who.pubkey(), market: market(), position: position(&who.pubkey(), id) }
                .to_account_metas(None),
        );
        self.send(ix, &[who])
    }

    fn settle(&mut self, owner: &Pubkey, token: Pubkey, id: u64) -> Result<(), String> {
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::SettlePosition {}.data(),
            peak::accounts::Settle {
                cranker: self.keepers[0].pubkey(),
                owner: *owner,
                config: config(),
                market: market(),
                position: position(owner, id),
                vault: vault(),
                owner_token: token,
                token_program: spl_token::ID,
            }
            .to_account_metas(None),
        );
        let k = self.keepers[0].insecure_clone();
        self.send(ix, &[&k])
    }

    fn liquidate(&mut self, liquidator: &Keypair, liq_token: Pubkey, owner: &Pubkey, owner_token: Pubkey, id: u64) -> Result<(), String> {
        let ix = Instruction::new_with_bytes(
            peak::id(),
            &peak::instruction::Liquidate {}.data(),
            peak::accounts::Liquidate {
                liquidator: liquidator.pubkey(),
                owner: *owner,
                config: config(),
                market: market(),
                position: position(owner, id),
                vault: vault(),
                owner_token,
                liquidator_token: liq_token,
                token_program: spl_token::ID,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[liquidator])
    }

    /// Place an order, post the next hour at `players`, fill it.
    fn open_filled(&mut self, who: &Keypair, token: Pubkey, id: u64, side: Side, collateral: u64, leverage_bps: u64, players: u64) {
        self.open(who, token, id, side, collateral, leverage_bps).unwrap();
        self.sample(players).unwrap();
        self.fill(&who.pubkey(), id).unwrap();
    }

    /// Ask out, post the next hour at `players`, settle.
    fn close_settled(&mut self, who: &Keypair, token: Pubkey, id: u64, players: u64) {
        self.close(who, id).unwrap();
        self.sample(players).unwrap();
        self.settle(&who.pubkey(), token, id).unwrap();
    }

    /// Add an LP with `amount`; returns (lp, token account, LP-share account).
    fn lp(&mut self, amount: u64) -> (Keypair, Pubkey, Pubkey) {
        let (lp, t) = self.user(amount);
        let lpt = self.token_account(&lp.pubkey(), lp_mint(), 0);
        self.deposit(&lp, t, lpt, amount).unwrap();
        (lp, t, lpt)
    }

    /// A ready index at `players` and a pool funded with `pool` USDC.
    fn ready(players: u64, pool: u64) -> Self {
        let mut env = Env::new();
        for _ in 0..3 {
            env.sample(players).unwrap();
        }
        env.lp(pool);
        env
    }
}

fn err_has(r: Result<(), String>, code: &str) {
    let logs = r.expect_err("expected the program to refuse");
    assert!(logs.contains(code), "expected {code}, logs:\n{logs}");
}

// ------------------------------------------------------------ the index and keepers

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
fn one_keeper_alone_cannot_move_the_index() {
    let mut env = Env::new();
    for _ in 0..3 {
        env.sample(100_000).unwrap();
    }
    env.advance_hour();
    env.vote(0, env.hour, 125_000).unwrap();
    let m = env.market();
    assert_eq!(m.index, 100_000);
    assert_eq!(m.last_hour, env.hour - 1, "the hour must not count on one vote");
}

#[test]
fn a_lying_keeper_is_outvoted_by_the_median() {
    let mut env = Env::new();
    for _ in 0..3 {
        env.sample(100_000).unwrap();
    }
    env.advance_hour();
    env.vote(0, env.hour, 100_000).unwrap();
    env.vote(2, env.hour, 125_000).unwrap(); // the liar: two votes that disagree do not count
    assert_eq!(env.market().last_hour, env.hour - 1);
    env.vote(1, env.hour, 101_000).unwrap(); // median of 100k, 101k, 125k is 101k; two agree
    let m = env.market();
    assert_eq!(m.last_hour, env.hour);
    assert_eq!(m.last_accepted, 101_000);
}

#[test]
fn a_keeper_cannot_vote_twice_or_be_a_stranger() {
    let mut env = Env::new();
    env.advance_hour();
    env.vote(0, env.hour, 100_000).unwrap();
    err_has(env.vote(0, env.hour, 100_000), "AlreadyVoted");
    let stranger = Keypair::new();
    env.svm.airdrop(&stranger.pubkey(), 1_000_000_000).unwrap();
    err_has(env.post_as(&stranger, env.hour, 100_000), "NotKeeper");
}

#[test]
fn a_sample_for_the_same_hour_or_a_future_hour_is_refused() {
    let mut env = Env::new();
    env.sample(1_000_000).unwrap();
    err_has(env.vote(2, env.hour, 1_000_001), "HourNotNewer");
    err_has(env.vote(2, env.hour + 5, 1_000_001), "HourInFuture");
}

#[test]
fn a_one_hour_spike_is_held_and_blocks_trading_until_the_next_hour_settles_it() {
    let mut env = Env::ready(100_000, 1_000 * USDC);
    env.sample(300_000).unwrap(); // +200% in an hour: held
    let m = env.market();
    assert_eq!(m.held, 300_000);
    assert_eq!(m.index, 100_000, "a held sample must not move the index");
    let (t, tt) = env.user(100 * USDC);
    err_has(env.open(&t, tt, 1, Side::Long, 100 * USDC, 20_000), "SampleHeld");
    env.sample(102_000).unwrap(); // back near normal: the spike is dropped
    let m = env.market();
    assert_eq!(m.held, 0);
    assert_eq!(m.index, (100_000 * 3 + 102_000) / 4);
}

#[test]
fn riding_a_trend_anyone_can_see_earns_about_nothing() {
    let mut env = Env::new();
    for _ in 0..24 {
        env.sample(100_000).unwrap(); // yesterday
    }
    for _ in 0..3 {
        env.sample(110_000).unwrap(); // the last three hours run 10% above the same hours yesterday
    }
    let m = env.market();
    // 24h mean: 21 hours at 100k and 3 at 110k = 101,250. The chart says the
    // mean is heading 10% higher as yesterday's hours drop out: 111,375.
    assert_eq!(m.index, 101_250);
    assert_eq!(m.projected, 111_375);
    env.lp(10_000 * USDC);
    let (a, at) = env.user(100 * USDC);
    let (b, bt) = env.user(100 * USDC);
    env.open(&a, at, 1, Side::Long, 100 * USDC, 10_000).unwrap();
    env.open(&b, bt, 1, Side::Short, 100 * USDC, 10_000).unwrap();
    env.sample(110_000).unwrap();
    env.fill(&a.pubkey(), 1).unwrap();
    env.fill(&b.pubkey(), 1).unwrap();
    let entry = env.market().index;
    for _ in 0..5 {
        env.sample(110_000).unwrap(); // players stay up; the mean climbs as predicted
    }
    env.close(&a, 1).unwrap();
    env.close(&b, 1).unwrap();
    env.sample(110_000).unwrap();
    let exit = env.market().index;
    env.settle(&a.pubkey(), at, 1).unwrap();
    env.settle(&b.pubkey(), bt, 1).unwrap();
    // the index rose ~2.4%, which a long on the plain mean would have pocketed
    let rise = 99_900_000 * (exit - entry) / entry;
    assert!(rise > 2_000_000, "rise {rise}");
    let long = env.balance(&at) as i64 - 99_900_000;
    let short = env.balance(&bt) as i64 - 99_900_000;
    println!("index {entry} -> {exit}: plain-mean long would make {rise}; with drift funding long {long}, short {short} (micro-USDC)");
    assert!(long.abs() < rise as i64 / 4, "long kept {long} of a {rise} rise");
    assert_eq!(long, -short, "drift funding passes from one side to the other");
}

#[test]
fn the_drift_target_ignores_the_daily_cycle() {
    let mut env = Env::new();
    let cycle = |h: i64| 100_000 + (((h % 24) as i64 - 12).abs() as u64) * 2_000; // night low, evening high
    for _ in 0..48 {
        let h = env.hour + 1;
        env.sample(cycle(h)).unwrap();
    }
    let m = env.market();
    assert_eq!(m.projected, m.index, "same hours compared with the same hours: no trend from the clock");
    assert_eq!(m.cum_drift, 0, "and so no drift funding");
}

// ------------------------------------------------------------ orders and prices

#[test]
fn an_order_fills_at_the_next_hours_price_not_the_one_the_trader_saw() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (t, tt) = env.user(100 * USDC);
    env.open(&t, tt, 1, Side::Long, 100 * USDC, 10_000).unwrap();
    err_has(env.fill(&t.pubkey(), 1), "WaitForNextHour");
    assert_eq!(env.position(&t.pubkey(), 1).status, Status::Pending);
    env.sample(130_000).unwrap(); // index (100k*3 + 130k) / 4 = 107,500
    env.fill(&t.pubkey(), 1).unwrap();
    let pos = env.position(&t.pubkey(), 1);
    assert_eq!(pos.status, Status::Open);
    assert_eq!(pos.entry_price / 1_000_000, 107_500, "filled at {}", pos.entry_price);
}

#[test]
fn closing_also_waits_for_the_next_hour() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (t, tt) = env.user(100 * USDC);
    env.open_filled(&t, tt, 1, Side::Long, 100 * USDC, 10_000, 100_000);
    env.close(&t, 1).unwrap();
    err_has(env.settle(&t.pubkey(), tt, 1), "WaitForNextHour");
    env.sample(100_000).unwrap();
    env.settle(&t.pubkey(), tt, 1).unwrap();
}

#[test]
fn an_unfilled_order_can_be_cancelled_for_its_collateral() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (t, tt) = env.user(100 * USDC);
    env.open(&t, tt, 1, Side::Long, 100 * USDC, 20_000).unwrap();
    env.cancel(&t, tt, 1).unwrap();
    assert_eq!(env.balance(&tt), 99_900_000, "posted collateral back, 0.1% fee kept");
}

#[test]
fn one_owner_can_hold_several_positions_in_one_market() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (t, tt) = env.user(300 * USDC);
    env.open(&t, tt, 1, Side::Long, 100 * USDC, 10_000).unwrap();
    env.open(&t, tt, 2, Side::Long, 100 * USDC, 20_000).unwrap();
    env.open(&t, tt, 3, Side::Short, 100 * USDC, 10_000).unwrap();
    env.sample(100_000).unwrap();
    for id in 1..=3 {
        env.fill(&t.pubkey(), id).unwrap();
    }
    let m = env.market();
    assert_eq!(m.oi_long, 99_900_000 + 199_800_000);
    assert_eq!(m.oi_short, 99_900_000);
}

#[test]
fn joining_the_crowded_side_costs_more_than_joining_first() {
    let mut env = Env::with(|p| p.skew_scale = 1_000 * USDC); // premium would reach 100% at 1,000 USDC of skew
    for _ in 0..3 {
        env.sample(100_000).unwrap();
    }
    env.lp(10_000 * USDC);
    let (a, at) = env.user(100 * USDC);
    let (b, bt) = env.user(100 * USDC);
    let (c, ct) = env.user(100 * USDC);
    env.open(&a, at, 1, Side::Long, 100 * USDC, 10_000).unwrap();
    env.open(&b, bt, 1, Side::Long, 100 * USDC, 10_000).unwrap();
    env.open(&c, ct, 1, Side::Short, 100 * USDC, 10_000).unwrap();
    env.sample(100_000).unwrap();
    env.fill(&a.pubkey(), 1).unwrap();
    env.fill(&b.pubkey(), 1).unwrap();
    env.fill(&c.pubkey(), 1).unwrap();
    let pa = env.position(&a.pubkey(), 1).entry_price;
    let pb = env.position(&b.pubkey(), 1).entry_price;
    let pc = env.position(&c.pubkey(), 1).entry_price;
    assert_eq!(pa, 104_995_000_000); // A adds 99.9 to a flat book: average skew 49.95 -> +4.995%
    assert_eq!(pb, 114_985_000_000); // B joins 99.9 already long: average 149.85 -> +14.985%
    assert_eq!(pc, 114_985_000_000); // C shorts into 199.8 of longs: sells at +14.985%
}

#[test]
fn the_premium_is_capped() {
    let mut env = Env::with(|p| {
        p.skew_scale = 100 * USDC;
        p.oi_per_player = 100 * USDC;
    });
    for _ in 0..3 {
        env.sample(100_000).unwrap();
    }
    env.lp(100_000 * USDC);
    let (a, at) = env.user(1_000 * USDC);
    env.open_filled(&a, at, 1, Side::Long, 1_000 * USDC, 10_000, 100_000);
    // uncapped this would be +499.5%; the cap holds it at +20%
    assert_eq!(env.position(&a.pubkey(), 1).entry_price, 120_000_000_000);
}

#[test]
fn open_interest_is_capped_by_the_player_count() {
    // 1,000 USDC of open interest per 1,000 players: 100,000 players allow 100 USDC
    let mut env = Env::with(|p| p.oi_per_player = 1_000);
    for _ in 0..3 {
        env.sample(100_000).unwrap();
    }
    env.lp(10_000 * USDC);
    let (t, tt) = env.user(1_000 * USDC);
    env.open(&t, tt, 1, Side::Long, 60 * USDC, 10_000).unwrap();
    err_has(env.open(&t, tt, 2, Side::Short, 60 * USDC, 10_000), "MarketFull");
}

// ------------------------------------------------------------ payouts

#[test]
fn a_long_is_paid_its_share_of_the_rise_in_players() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (t, tt) = env.user(100 * USDC);
    env.open_filled(&t, tt, 1, Side::Long, 100 * USDC, 20_000, 100_000); // 2x, fills at 100,000
    for _ in 0..3 {
        env.sample(130_000).unwrap();
    }
    env.close_settled(&t, tt, 1, 130_000); // 4 hours at 100k and 4 at 130k: index 115,000
    assert_eq!(env.market().index, 115_000);
    // posted 99.9, size 199.8, +15% = +29.97; only longs open, so they paid
    // 1%/day on 199.8 for 4 hours = 0.333. 99.9 + 29.97 - 0.333 = 129.537
    let got = env.balance(&tt);
    assert!(got.abs_diff(129_537_000) <= 5, "got {got}");
}

#[test]
fn a_short_is_paid_when_players_leave() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (t, tt) = env.user(100 * USDC);
    env.open_filled(&t, tt, 1, Side::Short, 100 * USDC, 10_000, 100_000);
    for _ in 0..3 {
        env.sample(80_000).unwrap();
    }
    env.close_settled(&t, tt, 1, 80_000);
    assert_eq!(env.market().index, 90_000);
    // size 99.9, -10% pays +9.99; shorts alone paid 1%/day on 99.9 for 4 hours = 0.1665
    let got = env.balance(&tt);
    assert!(got.abs_diff(109_723_500) <= 5, "got {got}");
}

#[test]
fn profit_never_exceeds_the_reserve_the_pool_set_aside() {
    let mut env = Env::with(|p| p.oi_per_player = 100 * USDC);
    for _ in 0..3 {
        env.sample(100_000).unwrap();
    }
    env.lp(10_000 * USDC);
    let (t, tt) = env.user(100 * USDC);
    env.open_filled(&t, tt, 1, Side::Long, 100 * USDC, 10_000, 100_000);
    let mut p = 100_000u64;
    for _ in 0..30 {
        p = p * 125 / 100; // each step under the 30% breaker
        env.sample(p).unwrap();
    }
    assert!(env.market().index > 300_000);
    env.close_settled(&t, tt, 1, p * 125 / 100);
    assert!(env.balance(&tt) <= 199_800_000, "paid {}", env.balance(&tt));
}

// ------------------------------------------------------------ the pool

#[test]
fn a_position_the_pool_cannot_cover_is_refused() {
    let mut env = Env::ready(100_000, 100 * USDC);
    let (t, tt) = env.user(1_000 * USDC);
    err_has(env.open(&t, tt, 1, Side::Long, 1_000 * USDC, 30_000), "PoolTooSmall");
}

#[test]
fn liquidity_backing_open_positions_cannot_be_withdrawn() {
    let mut env = Env::new();
    for _ in 0..3 {
        env.sample(100_000).unwrap();
    }
    let (lp, t, lpt) = env.lp(1_000 * USDC);
    let (tr, trt) = env.user(400 * USDC);
    env.open(&tr, trt, 1, Side::Long, 400 * USDC, 20_000).unwrap(); // reserves ~799 at once
    err_has(env.withdraw(&lp, t, lpt, 1_000 * USDC), "LiquidityReserved");
    env.withdraw(&lp, t, lpt, 100 * USDC).unwrap();
}

#[test]
fn an_lp_cannot_leave_ahead_of_a_loss_the_pool_already_carries() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (t, tt) = env.user(100 * USDC);
    env.open_filled(&t, tt, 1, Side::Long, 100 * USDC, 30_000, 100_000); // size 299.7
    for _ in 0..4 {
        env.sample(125_000).unwrap(); // index (400k + 500k) / 8 = 112,500: the trader is up ~37.5
    }
    // a new LP joining now must pay for the pool's open loss: 1,000 USDC buys more than 1,000 shares
    let (lp2, t2) = env.user(1_000 * USDC);
    let lpt2 = env.token_account(&lp2.pubkey(), lp_mint(), 0);
    env.deposit(&lp2, t2, lpt2, 1_000 * USDC).unwrap();
    let shares = env.balance(&lpt2);
    assert!(shares > 1_000 * USDC, "shares {shares}");
    // and leaving straight away returns no more than was paid in
    env.withdraw(&lp2, t2, lpt2, shares).unwrap();
    assert!(env.balance(&t2) <= 1_000 * USDC, "got {}", env.balance(&t2));
}

#[test]
fn every_listed_market_must_be_counted_when_pricing_lp_shares() {
    let mut env = Env::ready(100_000, 1_000 * USDC);
    env.list(570).unwrap();
    let (lp, t) = env.user(100 * USDC);
    let lpt = env.token_account(&lp.pubkey(), lp_mint(), 0);
    let only_one = vec![market()];
    let ix = env.liq_ix(&lp, t, lpt, peak::instruction::DepositLiquidity { amount: 100 * USDC }.data(), &only_one);
    err_has(env.send(ix, &[&lp]), "MarketsMissing");
    let twice = vec![market(), market()];
    let ix = env.liq_ix(&lp, t, lpt, peak::instruction::DepositLiquidity { amount: 100 * USDC }.data(), &twice);
    err_has(env.send(ix, &[&lp]), "BadMarketAccount");
    env.deposit(&lp, t, lpt, 100 * USDC).unwrap();
}

#[test]
fn trading_stops_when_the_index_goes_stale() {
    let mut env = Env::ready(100_000, 1_000 * USDC);
    env.set_time(env.hour * 3600 + 3 * 3600);
    let (t, tt) = env.user(100 * USDC);
    err_has(env.open(&t, tt, 1, Side::Long, 100 * USDC, 10_000), "IndexStale");
}

// ------------------------------------------------------------ liquidation and funding

#[test]
fn a_healthy_position_cannot_be_liquidated() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (t, tt) = env.user(100 * USDC);
    env.open_filled(&t, tt, 1, Side::Long, 100 * USDC, 30_000, 100_000);
    let (liq, lt) = env.user(0);
    err_has(env.liquidate(&liq, lt, &t.pubkey(), tt, 1), "Healthy");
}

#[test]
fn an_unfilled_order_cannot_be_liquidated() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (t, tt) = env.user(100 * USDC);
    env.open(&t, tt, 1, Side::Long, 100 * USDC, 30_000).unwrap();
    let (liq, lt) = env.user(0);
    err_has(env.liquidate(&liq, lt, &t.pubkey(), tt, 1), "WrongStatus");
}

#[test]
fn liquidation_pays_the_liquidator_a_fee_and_returns_the_rest_to_the_trader() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (t, tt) = env.user(100 * USDC);
    env.open_filled(&t, tt, 1, Side::Long, 100 * USDC, 30_000, 100_000); // 3x, size 299.7
    for _ in 0..3 {
        env.sample(76_000).unwrap(); // index (400k + 228k) / 7 = 89,714, about -10.3%
    }
    let (liq, lt) = env.user(0);
    err_has(env.liquidate(&liq, lt, &t.pubkey(), tt, 1), "Healthy"); // equity ~69 > 29.97
    for _ in 0..6 {
        env.sample(55_000).unwrap(); // index (400k + 228k + 330k) / 13 = 73,692, about -26.3%
    }
    assert_eq!(env.market().index, 73_692);
    env.liquidate(&liq, lt, &t.pubkey(), tt, 1).unwrap(); // equity ~21 < 29.97
    let fee = env.balance(&lt);
    let back = env.balance(&tt);
    assert!(fee > 0 && fee <= 2_997_000, "liquidator got {fee}");
    assert!(back > 0, "trader got nothing back");
    assert!(env.svm.get_account(&position(&t.pubkey(), 1)).map_or(true, |a| a.lamports == 0));
}

#[test]
fn the_heavier_side_pays_funding_and_a_balanced_book_pays_none() {
    let mut env = Env::ready(100_000, 10_000 * USDC);
    let (a, at) = env.user(100 * USDC);
    let (b, bt) = env.user(100 * USDC);
    env.open(&a, at, 1, Side::Long, 100 * USDC, 10_000).unwrap();
    env.open(&b, bt, 1, Side::Short, 100 * USDC, 10_000).unwrap();
    env.sample(100_000).unwrap();
    env.fill(&a.pubkey(), 1).unwrap();
    env.fill(&b.pubkey(), 1).unwrap();
    for _ in 0..24 {
        env.sample(100_000).unwrap();
    }
    let m = env.market();
    assert_eq!(m.cum_funding_long, 0);
    assert_eq!(m.cum_funding_short, 0);
    env.close_settled(&b, bt, 1, 100_000);
    for _ in 0..24 {
        env.sample(100_000).unwrap();
    }
    let m = env.market();
    assert!(m.cum_funding_long > 0 && m.cum_funding_short == 0);
    env.close_settled(&a, at, 1, 100_000);
    let got = env.balance(&at);
    assert!(got < 99_900_000 && got > 98_800_000, "got {got}");
}

// ------------------------------------------------------------ event pause

#[test]
fn one_keeper_alone_cannot_pause_a_market() {
    let mut env = Env::ready(100_000, 100_000 * USDC);
    let until = env.hour + 48;
    env.pause_vote(0, until).unwrap();
    assert_eq!(env.guard().until[0], until);
    let (t, tok) = env.user(1_000 * USDC);
    env.open(&t, tok, 1, Side::Long, 100 * USDC, 10_000).unwrap();
}

#[test]
fn a_quorum_pauses_new_positions_around_a_steam_event() {
    let mut env = Env::ready(100_000, 100_000 * USDC);
    let until = env.hour + 48;
    env.pause_vote(0, until).unwrap();
    env.pause_vote(1, until).unwrap();
    let (t, tok) = env.user(1_000 * USDC);
    err_has(env.open(&t, tok, 1, Side::Long, 100 * USDC, 10_000), "EventPause");
}

#[test]
fn a_pause_holds_back_fills_but_never_exits() {
    let mut env = Env::ready(100_000, 100_000 * USDC);
    let (a, ta) = env.user(1_000 * USDC);
    env.open_filled(&a, ta, 1, Side::Long, 100 * USDC, 20_000, 100_000);
    let (b, tb) = env.user(1_000 * USDC);
    env.open(&b, tb, 2, Side::Short, 100 * USDC, 10_000).unwrap();
    let until = env.hour + 48;
    env.pause_vote(1, until).unwrap();
    env.pause_vote(2, until).unwrap();
    env.sample(100_000).unwrap();
    err_has(env.fill(&b.pubkey(), 2), "EventPause");
    env.cancel(&b, tb, 2).unwrap();
    assert_eq!(env.balance(&tb), 1_000 * USDC - 100_000, "a held order cancels for its collateral less the open fee");
    env.close_settled(&a, ta, 1, 100_000);
    let gone = env.svm.get_account(&position(&a.pubkey(), 1)).map_or(true, |acc| acc.lamports == 0);
    assert!(gone, "the open position still closes and settles during a pause");
}

#[test]
fn a_pause_ends_on_its_hour_or_when_a_keeper_withdraws() {
    let mut env = Env::ready(100_000, 100_000 * USDC);
    let (t, tok) = env.user(1_000 * USDC);
    let until = env.hour + 2;
    env.pause_vote(0, until).unwrap();
    env.pause_vote(1, until).unwrap();
    err_has(env.open(&t, tok, 1, Side::Long, 10 * USDC, 10_000), "EventPause");
    env.pause_vote(1, 0).unwrap();
    env.open(&t, tok, 1, Side::Long, 10 * USDC, 10_000).unwrap();
    env.pause_vote(1, until).unwrap();
    err_has(env.open(&t, tok, 2, Side::Long, 10 * USDC, 10_000), "EventPause");
    env.sample(100_000).unwrap();
    env.sample(100_000).unwrap();
    env.open(&t, tok, 2, Side::Long, 10 * USDC, 10_000).unwrap();
}

#[test]
fn only_keepers_pause_and_never_for_more_than_two_weeks() {
    let mut env = Env::ready(100_000, 100_000 * USDC);
    let stranger = Keypair::new();
    env.svm.airdrop(&stranger.pubkey(), 1_000_000_000).unwrap();
    let h = env.hour;
    err_has(env.pause_as(&stranger, h + 5), "NotKeeper");
    err_has(env.pause_vote(0, h + 24 * 14 + 1), "BadPause");
    err_has(env.pause_vote(0, h), "BadPause");
    env.pause_vote(0, h + 24 * 14).unwrap();
}
