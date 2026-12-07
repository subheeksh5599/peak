//! PEAK: perpetual futures on how many people are playing a game.
//!
//! One market per Steam game. The traded index is the mean of the last
//! hourly player-count samples (a rolling 24-hour average), computed here,
//! on chain, from samples the keeper posts once an hour. A one-hour jump
//! beyond `max_jump_bps` is held and only counts once the next hour
//! confirms it.
//!
//! Traders post USDC collateral and go long or short with up to
//! `max_leverage_bps` leverage. A pool of liquidity providers is the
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
        let m = &mut ctx.accounts.market;
        m.accrue_funding(&p, now)?;
        match side {
            Side::Long => m.oi_long += notional,
            Side::Short => m.oi_short += notional,
        }
        let (market_key, app_id, index, entry_funding) = (m.key(), m.app_id, m.index, m.cum_funding(side));

        let pos = &mut ctx.accounts.position;
        pos.owner = ctx.accounts.owner.key();
        pos.market = market_key;
        pos.side = side;
        pos.collateral = posted;
        pos.notional = notional;
        pos.reserve = reserve;
        pos.entry_index = index;
        pos.entry_funding = entry_funding;
        pos.opened_at = now;
        pos.bump = ctx.bumps.position;
        emit!(PositionOpened { owner: pos.owner, app_id, side, collateral: posted, notional, entry_index: index, fee });
        Ok(())
    }

    pub fn close_position(ctx: Context<ClosePosition>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = ctx.accounts.config.params;
        let pos = (*ctx.accounts.position).clone();
        let (v, app_id, exit_index) = {
            let m = &mut ctx.accounts.market;
            m.require_fresh(&p, now)?;
            m.accrue_funding(&p, now)?;
            let v = value(&pos, m);
            settle(&mut ctx.accounts.config, m, &pos);
            (v, m.app_id, m.index)
        };
        let payout = v.equity.max(0) as u64;
        if payout > 0 {
            let bump = ctx.accounts.config.bump;
            let seeds: &[&[u8]] = &[b"config", &[bump]];
            token::transfer(ctx.accounts.pay_out().with_signer(&[seeds]), payout)?;
        }
        emit!(PositionClosed { owner: pos.owner, app_id, exit_index, pnl: v.pnl, funding: v.funding, payout, liquidated: false });
        Ok(())
    }

    pub fn liquidate(ctx: Context<Liquidate>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = ctx.accounts.config.params;
        let pos = (*ctx.accounts.position).clone();
        let (v, app_id, exit_index) = {
            let m = &mut ctx.accounts.market;
            m.require_fresh(&p, now)?;
            m.accrue_funding(&p, now)?;
            let v = value(&pos, m);
            let maintenance = mul_bps(pos.notional, p.maintenance_bps) as i128;
            require!(v.equity < maintenance, PeakError::Healthy);
            settle(&mut ctx.accounts.config, m, &pos);
            (v, m.app_id, m.index)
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
        emit!(PositionClosed { owner: pos.owner, app_id, exit_index, pnl: v.pnl, funding: v.funding, payout: to_owner, liquidated: true });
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

/// Mark a position to the current index. Profit is capped at the reserve the
/// pool set aside for it, so the pool can always pay.
pub fn value(pos: &Position, m: &Market) -> Valuation {
    let n = pos.notional as i128;
    let move_ = (m.index as i128 - pos.entry_index as i128) * n / pos.entry_index as i128;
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
    fn cum_funding(&self, side: Side) -> u128 {
        match side {
            Side::Long => self.cum_funding_long,
            Side::Short => self.cum_funding_short,
        }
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

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum Side {
    Long,
    Short,
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub side: Side,
    pub collateral: u64,
    pub notional: u64,
    pub reserve: u64,
    pub entry_index: u64,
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
pub struct ClosePosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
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

impl<'info> ClosePosition<'info> {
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
pub struct PositionOpened { pub owner: Pubkey, pub app_id: u32, pub side: Side, pub collateral: u64, pub notional: u64, pub entry_index: u64, pub fee: u64 }
#[event]
pub struct PositionClosed { pub owner: Pubkey, pub app_id: u32, pub exit_index: u64, pub pnl: i128, pub funding: i128, pub payout: u64, pub liquidated: bool }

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
}
