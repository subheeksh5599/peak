//! PEAK: perpetual futures on how many people are playing a game.
//!
//! One market per Steam game. Keepers post the player count Steam reports
//! for each clock hour; an hour counts only when a quorum of keepers posts
//! values that agree, and the median of those is used. A one-hour jump
//! beyond `max_jump_bps` is held and only counts once the next hour
//! confirms it.
//!
//! The index is the mean of the last 24 accepted hours, which cancels the
//! daily cycle. Because the count is public, the 24-hour mean is partly
//! predictable: if today runs above yesterday, the mean will keep rising as
//! yesterday's hours drop out. So each market also keeps a target: the mean
//! scaled by how the last few hours compare with the same hours a day
//! earlier. While the target sits above the index, longs pay shorts drift
//! funding of (target - index) / index spread over `drift_hours`; below, shorts
//! pay longs. Riding a rise anyone can already see costs about what it pays.
//!
//! Orders never fill at the price on screen: an order placed in hour H fills
//! at the first price posted after H, and so does a close. Every fill pays a
//! premium (or earns a discount) set by how far long and short open interest
//! are apart, so the crowded side costs more to join.
//!
//! A pool of liquidity providers is the counterparty. Profit on any position
//! is capped at `max_profit_bps` of its size and that much stays reserved,
//! so the pool can always pay. LP shares are priced with every open
//! position marked to market, so an LP cannot leave ahead of a loss the pool
//! already carries. Open interest per market is capped at `oi_per_player`
//! per player in the index, so moving a market by faking players costs more
//! than it can win. The heavier side pays funding to the pool. Anyone can
//! liquidate a position under maintenance margin; the trader gets back what
//! is left.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Burn, Mint, MintTo, Token, TokenAccount, Transfer};

declare_id!("4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F");

pub const WINDOW: usize = 24;
pub const RING: usize = 48;
pub const MAX_KEEPERS: usize = 5;
/// The longest a keeper may pause new positions ahead in one vote: two weeks.
pub const MAX_PAUSE_HOURS: i64 = 24 * 14;
const BPS: u128 = 10_000;
const FUNDING_SCALE: u128 = 1_000_000_000_000; // cumulative funding per unit notional, 1e12 = 100%
const SECS_PER_DAY: u128 = 86_400;
const HOUR: i64 = 3_600;
/// Prices carry six decimals of the player count: 100,000 players = 100_000_000_000.
pub const PRICE_SCALE: u128 = 1_000_000;
/// Position units = notional * UNIT_SCALE / entry price.
const UNIT_SCALE: u128 = 1_000_000_000_000_000_000;

#[program]
pub mod peak {
    use super::*;

    pub fn init_config(ctx: Context<InitConfig>, p: ConfigParams) -> Result<()> {
        p.validate()?;
        let c = &mut ctx.accounts.config;
        c.admin = ctx.accounts.admin.key();
        c.collateral_mint = ctx.accounts.collateral_mint.key();
        c.lp_mint = ctx.accounts.lp_mint.key();
        c.vault = ctx.accounts.vault.key();
        c.params = p;
        c.total_collateral = 0;
        c.total_reserved = 0;
        c.market_count = 0;
        c.bump = ctx.bumps.config;
        c.vault_bump = ctx.bumps.vault;
        c.lp_bump = ctx.bumps.lp_mint;
        Ok(())
    }

    pub fn list_market(ctx: Context<ListMarket>, app_id: u32) -> Result<()> {
        let m = &mut ctx.accounts.market;
        m.app_id = app_id;
        m.bump = ctx.bumps.market;
        m.last_funding_ts = Clock::get()?.unix_timestamp;
        ctx.accounts.config.market_count += 1;
        emit!(MarketListed { app_id });
        Ok(())
    }

    /// Creates the event guard for a listed market. Anyone may pay for it.
    pub fn init_guard(ctx: Context<InitGuard>) -> Result<()> {
        let g = &mut ctx.accounts.guard;
        g.app_id = ctx.accounts.market.app_id;
        g.until = [0; MAX_KEEPERS];
        g.bump = ctx.bumps.guard;
        Ok(())
    }

    /// A keeper votes to pause new positions on one market until a clock
    /// hour, because Steam shows a free weekend, a deep sale or a switch to
    /// free-to-play: a jump in players that is known before it happens.
    /// `until_hour = 0` withdraws the vote. A pause holds only while
    /// `quorum` keepers vote for it; closes, settlements and liquidations
    /// are never paused.
    pub fn post_event(ctx: Context<PostEvent>, until_hour: i64) -> Result<()> {
        let now_hour = Clock::get()?.unix_timestamp / HOUR;
        let p = ctx.accounts.config.params;
        let k = p.keeper_slot(&ctx.accounts.keeper.key()).ok_or(PeakError::NotKeeper)?;
        require!(until_hour == 0 || (until_hour > now_hour && until_hour <= now_hour + MAX_PAUSE_HOURS), PeakError::BadPause);
        let g = &mut ctx.accounts.guard;
        g.until[k] = until_hour;
        emit!(EventVoted { app_id: g.app_id, keeper: ctx.accounts.keeper.key(), until_hour, paused_until: g.paused_until(&p) });
        Ok(())
    }

    /// A keeper posts the player count Steam reported for one clock hour.
    /// The hour is accepted once `quorum` keepers have posted and at least
    /// `quorum` of the posted values sit within `vote_tolerance_bps` of their
    /// median; the median is what counts.
    pub fn post_sample(ctx: Context<PostSample>, hour: i64, players: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = ctx.accounts.config.params;
        let k = p.keeper_slot(&ctx.accounts.keeper.key()).ok_or(PeakError::NotKeeper)?;
        let m = &mut ctx.accounts.market;
        require!(players > 0, PeakError::ZeroSample);
        require!(hour > m.last_hour, PeakError::HourNotNewer);
        require!(hour * HOUR <= now, PeakError::HourInFuture);
        require!(now - hour * HOUR < 2 * HOUR, PeakError::HourTooOld);

        if m.pending_hour != hour {
            m.pending_hour = hour;
            m.votes = [0; MAX_KEEPERS];
            m.voted = 0;
        }
        require!(m.voted & (1 << k) == 0, PeakError::AlreadyVoted);
        m.votes[k] = players;
        m.voted |= 1 << k;
        emit!(SampleVoted { app_id: m.app_id, hour, players, keeper: ctx.accounts.keeper.key() });

        let Some(agreed) = quorum_value(&m.votes, m.voted, p.quorum, p.vote_tolerance_bps) else {
            return Ok(());
        };

        m.accrue_funding(&p, now)?;
        m.last_hour = hour;
        m.pending_hour = 0;
        m.votes = [0; MAX_KEEPERS];
        m.voted = 0;

        match breaker(m.last_accepted, m.held, agreed, p.max_jump_bps) {
            Verdict::Hold => {
                m.held = agreed;
                emit!(SampleHeld { app_id: m.app_id, hour, players: agreed });
            }
            Verdict::Accept => {
                m.held = 0;
                m.last_accepted = agreed;
                m.push(Sample { hour, players: agreed });
                if m.count as usize >= p.min_samples as usize {
                    m.index = m.mean();
                    m.projected = m.project(&p);
                    m.index_ts = now;
                }
                emit!(SampleAccepted { app_id: m.app_id, hour, players: agreed, index: m.index, projected: m.projected, samples: m.count });
            }
        }
        Ok(())
    }

    /// LP shares are priced on the pool marked to market: the vault, less
    /// traders' collateral, less what open positions are winning right now
    /// (or plus what they are losing). Every listed market must be passed in
    /// `remaining_accounts`, so no open position can be left out.
    pub fn deposit_liquidity<'info>(ctx: Context<'info, Liquidity<'info>>, amount: u64) -> Result<()> {
        require!(amount > 0, PeakError::ZeroAmount);
        let markets = load_markets(&ctx.accounts.config, ctx.remaining_accounts)?;
        let pool_value = pool_value(&ctx.accounts.config, ctx.accounts.vault.amount, &markets);
        let supply = ctx.accounts.lp_mint.supply;
        let shares = if supply == 0 || pool_value == 0 {
            amount
        } else {
            ((amount as u128) * (supply as u128) / (pool_value as u128)) as u64
        };
        require!(shares > 0, PeakError::ZeroAmount);
        token::transfer(ctx.accounts.pay_in(), amount)?;
        let seeds: &[&[u8]] = &[b"config", &[ctx.accounts.config.bump]];
        token::mint_to(ctx.accounts.mint_shares().with_signer(&[seeds]), shares)?;
        emit!(LiquidityMoved { owner: ctx.accounts.owner.key(), amount, shares, pool_value, deposit: true });
        Ok(())
    }

    pub fn withdraw_liquidity<'info>(ctx: Context<'info, Liquidity<'info>>, shares: u64) -> Result<()> {
        require!(shares > 0, PeakError::ZeroAmount);
        let markets = load_markets(&ctx.accounts.config, ctx.remaining_accounts)?;
        let pool_value = pool_value(&ctx.accounts.config, ctx.accounts.vault.amount, &markets);
        let supply = ctx.accounts.lp_mint.supply;
        let amount = ((shares as u128) * (pool_value as u128) / (supply as u128)) as u64;
        let free = ctx.accounts.vault.amount
            .saturating_sub(ctx.accounts.config.total_collateral)
            .saturating_sub(ctx.accounts.config.total_reserved);
        require!(amount <= free, PeakError::LiquidityReserved);
        token::burn(ctx.accounts.burn_shares(), shares)?;
        let seeds: &[&[u8]] = &[b"config", &[ctx.accounts.config.bump]];
        token::transfer(ctx.accounts.pay_out().with_signer(&[seeds]), amount)?;
        emit!(LiquidityMoved { owner: ctx.accounts.owner.key(), amount, shares, pool_value, deposit: false });
        Ok(())
    }

    /// Step 1 of opening: lock collateral and the pool's reserve now, fix no
    /// price. The order fills at the first price posted after this hour.
    /// `id` lets one owner hold several positions in one market.
    pub fn open_position(ctx: Context<OpenPosition>, id: u64, side: Side, collateral: u64, leverage_bps: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = ctx.accounts.config.params;
        require!(collateral > 0, PeakError::ZeroAmount);
        require!(leverage_bps >= BPS as u64 && leverage_bps <= p.max_leverage_bps, PeakError::Leverage);
        ctx.accounts.market.require_fresh(&p, now)?;
        ctx.accounts.guard.require_open(&p, now)?;

        let fee = mul_bps(collateral, p.open_fee_bps);
        let posted = collateral.checked_sub(fee).ok_or(PeakError::ZeroAmount)?;
        require!(posted > 0, PeakError::ZeroAmount);
        let notional = mul_bps(posted, leverage_bps);
        let reserve = mul_bps(notional, p.max_profit_bps);

        let m = &ctx.accounts.market;
        let cap = m.index as u128 * p.oi_per_player as u128;
        let after = m.oi_long as u128 + m.oi_short as u128 + m.pending_notional as u128 + notional as u128;
        require!(after <= cap, PeakError::MarketFull);

        let free = ctx.accounts.vault.amount
            .saturating_sub(ctx.accounts.config.total_collateral)
            .saturating_sub(ctx.accounts.config.total_reserved);
        require!(reserve <= free, PeakError::PoolTooSmall);

        token::transfer(ctx.accounts.pay_in(), collateral)?;

        let cfg = &mut ctx.accounts.config;
        cfg.total_collateral += posted;
        cfg.total_reserved += reserve;
        let m = &mut ctx.accounts.market;
        m.pending_notional += notional;
        let (market_key, app_id, hour) = (m.key(), m.app_id, m.last_hour);

        let pos = &mut ctx.accounts.position;
        pos.owner = ctx.accounts.owner.key();
        pos.market = market_key;
        pos.id = id;
        pos.side = side;
        pos.status = Status::Pending;
        pos.after_hour = hour;
        pos.collateral = posted;
        pos.notional = notional;
        pos.reserve = reserve;
        pos.entry_price = 0;
        pos.units = 0;
        pos.entry_funding = 0;
        pos.entry_drift = 0;
        pos.opened_at = now;
        pos.bump = ctx.bumps.position;
        emit!(OrderPlaced { owner: pos.owner, app_id, id, side, collateral: posted, notional, after_hour: hour, fee, closing: false });
        Ok(())
    }

    /// Step 2 of opening, callable by anyone once a newer hour is in.
    pub fn fill_position(ctx: Context<Crank>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = ctx.accounts.config.params;
        let m = &mut ctx.accounts.market;
        let pos = &mut ctx.accounts.position;
        require!(pos.status == Status::Pending, PeakError::WrongStatus);
        require!(m.last_hour > pos.after_hour, PeakError::WaitForNextHour);
        m.require_fresh(&p, now)?;
        ctx.accounts.guard.require_open(&p, now)?;
        m.accrue_funding(&p, now)?;
        let before = m.skew();
        let after = before + pos.side.sign() * pos.notional as i128;
        let price = fill_price(m.index, before, after, &p);
        let units = pos.notional as u128 * UNIT_SCALE / price as u128;
        let basis = pos.notional as i128 * m.cum_drift;
        m.pending_notional -= pos.notional;
        match pos.side {
            Side::Long => {
                m.oi_long += pos.notional;
                m.long_units += units;
                m.long_drift_basis += basis;
            }
            Side::Short => {
                m.oi_short += pos.notional;
                m.short_units += units;
                m.short_drift_basis += basis;
            }
        }
        pos.status = Status::Open;
        pos.entry_drift = m.cum_drift;
        pos.entry_price = price;
        pos.units = units;
        pos.entry_funding = m.cum_funding(pos.side);
        pos.opened_at = now;
        emit!(PositionFilled { owner: pos.owner, app_id: m.app_id, id: pos.id, side: pos.side, index: m.index, projected: m.projected, price, notional: pos.notional });
        Ok(())
    }

    /// Withdraw an order that has not filled. Collateral back; the open fee stays with the pool.
    pub fn cancel_order(ctx: Context<CancelOrder>) -> Result<()> {
        let pos = (*ctx.accounts.position).clone();
        require!(pos.status == Status::Pending, PeakError::WrongStatus);
        ctx.accounts.market.pending_notional -= pos.notional;
        let cfg = &mut ctx.accounts.config;
        cfg.total_collateral -= pos.collateral;
        cfg.total_reserved -= pos.reserve;
        let bump = cfg.bump;
        let seeds: &[&[u8]] = &[b"config", &[bump]];
        token::transfer(ctx.accounts.pay_out().with_signer(&[seeds]), pos.collateral)?;
        emit!(OrderCancelled { owner: pos.owner, id: pos.id, refund: pos.collateral });
        Ok(())
    }

    /// Step 1 of closing: the owner asks out; the exit price is the first price after this hour.
    pub fn close_position(ctx: Context<RequestClose>) -> Result<()> {
        let pos = &mut ctx.accounts.position;
        require!(pos.status == Status::Open, PeakError::WrongStatus);
        pos.status = Status::Closing;
        pos.after_hour = ctx.accounts.market.last_hour;
        emit!(OrderPlaced { owner: pos.owner, app_id: ctx.accounts.market.app_id, id: pos.id, side: pos.side, collateral: pos.collateral, notional: pos.notional, after_hour: pos.after_hour, fee: 0, closing: true });
        Ok(())
    }

    /// Step 2 of closing, callable by anyone once a newer hour is in.
    pub fn settle_position(ctx: Context<Settle>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = ctx.accounts.config.params;
        let pos = (*ctx.accounts.position).clone();
        require!(pos.status == Status::Closing, PeakError::WrongStatus);
        let (v, app_id, price) = {
            let m = &mut ctx.accounts.market;
            require!(m.last_hour > pos.after_hour, PeakError::WaitForNextHour);
            m.require_fresh(&p, now)?;
            m.accrue_funding(&p, now)?;
            let before = m.skew();
            let after = before - pos.side.sign() * pos.notional as i128;
            let price = fill_price(m.index, before, after, &p);
            let v = value(&pos, m, price);
            settle(&mut ctx.accounts.config, m, &pos);
            (v, m.app_id, price)
        };
        let payout = v.equity.max(0) as u64;
        if payout > 0 {
            let bump = ctx.accounts.config.bump;
            let seeds: &[&[u8]] = &[b"config", &[bump]];
            token::transfer(ctx.accounts.pay_out().with_signer(&[seeds]), payout)?;
        }
        emit!(PositionClosed { owner: pos.owner, app_id, id: pos.id, exit_price: price, pnl: v.pnl, drift: v.drift, funding: v.funding, payout, liquidated: false });
        Ok(())
    }

    /// Anyone may close a filled position whose equity at the current mark is
    /// under maintenance margin. It does not wait for the next hour: it
    /// protects the pool, and the mark already carries the premium.
    pub fn liquidate(ctx: Context<Liquidate>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = ctx.accounts.config.params;
        let pos = (*ctx.accounts.position).clone();
        require!(pos.status == Status::Open || pos.status == Status::Closing, PeakError::WrongStatus);
        let (v, app_id, price) = {
            let m = &mut ctx.accounts.market;
            m.require_fresh(&p, now)?;
            m.accrue_funding(&p, now)?;
            let price = m.mark(&p);
            let v = value(&pos, m, price);
            let maintenance = mul_bps(pos.notional, p.maintenance_bps) as i128;
            require!(v.equity < maintenance, PeakError::Healthy);
            settle(&mut ctx.accounts.config, m, &pos);
            (v, m.app_id, price)
        };
        let left = v.equity.max(0) as u64;
        let reward = left.min(mul_bps(pos.notional, p.liquidation_fee_bps));
        let to_owner = left - reward;
        let bump = ctx.accounts.config.bump;
        let seeds: &[&[u8]] = &[b"config", &[bump]];
        if reward > 0 {
            let to = ctx.accounts.liquidator_token.to_account_info();
            token::transfer(ctx.accounts.pay(to).with_signer(&[seeds]), reward)?;
        }
        if to_owner > 0 {
            let to = ctx.accounts.owner_token.to_account_info();
            token::transfer(ctx.accounts.pay(to).with_signer(&[seeds]), to_owner)?;
        }
        emit!(PositionClosed { owner: pos.owner, app_id, id: pos.id, exit_price: price, pnl: v.pnl, drift: v.drift, funding: v.funding, payout: to_owner, liquidated: true });
        Ok(())
    }
}

// ---------------------------------------------------------------- math

pub fn mul_bps(x: u64, bps: u64) -> u64 {
    ((x as u128) * (bps as u128) / BPS) as u64
}

fn gap_bps(a: u64, b: u64) -> u64 {
    let hi = a.max(b) as u128;
    if hi == 0 {
        return 0;
    }
    ((a as i128 - b as i128).unsigned_abs() * BPS / hi) as u64
}

/// The value a quorum of keepers agrees on, if any: the (lower) median of the
/// posted votes, provided at least `quorum` votes sit within `tolerance_bps` of it.
pub fn quorum_value(votes: &[u64; MAX_KEEPERS], voted: u8, quorum: u8, tolerance_bps: u64) -> Option<u64> {
    let mut v: Vec<u64> = (0..MAX_KEEPERS).filter(|i| voted & (1 << i) != 0).map(|i| votes[i]).collect();
    if v.len() < quorum as usize {
        return None;
    }
    v.sort_unstable();
    let med = v[(v.len() - 1) / 2];
    let agree = v.iter().filter(|&&x| gap_bps(x, med) <= tolerance_bps).count();
    (agree >= quorum as usize).then_some(med)
}

#[derive(Debug, PartialEq)]
pub enum Verdict {
    Accept,
    Hold,
}

/// Same rule as the keeper's `breaker`: a jump past `max_jump_bps` is held;
/// the next hour accepts it when it confirms the held value or returns near
/// the last accepted one.
pub fn breaker(last_accepted: u64, held: u64, next: u64, max_jump_bps: u64) -> Verdict {
    if last_accepted == 0 {
        return Verdict::Accept;
    }
    if held != 0 {
        if gap_bps(held, next) <= max_jump_bps || gap_bps(last_accepted, next) <= max_jump_bps {
            return Verdict::Accept;
        }
        return Verdict::Hold;
    }
    if gap_bps(last_accepted, next) <= max_jump_bps {
        Verdict::Accept
    } else {
        Verdict::Hold
    }
}

/// The price a trade fills at: `base` plus a premium proportional to the
/// average long-minus-short open interest during the trade (before and after
/// it), capped at `max_premium_bps` either way.
pub fn fill_price(base: u64, skew_before: i128, skew_after: i128, p: &ConfigParams) -> u64 {
    let scale = p.skew_scale as i128;
    let cap = p.max_premium_bps as i128 * scale / BPS as i128;
    let avg = ((skew_before + skew_after) / 2).clamp(-cap, cap);
    let base = base as i128 * PRICE_SCALE as i128;
    (base + base * avg / scale) as u64
}

pub struct Valuation {
    /// Price move plus drift funding, capped at the reserve.
    pub pnl: i128,
    /// Drift funding paid (negative: received).
    pub drift: i128,
    /// Skew funding paid to the pool.
    pub funding: i128,
    pub equity: i128,
}

/// Mark a position at `price`. Profit (price move net of drift funding) is
/// capped at the reserve the pool set aside for it, so the pool can always pay.
pub fn value(pos: &Position, m: &Market, price: u64) -> Valuation {
    let n = pos.notional as i128;
    let move_ = (price as i128 - pos.entry_price as i128) * n / pos.entry_price as i128;
    let drift = pos.side.sign() * (m.cum_drift - pos.entry_drift) * n / FUNDING_SCALE as i128;
    let raw = pos.side.sign() * move_ - drift;
    let pnl = raw.min(pos.reserve as i128);
    let funding = ((m.cum_funding(pos.side) - pos.entry_funding) * n as u128 / FUNDING_SCALE) as i128;
    Valuation { pnl, drift, funding, equity: pos.collateral as i128 + pnl - funding }
}

fn settle(cfg: &mut Config, m: &mut Market, pos: &Position) {
    cfg.total_collateral -= pos.collateral;
    cfg.total_reserved -= pos.reserve;
    let basis = pos.notional as i128 * pos.entry_drift;
    match pos.side {
        Side::Long => {
            m.oi_long -= pos.notional;
            m.long_units -= pos.units;
            m.long_drift_basis -= basis;
        }
        Side::Short => {
            m.oi_short -= pos.notional;
            m.short_units -= pos.units;
            m.short_drift_basis -= basis;
        }
    }
}

/// What every open position is winning (positive) or losing (negative) at
/// each market's current mark, summed. Clamped to what the pool can actually
/// owe (the reserve) and actually collect (traders' collateral).
pub fn traders_pnl(cfg: &Config, markets: &[Market]) -> i128 {
    let mut total: i128 = 0;
    for m in markets {
        if m.index == 0 {
            continue;
        }
        let price = m.mark(&cfg.params) as i128;
        let long_value = price * m.long_units as i128 / UNIT_SCALE as i128;
        let short_value = price * m.short_units as i128 / UNIT_SCALE as i128;
        total += (long_value - m.oi_long as i128) + (m.oi_short as i128 - short_value) - m.drift_owed();
    }
    total.clamp(-(cfg.total_collateral as i128), cfg.total_reserved as i128)
}

/// The pool's value marked to market: vault, less traders' collateral, less
/// what open positions are owed right now.
pub fn pool_value(cfg: &Config, vault: u64, markets: &[Market]) -> u64 {
    let v = vault as i128 - cfg.total_collateral as i128 - traders_pnl(cfg, markets);
    v.max(0) as u64
}

/// Every listed market, exactly once, from `remaining_accounts`.
fn load_markets(cfg: &Config, accounts: &[AccountInfo]) -> Result<Vec<Market>> {
    require!(accounts.len() == cfg.market_count as usize, PeakError::MarketsMissing);
    let mut keys: Vec<Pubkey> = Vec::with_capacity(accounts.len());
    let mut out = Vec::with_capacity(accounts.len());
    for a in accounts {
        require!(a.owner == &crate::ID, PeakError::BadMarketAccount);
        let data = a.try_borrow_data()?;
        let m = Market::try_deserialize(&mut &data[..]).map_err(|_| error!(PeakError::BadMarketAccount))?;
        let expected = Pubkey::create_program_address(
            &[b"market".as_ref(), m.app_id.to_le_bytes().as_ref(), &[m.bump]],
            &crate::ID,
        )
        .map_err(|_| error!(PeakError::BadMarketAccount))?;
        require!(expected == *a.key, PeakError::BadMarketAccount);
        require!(!keys.contains(a.key), PeakError::BadMarketAccount);
        keys.push(*a.key);
        out.push(m);
    }
    Ok(out)
}

// ---------------------------------------------------------------- state

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace)]
pub struct ConfigParams {
    /// Keys allowed to post samples; the first `keeper_count` are used.
    pub keepers: [Pubkey; MAX_KEEPERS],
    pub keeper_count: u8,
    /// Votes needed, and agreeing within `vote_tolerance_bps`, for an hour to count.
    pub quorum: u8,
    pub vote_tolerance_bps: u64,
    pub max_leverage_bps: u64,
    pub maintenance_bps: u64,
    pub open_fee_bps: u64,
    pub liquidation_fee_bps: u64,
    pub max_profit_bps: u64,
    pub max_jump_bps: u64,
    pub funding_bps_per_day: u64,
    /// Long-minus-short open interest (collateral units) at which the premium would be 100%.
    pub skew_scale: u64,
    pub max_premium_bps: u64,
    /// How many recent hours are compared with the same hours a day earlier.
    pub trend_hours: u8,
    /// The target never moves more than this from the 24-hour mean.
    pub max_trend_bps: u64,
    /// Drift funding spreads the gap between target and index over this many hours.
    pub drift_hours: u64,
    /// Open interest allowed per player in the index (collateral base units).
    pub oi_per_player: u64,
    pub min_samples: u8,
    pub max_staleness_secs: i64,
}

impl ConfigParams {
    fn validate(&self) -> Result<()> {
        let n = self.keeper_count as usize;
        require!(n >= 1 && n <= MAX_KEEPERS, PeakError::BadParams);
        require!(self.quorum >= 1 && self.quorum as usize <= n, PeakError::BadParams);
        for i in 0..n {
            require!(self.keepers[i] != Pubkey::default(), PeakError::BadParams);
            for j in 0..i {
                require!(self.keepers[i] != self.keepers[j], PeakError::BadParams);
            }
        }
        require!(self.max_leverage_bps >= BPS as u64, PeakError::BadParams);
        require!(self.maintenance_bps > 0 && (self.maintenance_bps as u128) < BPS, PeakError::BadParams);
        require!(self.max_profit_bps > 0, PeakError::BadParams);
        require!(self.max_jump_bps > 0, PeakError::BadParams);
        require!(self.min_samples > 0 && (self.min_samples as usize) <= WINDOW, PeakError::BadParams);
        require!(self.max_staleness_secs > 0, PeakError::BadParams);
        require!(self.skew_scale > 0, PeakError::BadParams);
        require!((self.max_premium_bps as u128) < BPS, PeakError::BadParams);
        require!(self.trend_hours >= 1 && (self.trend_hours as usize) <= WINDOW, PeakError::BadParams);
        require!((self.max_trend_bps as u128) < BPS, PeakError::BadParams);
        require!(self.drift_hours > 0, PeakError::BadParams);
        require!(self.oi_per_player > 0, PeakError::BadParams);
        Ok(())
    }

    fn keeper_slot(&self, key: &Pubkey) -> Option<usize> {
        (0..self.keeper_count as usize).find(|&i| self.keepers[i] == *key)
    }
}

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub collateral_mint: Pubkey,
    pub lp_mint: Pubkey,
    pub vault: Pubkey,
    pub params: ConfigParams,
    pub total_collateral: u64,
    pub total_reserved: u64,
    pub market_count: u32,
    pub bump: u8,
    pub vault_bump: u8,
    pub lp_bump: u8,
}

/// Per-market event pause: each keeper's vote for the clock hour until
/// which new positions are paused (0 = no pause).
#[account]
#[derive(InitSpace)]
pub struct Guard {
    pub app_id: u32,
    pub until: [i64; MAX_KEEPERS],
    pub bump: u8,
}

impl Guard {
    /// The latest hour that at least `quorum` keepers agree to pause until.
    pub fn paused_until(&self, p: &ConfigParams) -> i64 {
        paused_until(&self.until, p.keeper_count, p.quorum)
    }

    fn require_open(&self, p: &ConfigParams, now: i64) -> Result<()> {
        require!(now / HOUR >= self.paused_until(p), PeakError::EventPause);
        Ok(())
    }
}

/// The `quorum`-th largest of the first `keeper_count` votes: one keeper
/// alone can neither pause a market nor keep it paused.
pub fn paused_until(until: &[i64; MAX_KEEPERS], keeper_count: u8, quorum: u8) -> i64 {
    let mut v: Vec<i64> = until[..(keeper_count as usize).min(MAX_KEEPERS)].to_vec();
    v.sort_unstable_by(|a, b| b.cmp(a));
    let q = quorum.max(1) as usize;
    if v.len() < q { 0 } else { v[q - 1] }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, InitSpace)]
pub struct Sample {
    pub hour: i64,
    pub players: u64,
}

#[account]
#[derive(InitSpace)]
pub struct Market {
    pub app_id: u32,
    /// The last accepted hours, newest at `cursor - 1`.
    pub ring: [Sample; RING],
    pub cursor: u8,
    pub count: u8,
    pub last_hour: i64,
    pub last_accepted: u64,
    pub held: u64,
    /// Mean of the last 24 accepted hours.
    pub index: u64,
    /// Where the index is heading: the mean scaled by today against yesterday.
    pub projected: u64,
    pub index_ts: i64,
    pub pending_hour: i64,
    pub votes: [u64; MAX_KEEPERS],
    pub voted: u8,
    pub oi_long: u64,
    pub oi_short: u64,
    pub pending_notional: u64,
    pub long_units: u128,
    pub short_units: u128,
    pub cum_funding_long: u128,
    pub cum_funding_short: u128,
    /// Drift funding per unit notional a long has paid since listing (negative: received).
    pub cum_drift: i128,
    /// Sum over open longs (shorts) of notional * cum_drift at fill.
    pub long_drift_basis: i128,
    pub short_drift_basis: i128,
    pub last_funding_ts: i64,
    pub bump: u8,
}

impl Market {
    fn push(&mut self, s: Sample) {
        let i = self.cursor as usize % RING;
        self.ring[i] = s;
        self.cursor = ((i + 1) % RING) as u8;
        if (self.count as usize) < RING {
            self.count += 1;
        }
    }

    /// The `j`-th newest accepted sample (0 = newest).
    fn recent(&self, j: usize) -> Sample {
        self.ring[(self.cursor as usize + RING - 1 - j) % RING]
    }

    fn find_hour(&self, hour: i64) -> Option<u64> {
        (0..self.count as usize).map(|j| self.recent(j)).find(|s| s.hour == hour).map(|s| s.players)
    }

    fn mean(&self) -> u64 {
        let n = (self.count as usize).min(WINDOW);
        let sum: u128 = (0..n).map(|j| self.recent(j).players as u128).sum();
        (sum / n as u128) as u64
    }

    /// The 24-hour mean scaled by how the last `trend_hours` hours compare
    /// with the same hours one day earlier. Same-hour comparison keeps the
    /// daily cycle out; without a full day of history it is the plain mean.
    pub fn project(&self, p: &ConfigParams) -> u64 {
        let k = p.trend_hours as usize;
        if (self.count as usize) < k {
            return self.index;
        }
        let (mut now_sum, mut then_sum) = (0u128, 0u128);
        for j in 0..k {
            let s = self.recent(j);
            match self.find_hour(s.hour - 24) {
                Some(then) => {
                    now_sum += s.players as u128;
                    then_sum += then as u128;
                }
                None => return self.index,
            }
        }
        if then_sum == 0 {
            return self.index;
        }
        let raw = self.index as u128 * now_sum / then_sum;
        let lo = self.index as u128 * (BPS - p.max_trend_bps as u128) / BPS;
        let hi = self.index as u128 * (BPS + p.max_trend_bps as u128) / BPS;
        raw.clamp(lo, hi) as u64
    }

    /// The current mark: the index plus the premium for today's skew.
    pub fn mark(&self, p: &ConfigParams) -> u64 {
        fill_price(self.index, self.skew(), self.skew(), p)
    }

    /// Drift funding still owed by open positions to the pool, net (negative: the pool owes them).
    pub fn drift_owed(&self) -> i128 {
        let long = self.cum_drift * self.oi_long as i128 - self.long_drift_basis;
        let short = self.cum_drift * self.oi_short as i128 - self.short_drift_basis;
        (long - short) / FUNDING_SCALE as i128
    }

    pub fn cum_funding(&self, side: Side) -> u128 {
        match side {
            Side::Long => self.cum_funding_long,
            Side::Short => self.cum_funding_short,
        }
    }

    /// Long open interest minus short, in collateral units.
    pub fn skew(&self) -> i128 {
        self.oi_long as i128 - self.oi_short as i128
    }

    fn require_fresh(&self, p: &ConfigParams, now: i64) -> Result<()> {
        require!(self.index > 0, PeakError::IndexNotReady);
        require!(self.held == 0, PeakError::SampleHeld);
        require!(now - self.index_ts <= p.max_staleness_secs, PeakError::IndexStale);
        Ok(())
    }

    /// Two kinds of funding accrue per second.
    /// Skew: the heavier side pays the pool in proportion to how lopsided open
    /// interest is: zero when balanced, `funding_bps_per_day` when every open
    /// position points the same way.
    /// Drift: longs pay shorts (target - index) / index spread over
    /// `drift_hours`, or shorts pay longs when the target is below.
    fn accrue_funding(&mut self, p: &ConfigParams, now: i64) -> Result<()> {
        let dt = (now - self.last_funding_ts).max(0) as u128;
        self.last_funding_ts = now;
        if dt > 0 && self.index > 0 && self.projected > 0 {
            let gap = self.projected as i128 - self.index as i128;
            self.cum_drift += FUNDING_SCALE as i128 * gap * dt as i128
                / (self.index as i128 * p.drift_hours as i128 * HOUR as i128);
        }
        let (l, s) = (self.oi_long as u128, self.oi_short as u128);
        let total = l + s;
        if dt == 0 || total == 0 || l == s {
            return Ok(());
        }
        let skew = if l > s { l - s } else { s - l };
        let add = FUNDING_SCALE * (p.funding_bps_per_day as u128) * skew * dt / (BPS * SECS_PER_DAY * total);
        if l > s {
            self.cum_funding_long += add;
        } else {
            self.cum_funding_short += add;
        }
        Ok(())
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum Side {
    Long,
    Short,
}

impl Side {
    pub fn sign(self) -> i128 {
        match self {
            Side::Long => 1,
            Side::Short => -1,
        }
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum Status {
    /// Collateral locked, waiting for the next hour's price to fill.
    Pending,
    /// Filled and marked to the price.
    Open,
    /// Owner asked out; settles at the next hour's price.
    Closing,
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub id: u64,
    pub side: Side,
    pub status: Status,
    /// Pending/Closing: the order fills at the first price posted after this hour.
    pub after_hour: i64,
    pub collateral: u64,
    pub notional: u64,
    pub reserve: u64,
    /// Fill price, player count with `PRICE_SCALE` decimals.
    pub entry_price: u64,
    pub units: u128,
    pub entry_funding: u128,
    pub entry_drift: i128,
    pub opened_at: i64,
    pub bump: u8,
}

// ---------------------------------------------------------------- accounts

#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [b"config"], bump)]
    pub config: Box<Account<'info, Config>>,
    pub collateral_mint: Box<Account<'info, Mint>>,
    #[account(init, payer = admin, seeds = [b"vault"], bump, token::mint = collateral_mint, token::authority = config)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(init, payer = admin, seeds = [b"lp"], bump, mint::decimals = collateral_mint.decimals, mint::authority = config)]
    pub lp_mint: Box<Account<'info, Mint>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(app_id: u32)]
pub struct ListMarket<'info> {
    #[account(mut, address = config.admin @ PeakError::NotAdmin)]
    pub admin: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(init, payer = admin, space = 8 + Market::INIT_SPACE, seeds = [b"market".as_ref(), app_id.to_le_bytes().as_ref()], bump)]
    pub market: Box<Account<'info, Market>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct InitGuard<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds = [b"market".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(init, payer = payer, space = 8 + Guard::INIT_SPACE, seeds = [b"guard".as_ref(), market.app_id.to_le_bytes().as_ref()], bump)]
    pub guard: Box<Account<'info, Guard>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct PostEvent<'info> {
    pub keeper: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [b"guard".as_ref(), guard.app_id.to_le_bytes().as_ref()], bump = guard.bump)]
    pub guard: Box<Account<'info, Guard>>,
}

#[derive(Accounts)]
pub struct PostSample<'info> {
    pub keeper: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [b"market".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
}

#[derive(Accounts)]
pub struct Liquidity<'info> {
    pub owner: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [b"vault"], bump = config.vault_bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"lp"], bump = config.lp_bump)]
    pub lp_mint: Box<Account<'info, Mint>>,
    #[account(mut, token::mint = config.collateral_mint, token::authority = owner)]
    pub owner_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = lp_mint, token::authority = owner)]
    pub owner_lp: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

impl<'info> Liquidity<'info> {
    fn pay_in(&self) -> CpiContext<'_, '_, '_, 'info, Transfer<'info>> {
        CpiContext::new(self.token_program.key(), Transfer {
            from: self.owner_token.to_account_info(),
            to: self.vault.to_account_info(),
            authority: self.owner.to_account_info(),
        })
    }
    fn pay_out(&self) -> CpiContext<'_, '_, '_, 'info, Transfer<'info>> {
        CpiContext::new(self.token_program.key(), Transfer {
            from: self.vault.to_account_info(),
            to: self.owner_token.to_account_info(),
            authority: self.config.to_account_info(),
        })
    }
    fn mint_shares(&self) -> CpiContext<'_, '_, '_, 'info, MintTo<'info>> {
        CpiContext::new(self.token_program.key(), MintTo {
            mint: self.lp_mint.to_account_info(),
            to: self.owner_lp.to_account_info(),
            authority: self.config.to_account_info(),
        })
    }
    fn burn_shares(&self) -> CpiContext<'_, '_, '_, 'info, Burn<'info>> {
        CpiContext::new(self.token_program.key(), Burn {
            mint: self.lp_mint.to_account_info(),
            from: self.owner_lp.to_account_info(),
            authority: self.owner.to_account_info(),
        })
    }
}

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct OpenPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [b"market".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(seeds = [b"guard".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = guard.bump)]
    pub guard: Box<Account<'info, Guard>>,
    #[account(init, payer = owner, space = 8 + Position::INIT_SPACE,
        seeds = [b"position".as_ref(), market.key().as_ref(), owner.key().as_ref(), id.to_le_bytes().as_ref()], bump)]
    pub position: Box<Account<'info, Position>>,
    #[account(mut, seeds = [b"vault"], bump = config.vault_bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = config.collateral_mint, token::authority = owner)]
    pub owner_token: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

impl<'info> OpenPosition<'info> {
    fn pay_in(&self) -> CpiContext<'_, '_, '_, 'info, Transfer<'info>> {
        CpiContext::new(self.token_program.key(), Transfer {
            from: self.owner_token.to_account_info(),
            to: self.vault.to_account_info(),
            authority: self.owner.to_account_info(),
        })
    }
}

#[derive(Accounts)]
pub struct Crank<'info> {
    pub cranker: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [b"market".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(seeds = [b"guard".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = guard.bump)]
    pub guard: Box<Account<'info, Guard>>,
    #[account(mut, has_one = market,
        seeds = [b"position".as_ref(), market.key().as_ref(), position.owner.as_ref(), position.id.to_le_bytes().as_ref()], bump = position.bump)]
    pub position: Box<Account<'info, Position>>,
}

#[derive(Accounts)]
pub struct RequestClose<'info> {
    pub owner: Signer<'info>,
    #[account(seeds = [b"market".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(mut, has_one = owner, has_one = market,
        seeds = [b"position".as_ref(), market.key().as_ref(), owner.key().as_ref(), position.id.to_le_bytes().as_ref()], bump = position.bump)]
    pub position: Box<Account<'info, Position>>,
}

#[derive(Accounts)]
pub struct CancelOrder<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [b"market".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(mut, close = owner, has_one = owner, has_one = market,
        seeds = [b"position".as_ref(), market.key().as_ref(), owner.key().as_ref(), position.id.to_le_bytes().as_ref()], bump = position.bump)]
    pub position: Box<Account<'info, Position>>,
    #[account(mut, seeds = [b"vault"], bump = config.vault_bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = config.collateral_mint, token::authority = owner)]
    pub owner_token: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

impl<'info> CancelOrder<'info> {
    fn pay_out(&self) -> CpiContext<'_, '_, '_, 'info, Transfer<'info>> {
        CpiContext::new(self.token_program.key(), Transfer {
            from: self.vault.to_account_info(),
            to: self.owner_token.to_account_info(),
            authority: self.config.to_account_info(),
        })
    }
}

#[derive(Accounts)]
pub struct Settle<'info> {
    pub cranker: Signer<'info>,
    /// CHECK: receives the position account's rent; pinned by `has_one = owner`.
    #[account(mut)]
    pub owner: UncheckedAccount<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [b"market".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(mut, close = owner, has_one = owner, has_one = market,
        seeds = [b"position".as_ref(), market.key().as_ref(), owner.key().as_ref(), position.id.to_le_bytes().as_ref()], bump = position.bump)]
    pub position: Box<Account<'info, Position>>,
    #[account(mut, seeds = [b"vault"], bump = config.vault_bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = config.collateral_mint, token::authority = owner)]
    pub owner_token: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

impl<'info> Settle<'info> {
    fn pay_out(&self) -> CpiContext<'_, '_, '_, 'info, Transfer<'info>> {
        CpiContext::new(self.token_program.key(), Transfer {
            from: self.vault.to_account_info(),
            to: self.owner_token.to_account_info(),
            authority: self.config.to_account_info(),
        })
    }
}

#[derive(Accounts)]
pub struct Liquidate<'info> {
    #[account(mut)]
    pub liquidator: Signer<'info>,
    /// CHECK: receives the position account's rent; pinned by `has_one = owner`.
    #[account(mut)]
    pub owner: UncheckedAccount<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [b"market".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(mut, close = owner, has_one = owner, has_one = market,
        seeds = [b"position".as_ref(), market.key().as_ref(), owner.key().as_ref(), position.id.to_le_bytes().as_ref()], bump = position.bump)]
    pub position: Box<Account<'info, Position>>,
    #[account(mut, seeds = [b"vault"], bump = config.vault_bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = config.collateral_mint, token::authority = owner)]
    pub owner_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = config.collateral_mint)]
    pub liquidator_token: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

impl<'info> Liquidate<'info> {
    fn pay(&self, to: AccountInfo<'info>) -> CpiContext<'_, '_, '_, 'info, Transfer<'info>> {
        CpiContext::new(self.token_program.key(), Transfer {
            from: self.vault.to_account_info(),
            to,
            authority: self.config.to_account_info(),
        })
    }
}

// ---------------------------------------------------------------- events & errors

#[event]
pub struct MarketListed { pub app_id: u32 }
#[event]
pub struct EventVoted { pub app_id: u32, pub keeper: Pubkey, pub until_hour: i64, pub paused_until: i64 }
#[event]
pub struct SampleVoted { pub app_id: u32, pub hour: i64, pub players: u64, pub keeper: Pubkey }
#[event]
pub struct SampleAccepted { pub app_id: u32, pub hour: i64, pub players: u64, pub index: u64, pub projected: u64, pub samples: u8 }
#[event]
pub struct SampleHeld { pub app_id: u32, pub hour: i64, pub players: u64 }
#[event]
pub struct LiquidityMoved { pub owner: Pubkey, pub amount: u64, pub shares: u64, pub pool_value: u64, pub deposit: bool }
#[event]
pub struct OrderPlaced { pub owner: Pubkey, pub app_id: u32, pub id: u64, pub side: Side, pub collateral: u64, pub notional: u64, pub after_hour: i64, pub fee: u64, pub closing: bool }
#[event]
pub struct OrderCancelled { pub owner: Pubkey, pub id: u64, pub refund: u64 }
#[event]
pub struct PositionFilled { pub owner: Pubkey, pub app_id: u32, pub id: u64, pub side: Side, pub index: u64, pub projected: u64, pub price: u64, pub notional: u64 }
#[event]
pub struct PositionClosed { pub owner: Pubkey, pub app_id: u32, pub id: u64, pub exit_price: u64, pub pnl: i128, pub drift: i128, pub funding: i128, pub payout: u64, pub liquidated: bool }

#[error_code]
pub enum PeakError {
    #[msg("Only the admin can do this")] NotAdmin,
    #[msg("Only a listed keeper can post samples")] NotKeeper,
    #[msg("This keeper already posted for this hour")] AlreadyVoted,
    #[msg("A sample must be for a newer hour than the last one")] HourNotNewer,
    #[msg("That hour has not happened yet")] HourInFuture,
    #[msg("That hour is more than two hours old")] HourTooOld,
    #[msg("A player count of zero is not a sample")] ZeroSample,
    #[msg("The index needs more hourly samples before it can be traded")] IndexNotReady,
    #[msg("The index is stale: no accepted sample recently")] IndexStale,
    #[msg("A big jump is waiting for the next hour to confirm it")] SampleHeld,
    #[msg("Amount must be above zero")] ZeroAmount,
    #[msg("Leverage outside the allowed range")] Leverage,
    #[msg("The pool cannot cover the most this position could win")] PoolTooSmall,
    #[msg("This market's open interest is at its cap for its player count")] MarketFull,
    #[msg("That liquidity backs open positions")] LiquidityReserved,
    #[msg("Every listed market must be passed, once each")] MarketsMissing,
    #[msg("Not a listed market account")] BadMarketAccount,
    #[msg("The position is above maintenance margin")] Healthy,
    #[msg("Invalid parameters")] BadParams,
    #[msg("The position is not in the state this needs")] WrongStatus,
    #[msg("Orders fill at the next hour's price; that hour is not in yet")] WaitForNextHour,
    #[msg("New positions on this game are paused around a Steam event (free weekend, deep sale or free-to-play switch)")] EventPause,
    #[msg("A pause must end within two weeks, or be 0 to withdraw it")] BadPause,
}
