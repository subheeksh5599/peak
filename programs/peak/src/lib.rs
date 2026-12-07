//! PEAK: perpetual futures on how many people are playing a game.
//!
//! One market per Steam game. The traded index is the mean of the last
//! hourly player-count samples (a rolling 24-hour average), computed here,
//! on chain, from samples the keeper posts once an hour. A one-hour jump
//! beyond `max_jump_bps` is held and only counts once the next hour
//! confirms it.
//!
//! Traders post USDC collateral and go long or short with up to
//! `max_leverage_bps` leverage. Orders never fill at the index the trader
//! can see: an order placed in hour H fills at the first index posted after
//! H, and so does a request to close. Every fill also pays a premium (or
//! earns a discount) set by how far long and short open interest are apart,
//! so a side everyone already expects to win costs more to join. A pool of liquidity providers is the
//! counterparty to every position. Profit on any position is capped at
//! `max_profit_bps` of its size, and the pool keeps that much free for every
//! open position, so it can always pay what it owes. The side with more open
//! interest pays a funding fee to the pool that grows with the imbalance.
//! Anyone can liquidate a position whose equity falls under the maintenance
//! margin; the liquidator earns a fee and the trader gets back what is left.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, MintTo, Burn, Token, TokenAccount, Transfer};

declare_id!("4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F");

pub const WINDOW: usize = 24;
const BPS: u128 = 10_000;
const FUNDING_SCALE: u128 = 1_000_000_000_000; // cumulative funding per unit notional, 1e12 = 100%
const SECS_PER_DAY: u128 = 86_400;
const HOUR: i64 = 3_600;

#[program]
pub mod peak {
    use super::*;

    pub fn init_config(ctx: Context<InitConfig>, p: ConfigParams) -> Result<()> {
        p.validate()?;
        let c = &mut ctx.accounts.config;
        c.admin = ctx.accounts.admin.key();
        c.keeper = p.keeper;
        c.collateral_mint = ctx.accounts.collateral_mint.key();
        c.lp_mint = ctx.accounts.lp_mint.key();
        c.vault = ctx.accounts.vault.key();
        c.params = p;
        c.total_collateral = 0;
        c.total_reserved = 0;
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
        emit!(MarketListed { app_id });
        Ok(())
    }

    /// Keeper posts the player count Steam reported for one clock hour.
    pub fn post_sample(ctx: Context<PostSample>, hour: i64, players: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = &ctx.accounts.config.params;
        let m = &mut ctx.accounts.market;
        require!(players > 0, PeakError::ZeroSample);
        require!(hour > m.last_hour, PeakError::HourNotNewer);
        require!(hour * HOUR <= now, PeakError::HourInFuture);
        require!(now - hour * HOUR < 2 * HOUR, PeakError::HourTooOld);
        m.accrue_funding(p, now)?;
        m.last_hour = hour;

        let verdict = breaker(m.last_accepted, m.held, players, p.max_jump_bps);
        match verdict {
            Verdict::Hold => {
                m.held = players;
                emit!(SampleHeld { app_id: m.app_id, hour, players });
            }
            Verdict::Accept => {
                m.held = 0;
                m.last_accepted = players;
                let i = (m.cursor as usize) % WINDOW;
                m.samples[i] = players;
                m.cursor = ((i + 1) % WINDOW) as u8;
                if (m.count as usize) < WINDOW {
                    m.count += 1;
                }
                if m.count >= p.min_samples {
                    let sum: u128 = m.samples[..m.count as usize].iter().map(|&x| x as u128).sum();
                    m.index = (sum / m.count as u128) as u64;
                    m.index_ts = now;
                }
                emit!(SampleAccepted { app_id: m.app_id, hour, players, index: m.index, samples: m.count });
            }
        }
        Ok(())
    }

    pub fn deposit_liquidity(ctx: Context<Liquidity>, amount: u64) -> Result<()> {
        require!(amount > 0, PeakError::ZeroAmount);
        let pool_value = ctx.accounts.pool_value();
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
        emit!(LiquidityMoved { owner: ctx.accounts.owner.key(), amount, shares, deposit: true });
        Ok(())
    }

    pub fn withdraw_liquidity(ctx: Context<Liquidity>, shares: u64) -> Result<()> {
        require!(shares > 0, PeakError::ZeroAmount);
        let supply = ctx.accounts.lp_mint.supply;
        let amount = ((shares as u128) * (ctx.accounts.pool_value() as u128) / (supply as u128)) as u64;
        let free = ctx.accounts.free_liquidity();
        require!(amount <= free, PeakError::LiquidityReserved);
        token::burn(ctx.accounts.burn_shares(), shares)?;
        let seeds: &[&[u8]] = &[b"config", &[ctx.accounts.config.bump]];
        token::transfer(ctx.accounts.pay_out().with_signer(&[seeds]), amount)?;
        emit!(LiquidityMoved { owner: ctx.accounts.owner.key(), amount, shares, deposit: false });
        Ok(())
    }

    /// Step 1 of opening: lock collateral and reserve the pool's side now,
    /// but fix no price. The order fills at the first index posted after this
    /// hour, so nobody can buy just before an hourly sample they can already
    /// see coming.
    pub fn open_position(ctx: Context<OpenPosition>, side: Side, collateral: u64, leverage_bps: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = ctx.accounts.config.params;
        require!(collateral > 0, PeakError::ZeroAmount);
        require!(leverage_bps >= BPS as u64 && leverage_bps <= p.max_leverage_bps, PeakError::Leverage);
        ctx.accounts.market.require_fresh(&p, now)?;

        let fee = mul_bps(collateral, p.open_fee_bps);
        let posted = collateral.checked_sub(fee).ok_or(PeakError::ZeroAmount)?;
        require!(posted > 0, PeakError::ZeroAmount);
        let notional = mul_bps(posted, leverage_bps);
        let reserve = mul_bps(notional, p.max_profit_bps);
        let free = ctx.accounts.vault.amount
            .saturating_sub(ctx.accounts.config.total_collateral)
            .saturating_sub(ctx.accounts.config.total_reserved);
        require!(reserve <= free, PeakError::PoolTooSmall);

        token::transfer(ctx.accounts.pay_in(), collateral)?;

        let cfg = &mut ctx.accounts.config;
        cfg.total_collateral += posted;
        cfg.total_reserved += reserve;
        let (market_key, app_id, hour) = (ctx.accounts.market.key(), ctx.accounts.market.app_id, ctx.accounts.market.last_hour);

        let pos = &mut ctx.accounts.position;
        pos.owner = ctx.accounts.owner.key();
        pos.market = market_key;
        pos.side = side;
        pos.status = Status::Pending;
        pos.after_hour = hour;
        pos.collateral = posted;
        pos.notional = notional;
        pos.reserve = reserve;
        pos.entry_price = 0;
        pos.entry_funding = 0;
        pos.opened_at = now;
        pos.bump = ctx.bumps.position;
        emit!(OrderPlaced { owner: pos.owner, app_id, side, collateral: posted, notional, after_hour: hour, fee, closing: false });
        Ok(())
    }

    /// Step 2 of opening, callable by anyone once a newer hour is in: the
    /// order fills at that index plus the premium for the open interest it adds.
    pub fn fill_position(ctx: Context<Crank>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = ctx.accounts.config.params;
        let m = &mut ctx.accounts.market;
        let pos = &mut ctx.accounts.position;
        require!(pos.status == Status::Pending, PeakError::WrongStatus);
        require!(m.last_hour > pos.after_hour, PeakError::WaitForNextHour);
        m.require_fresh(&p, now)?;
        m.accrue_funding(&p, now)?;
        let before = m.skew();
        let after = before + pos.side.sign() * pos.notional as i128;
        let price = fill_price(m.index, before, after, &p);
        match pos.side {
            Side::Long => m.oi_long += pos.notional,
            Side::Short => m.oi_short += pos.notional,
        }
        pos.status = Status::Open;
        pos.entry_price = price;
        pos.entry_funding = m.cum_funding(pos.side);
        pos.opened_at = now;
        emit!(PositionFilled { owner: pos.owner, app_id: m.app_id, side: pos.side, index: m.index, price, notional: pos.notional });
        Ok(())
    }

    /// Withdraw an order that has not filled yet. The collateral comes back;
    /// the open fee stays with the pool.
    pub fn cancel_order(ctx: Context<CancelOrder>) -> Result<()> {
        let pos = (*ctx.accounts.position).clone();
        require!(pos.status == Status::Pending, PeakError::WrongStatus);
        let cfg = &mut ctx.accounts.config;
        cfg.total_collateral -= pos.collateral;
        cfg.total_reserved -= pos.reserve;
        let bump = cfg.bump;
        let seeds: &[&[u8]] = &[b"config", &[bump]];
        token::transfer(ctx.accounts.pay_out().with_signer(&[seeds]), pos.collateral)?;
        emit!(OrderCancelled { owner: pos.owner, refund: pos.collateral });
        Ok(())
    }

    /// Step 1 of closing: the owner asks out. The exit price is the first
    /// index posted after this hour, so closing has the same no-peeking rule.
    pub fn close_position(ctx: Context<RequestClose>) -> Result<()> {
        let pos = &mut ctx.accounts.position;
        require!(pos.status == Status::Open, PeakError::WrongStatus);
        pos.status = Status::Closing;
        pos.after_hour = ctx.accounts.market.last_hour;
        emit!(OrderPlaced { owner: pos.owner, app_id: ctx.accounts.market.app_id, side: pos.side, collateral: pos.collateral, notional: pos.notional, after_hour: pos.after_hour, fee: 0, closing: true });
        Ok(())
    }

    /// Step 2 of closing, callable by anyone once a newer hour is in: pays the
    /// owner at that index, net of the premium for the open interest removed.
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
        emit!(PositionClosed { owner: pos.owner, app_id, exit_price: price, pnl: v.pnl, funding: v.funding, payout, liquidated: false });
        Ok(())
    }

    /// Anyone may close a filled position whose equity at the current mark is
    /// under maintenance margin. Liquidation does not wait for the next hour:
    /// it protects the pool, and the mark already carries the premium.
    pub fn liquidate(ctx: Context<Liquidate>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = ctx.accounts.config.params;
        let pos = (*ctx.accounts.position).clone();
        require!(pos.status == Status::Open || pos.status == Status::Closing, PeakError::WrongStatus);
        let (v, app_id, price) = {
            let m = &mut ctx.accounts.market;
            m.require_fresh(&p, now)?;
            m.accrue_funding(&p, now)?;
            let price = fill_price(m.index, m.skew(), m.skew(), &p);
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
        emit!(PositionClosed { owner: pos.owner, app_id, exit_price: price, pnl: v.pnl, funding: v.funding, payout: to_owner, liquidated: true });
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

pub struct Valuation {
    pub pnl: i128,
    pub funding: i128,
    pub equity: i128,
}

/// Prices carry six decimals of the player count: 100,000 players = 100_000_000_000.
pub const PRICE_SCALE: u128 = 1_000_000;

/// The price a trade fills at: the index plus a premium proportional to the
/// average long-minus-short open interest during the trade (before and after
/// it). Joining the crowded side costs more and joining the light side pays
/// better, so the price carries what traders expect, not only the last count.
/// Capped at `max_premium_bps` either way.
pub fn fill_price(index: u64, skew_before: i128, skew_after: i128, p: &ConfigParams) -> u64 {
    let scale = p.skew_scale as i128;
    let cap = p.max_premium_bps as i128 * scale / BPS as i128;
    let avg = ((skew_before + skew_after) / 2).clamp(-cap, cap);
    let base = index as i128 * PRICE_SCALE as i128;
    (base + base * avg / scale) as u64
}

/// Mark a position at `price`. Profit is capped at the reserve the pool set
/// aside for it, so the pool can always pay.
pub fn value(pos: &Position, m: &Market, price: u64) -> Valuation {
    let n = pos.notional as i128;
    let move_ = (price as i128 - pos.entry_price as i128) * n / pos.entry_price as i128;
    let raw = match pos.side {
        Side::Long => move_,
        Side::Short => -move_,
    };
    let pnl = raw.min(pos.reserve as i128);
    let funding = ((m.cum_funding(pos.side) - pos.entry_funding) * n as u128 / FUNDING_SCALE) as i128;
    Valuation { pnl, funding, equity: pos.collateral as i128 + pnl - funding }
}

fn settle(cfg: &mut Config, m: &mut Market, pos: &Position) {
    cfg.total_collateral -= pos.collateral;
    cfg.total_reserved -= pos.reserve;
    match pos.side {
        Side::Long => m.oi_long -= pos.notional,
        Side::Short => m.oi_short -= pos.notional,
    }
}

// ---------------------------------------------------------------- state

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace)]
pub struct ConfigParams {
    pub keeper: Pubkey,
    pub max_leverage_bps: u64,
    pub maintenance_bps: u64,
    pub open_fee_bps: u64,
    pub liquidation_fee_bps: u64,
    pub max_profit_bps: u64,
    pub max_jump_bps: u64,
    pub funding_bps_per_day: u64,
    pub skew_scale: u64,
    pub max_premium_bps: u64,
    pub min_samples: u8,
    pub max_staleness_secs: i64,
}

impl ConfigParams {
    fn validate(&self) -> Result<()> {
        require!(self.max_leverage_bps >= BPS as u64, PeakError::BadParams);
        require!(self.maintenance_bps > 0 && (self.maintenance_bps as u128) < BPS, PeakError::BadParams);
        require!(self.max_profit_bps > 0, PeakError::BadParams);
        require!(self.max_jump_bps > 0, PeakError::BadParams);
        require!(self.min_samples > 0 && (self.min_samples as usize) <= WINDOW, PeakError::BadParams);
        require!(self.max_staleness_secs > 0, PeakError::BadParams);
        require!(self.skew_scale > 0, PeakError::BadParams);
        require!((self.max_premium_bps as u128) < BPS, PeakError::BadParams);
        Ok(())
    }
}

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub keeper: Pubkey,
    pub collateral_mint: Pubkey,
    pub lp_mint: Pubkey,
    pub vault: Pubkey,
    pub params: ConfigParams,
    pub total_collateral: u64,
    pub total_reserved: u64,
    pub bump: u8,
    pub vault_bump: u8,
    pub lp_bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Market {
    pub app_id: u32,
    pub samples: [u64; WINDOW],
    pub cursor: u8,
    pub count: u8,
    pub last_hour: i64,
    pub last_accepted: u64,
    pub held: u64,
    pub index: u64,
    pub index_ts: i64,
    pub oi_long: u64,
    pub oi_short: u64,
    pub cum_funding_long: u128,
    pub cum_funding_short: u128,
    pub last_funding_ts: i64,
    pub bump: u8,
}

impl Market {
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

    /// The heavier side pays the pool a fee per second proportional to how
    /// lopsided open interest is: zero when balanced, `funding_bps_per_day`
    /// when every open position points the same way.
    fn accrue_funding(&mut self, p: &ConfigParams, now: i64) -> Result<()> {
        let dt = (now - self.last_funding_ts).max(0) as u128;
        self.last_funding_ts = now;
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
    /// Collateral locked, waiting for the next hour's index to fill.
    Pending,
    /// Filled and marked to the index.
    Open,
    /// Owner asked out; settles at the next hour's index.
    Closing,
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub side: Side,
    pub status: Status,
    /// Pending/Closing: the order fills at the first index posted after this hour.
    pub after_hour: i64,
    pub collateral: u64,
    pub notional: u64,
    pub reserve: u64,
    /// Fill price, player count with `PRICE_SCALE` decimals.
    pub entry_price: u64,
    pub entry_funding: u128,
    pub opened_at: i64,
    pub bump: u8,
}

// ---------------------------------------------------------------- accounts

#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [b"config"], bump)]
    pub config: Account<'info, Config>,
    pub collateral_mint: Account<'info, Mint>,
    #[account(init, payer = admin, seeds = [b"vault"], bump, token::mint = collateral_mint, token::authority = config)]
    pub vault: Account<'info, TokenAccount>,
    #[account(init, payer = admin, seeds = [b"lp"], bump, mint::decimals = collateral_mint.decimals, mint::authority = config)]
    pub lp_mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(app_id: u32)]
pub struct ListMarket<'info> {
    #[account(mut, address = config.admin @ PeakError::NotAdmin)]
    pub admin: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(init, payer = admin, space = 8 + Market::INIT_SPACE, seeds = [b"market".as_ref(), app_id.to_le_bytes().as_ref()], bump)]
    pub market: Account<'info, Market>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct PostSample<'info> {
    #[account(address = config.keeper @ PeakError::NotKeeper)]
    pub keeper: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [b"market".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
}

#[derive(Accounts)]
pub struct Liquidity<'info> {
    pub owner: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [b"vault"], bump = config.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, seeds = [b"lp"], bump = config.lp_bump)]
    pub lp_mint: Account<'info, Mint>,
    #[account(mut, token::mint = config.collateral_mint, token::authority = owner)]
    pub owner_token: Account<'info, TokenAccount>,
    #[account(mut, token::mint = lp_mint, token::authority = owner)]
    pub owner_lp: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

impl<'info> Liquidity<'info> {
    /// What LP shares are backed by: the vault minus traders' collateral.
    fn pool_value(&self) -> u64 {
        self.vault.amount.saturating_sub(self.config.total_collateral)
    }
    /// What LPs may take out: the pool value minus what open positions could still win.
    fn free_liquidity(&self) -> u64 {
        self.pool_value().saturating_sub(self.config.total_reserved)
    }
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
#[instruction(side: Side)]
pub struct OpenPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [b"market".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(init, payer = owner, space = 8 + Position::INIT_SPACE,
        seeds = [b"position".as_ref(), market.key().as_ref(), owner.key().as_ref(), &[side as u8]], bump)]
    pub position: Account<'info, Position>,
    #[account(mut, seeds = [b"vault"], bump = config.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = config.collateral_mint, token::authority = owner)]
    pub owner_token: Account<'info, TokenAccount>,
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
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [b"market".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(mut, has_one = market,
        seeds = [b"position".as_ref(), market.key().as_ref(), position.owner.as_ref(), &[position.side as u8]], bump = position.bump)]
    pub position: Account<'info, Position>,
}

#[derive(Accounts)]
pub struct RequestClose<'info> {
    pub owner: Signer<'info>,
    #[account(seeds = [b"market".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(mut, has_one = owner, has_one = market,
        seeds = [b"position".as_ref(), market.key().as_ref(), owner.key().as_ref(), &[position.side as u8]], bump = position.bump)]
    pub position: Account<'info, Position>,
}

#[derive(Accounts)]
pub struct CancelOrder<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(seeds = [b"market".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(mut, close = owner, has_one = owner, has_one = market,
        seeds = [b"position".as_ref(), market.key().as_ref(), owner.key().as_ref(), &[position.side as u8]], bump = position.bump)]
    pub position: Account<'info, Position>,
    #[account(mut, seeds = [b"vault"], bump = config.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = config.collateral_mint, token::authority = owner)]
    pub owner_token: Account<'info, TokenAccount>,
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
    /// CHECK: receives the payout's rent refund; pinned by `has_one = owner`.
    #[account(mut)]
    pub owner: UncheckedAccount<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [b"market".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(mut, close = owner, has_one = owner, has_one = market,
        seeds = [b"position".as_ref(), market.key().as_ref(), owner.key().as_ref(), &[position.side as u8]], bump = position.bump)]
    pub position: Account<'info, Position>,
    #[account(mut, seeds = [b"vault"], bump = config.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = config.collateral_mint, token::authority = owner)]
    pub owner_token: Account<'info, TokenAccount>,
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
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [b"market".as_ref(), market.app_id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(mut, close = owner, has_one = owner, has_one = market,
        seeds = [b"position".as_ref(), market.key().as_ref(), owner.key().as_ref(), &[position.side as u8]], bump = position.bump)]
    pub position: Account<'info, Position>,
    #[account(mut, seeds = [b"vault"], bump = config.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = config.collateral_mint, token::authority = owner)]
    pub owner_token: Account<'info, TokenAccount>,
    #[account(mut, token::mint = config.collateral_mint)]
    pub liquidator_token: Account<'info, TokenAccount>,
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
pub struct SampleAccepted { pub app_id: u32, pub hour: i64, pub players: u64, pub index: u64, pub samples: u8 }
#[event]
pub struct SampleHeld { pub app_id: u32, pub hour: i64, pub players: u64 }
#[event]
pub struct LiquidityMoved { pub owner: Pubkey, pub amount: u64, pub shares: u64, pub deposit: bool }
#[event]
pub struct OrderPlaced { pub owner: Pubkey, pub app_id: u32, pub side: Side, pub collateral: u64, pub notional: u64, pub after_hour: i64, pub fee: u64, pub closing: bool }
#[event]
pub struct OrderCancelled { pub owner: Pubkey, pub refund: u64 }
#[event]
pub struct PositionFilled { pub owner: Pubkey, pub app_id: u32, pub side: Side, pub index: u64, pub price: u64, pub notional: u64 }
#[event]
pub struct PositionClosed { pub owner: Pubkey, pub app_id: u32, pub exit_price: u64, pub pnl: i128, pub funding: i128, pub payout: u64, pub liquidated: bool }

#[error_code]
pub enum PeakError {
    #[msg("Only the admin can do this")] NotAdmin,
    #[msg("Only the keeper can post samples")] NotKeeper,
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
    #[msg("That liquidity backs open positions")] LiquidityReserved,
    #[msg("The position is above maintenance margin")] Healthy,
    #[msg("Invalid parameters")] BadParams,
    #[msg("The position is not in the state this needs")] WrongStatus,
    #[msg("Orders fill at the next hour's index; that hour is not in yet")] WaitForNextHour,
}
