# Kinetra Token Sale

**A buyer-protected token presale: allowlist and public rounds, soft and hard caps, guaranteed refunds and vested claims, with a live dApp anyone can try with an empty wallet.**

![CI](https://github.com/0xAmirsadegh/kinetra-presale/actions/workflows/test.yml/badge.svg)
![Solidity](https://img.shields.io/badge/Solidity-0.8.28-363636)
![License](https://img.shields.io/badge/license-MIT-green)

**Live demo: [kinetra-presale.netlify.app](https://kinetra-presale.netlify.app)**. Connect any browser wallet, get free test ETH (we pay the fee) and join the sale.

> Demo project. Kinetra is a fictional brand, deployed on Base Sepolia testnet for demonstration only. Not audited; do not use with real funds without an independent security review.

---

## What it does

Most presale contracts ask buyers to trust the team with their money. This one makes the important promises enforceable on-chain:

| Contract | Purpose | Key features |
|---|---|---|
| [`TokenPresale`](src/TokenPresale.sol) | Fixed-price token sale | Allowlist phase (Merkle proofs) then public phase · soft and hard cap · min / max per wallet · partial fill at the hard cap with automatic excess refund · refunds if the soft cap is missed or the sale is cancelled · TGE unlock + linear vesting for buyers |
| [`KinetraToken`](src/KinetraToken.sol) | The token (KNTR) | Fixed 500M supply, no mint, no owner · EIP-2612 gasless approvals · burnable |
| [`EthFaucet`](src/EthFaucet.sol) | Gas station for the demo | A backend relayer sends visitors a small amount of test ETH, one drip per wallet per day, enforced on-chain |

## Buyer protections

- **Your ETH can't leave early.** Raised funds move to the team only through `finalize()`, which requires the soft cap to be met and the sale to be over (or the hard cap reached).
- **Refunds are guaranteed.** If the soft cap is missed, or the team cancels, every buyer can call `refund()` and get back exactly what they paid.
- **No overselling.** A purchase reverts if the contract doesn't hold enough tokens to honour it.
- **No overpaying.** A buy that would overshoot the hard cap is partially filled and the excess is returned in the same transaction.
- **Fair release.** Tokens unlock as a TGE share at finalization, then linearly. Anyone can see exactly what's claimable.

## Sale lifecycle

```mermaid
stateDiagram-v2
    [*] --> Upcoming
    Upcoming --> Allowlist: allowlistStart
    Allowlist --> Public: publicStart
    Public --> AwaitingFinalization: end or hard cap, soft cap met
    Public --> Refunding: end, soft cap missed
    Upcoming --> Refunding: owner cancels
    Allowlist --> Refunding: owner cancels
    Public --> Refunding: owner cancels
    AwaitingFinalization --> Claimable: owner finalizes
    Claimable --> [*]: buyers claim vested tokens
    Refunding --> [*]: buyers refund in full
```

## Live demo dApp

The [`app/`](app) folder holds the front-end, deployed on Netlify.

- **Stack:** React, TypeScript, Vite, wagmi and viem. Browser wallets are discovered automatically through EIP-6963.
- **Gasless onboarding:** a Netlify Function ([`app/netlify/functions/drip.ts`](app/netlify/functions/drip.ts)) acts as the relayer and calls `EthFaucet.dripTo`, so a brand-new wallet gets enough test ETH to buy. The relayer key lives only in Netlify's environment variables.
- **One screen for the whole lifecycle:** the same card switches between buying, waiting for finalization, claiming vested tokens and refunding, based on the contract's `phase()`.
- **Safe input:** limits, minimums and balance are checked before the wallet opens, and Max always keeps a little ETH back for gas.
- **Resilient RPC:** reads, gas estimation and the relayer use a fallback list of public Base Sepolia RPCs.

```bash
cd app && npm install && npm run dev
```

## Design decisions

- **Phase is derived, not stored.** `phase()` is computed from time, caps and two flags, so the contract can never get stuck in a stale state.
- **Merkle allowlist.** A single 32-byte root covers any number of addresses. Leaves use OpenZeppelin's double-hashed `StandardMerkleTree` format, compatible with `@openzeppelin/merkle-tree`.
- **Immutable sale terms.** Price, caps, limits, dates and vesting are fixed at deployment, so buyers know the rules can't change mid-sale. Only the allowlist root and pause switch stay adjustable.
- **Checks-effects-interactions everywhere,** plus reentrancy guards on every function that moves ETH or tokens.
- **Rounds are separate contracts.** A seed round and a public round are two deployments of the same audited code, each with its own terms.

## Testing

```bash
forge test            # unit + fuzz tests
forge test --gas-report
```

- **Presale:** phase progression, allowlist proofs (valid, stolen, missing), min / max limits, hard-cap partial fill, finalize rules, TGE + linear vesting, refunds after a failed or cancelled sale, token recovery, pause, access control
- **Faucet:** relayer-only drips, cooldown, skip wallets that already have gas, empty faucet, reentrancy attempt, admin
- **Fuzz properties:** claims never exceed purchases and reach them exactly at the end of vesting · in a failed sale every buyer gets back exactly what they paid and the contract ends empty

## Quick start

```bash
git clone https://github.com/0xAmirsadegh/kinetra-presale.git
cd kinetra-presale
forge install OpenZeppelin/openzeppelin-contracts@v5.1.0 foundry-rs/forge-std
forge build && forge test
```

## Deploy

```bash
cp .env.example .env && source .env
export RELAYER_ADDRESS=0x...        # backend wallet that pays visitors' gas
forge script script/Deploy.s.sol --rpc-url base_sepolia \
  --account deployer --sender <YOUR_ADDRESS> --broadcast --verify
```

`script/DeployRound.s.sol` deploys an extra round (for example a short seed round) for the same token.

## Deployments (Base Sepolia)

| Contract | Address |
|---|---|
| KinetraToken | [`0xe423e855fF5e733A49f1786537692dEb4c8F1430`](https://sepolia.basescan.org/address/0xe423e855fF5e733A49f1786537692dEb4c8F1430#code) |
| TokenPresale (public round) | [`0xc58505f22cd6CE56c3F179847eB90F0A4Ed89Ded`](https://sepolia.basescan.org/address/0xc58505f22cd6CE56c3F179847eB90F0A4Ed89Ded#code) |
| EthFaucet | [`0x043Df84C2dD5015e18e3f06630E0D379d3E8b326`](https://sepolia.basescan.org/address/0x043Df84C2dD5015e18e3f06630E0D379d3E8b326#code) |

## Security notes

- Built on audited OpenZeppelin 5 primitives (`SafeERC20`, `MerkleProof`, `ReentrancyGuard`, `Ownable2Step`, `Pausable`).
- The owner can pause buying, update the allowlist root, cancel before finalization, and finalize a successful sale. The owner cannot take buyers' ETH from a sale that missed its soft cap, and cannot change the price, caps or vesting.
- Assumes a standard ERC-20 sale token (no fee-on-transfer or rebasing).
- Recommended for production: owner held by a multisig, KYC / jurisdiction checks where required, and an independent audit.

## License

MIT
