# Kinetra Token Sale

**A buyer-protected token presale: allowlist and public rounds, soft and hard caps, guaranteed refunds and vested claims, with a live dApp anyone can try with an empty wallet.**

![CI](https://github.com/0xAmirsadegh/kinetra-presale/actions/workflows/test.yml/badge.svg)
![Solidity](https://img.shields.io/badge/Solidity-0.8.28-363636)
![License](https://img.shields.io/badge/license-MIT-green)

**Live demo: [kinetra-presale.netlify.app](https://kinetra-presale.netlify.app)**. Connect any browser wallet, get free test ETH (we pay the fee) and join the sale. Short version for non-developers: [CASE_STUDY.md](CASE_STUDY.md).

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

## Vesting, proven on-chain

The public round runs for weeks, so a second, short **seed round** was run end to end to show finalization and vested claims on a real chain. The dApp's *Vesting, proven live* section reads it directly from the contract.

| | |
|---|---|
| Round | [`0xAf59C9246bD3FEdFADbebaB750E1D8Ec0030F2f5`](https://sepolia.basescan.org/address/0xAf59C9246bD3FEdFADbebaB750E1D8Ec0030F2f5) |
| Raised | 0.0032 ETH from two demo buyers (soft cap 0.0002 ETH) |
| Release | 20% at TGE, the rest linearly over 90 days |
| Finalized | Dec 4, 2026 · [tx](https://sepolia.basescan.org/tx/0x4c9df2ff7196fe2043537bba05c03a807139696dc70448eeb1b1a5249bd2442a) |
| First claim | Demo buyer 1 received 400 KNTR at TGE · [tx](https://sepolia.basescan.org/tx/0x5ca9ccae5ad437f033aa7802768a2d9b1216cd45a80a0debbfdd5a82008ea38d) |
| Second claim | Dec 12, 2026 (day 8): Demo buyer 1 received another 140.7 KNTR as linear vesting unlocked · [tx](https://sepolia.basescan.org/tx/0x7fd2f50fff101878975a9aeee0fe40844ddf96ad99885f0113d4306292d4c26c) |

Each buyer's unlocked amount follows one formula:

```
vested(t) = total × 20%  +  total × 80% × (t − claimStart) / 90 days
```

| Wallet | Bought | At TGE | Day 30 | Day 60 | Day 90 |
|---|---|---|---|---|---|
| Demo buyer 1 [`0xD7b6…90Fc`](https://sepolia.basescan.org/token/0xe423e855fF5e733A49f1786537692dEb4c8F1430?a=0xD7b6FBe6c681E5cbb33AD599edcce1ad473690Fc) | 2,000 KNTR | 400 | 933 | 1,467 | 2,000 |
| Demo buyer 2 [`0xA6e4…064E`](https://sepolia.basescan.org/token/0xe423e855fF5e733A49f1786537692dEb4c8F1430?a=0xA6e488aB6d4F14A2556FD240f90E0EB1dfA6064E) | 1,200 KNTR | 240 | 560 | 880 | 1,200 |

Demo buyer 1 claims along the way; Demo buyer 2 never claims, so its claimable balance keeps growing. For any wallet, the dApp recomputes the formula at the exact block the contract answered and checks it against `vestedAmount()`.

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
| TokenPresale (seed round, finalized) | [`0xAf59C9246bD3FEdFADbebaB750E1D8Ec0030F2f5`](https://sepolia.basescan.org/address/0xAf59C9246bD3FEdFADbebaB750E1D8Ec0030F2f5#code) |

## Security notes

- Built on audited OpenZeppelin 5 primitives (`SafeERC20`, `MerkleProof`, `ReentrancyGuard`, `Ownable2Step`, `Pausable`).
- The owner can pause buying, update the allowlist root, cancel before finalization, and finalize a successful sale. The owner cannot take buyers' ETH from a sale that missed its soft cap, and cannot change the price, caps or vesting.
- Assumes a standard ERC-20 sale token (no fee-on-transfer or rebasing).
- Recommended for production: owner held by a multisig, KYC / jurisdiction checks where required, and an independent audit.

## License

MIT
