# Case Study: Kinetra Token Sale

*Portfolio demo project: a buyer-protected token presale on an EVM Layer 2*

## The problem

A token sale asks buyers to send money before they get anything back, so they need to trust the rules, not the team. Many presale contracts fail that test: funds can be withdrawn before the target is met, refunds depend on the owner, a buy that crosses the cap overpays, or the contract sells more tokens than it holds. Vesting is often promised in a blog post but never enforced in code.

## The solution

One sale contract where every promise to buyers is enforced on-chain:

- **Two rounds.** An allowlist round checked with Merkle proofs, then a public round, with minimum and maximum contributions per wallet.
- **Soft and hard caps.** Raised ETH reaches the team only after the soft cap is met and the sale is finalized. A buy that would cross the hard cap is partly filled, and the extra ETH goes back in the same transaction.
- **Guaranteed refunds.** If the soft cap is missed or the sale is cancelled, every buyer can withdraw exactly what they paid, whenever they want.
- **Fixed rules.** Price, caps, limits, dates and vesting are set at deployment and can't change during the sale. The contract also refuses any purchase it can't cover with the tokens it holds.
- **Vested claims.** A share unlocks at TGE and the rest unlocks linearly. Anyone can check what each wallet can claim on-chain.
- **Try-it-yourself demo.** A relayer sends test ETH to new visitors, so anyone can buy with a brand-new, empty wallet.

## Proof, not promises

The public round runs for weeks, so a second, short seed round was run from start to finish on Base Sepolia: two buyers, finalization, and a first claim of 400 KNTR at TGE. The dApp's *Vesting, proven live* section lets anyone pick a wallet and watch its tokens unlock in real time. At the same block, it compares the published formula with the contract's own `vestedAmount()`.

## Results

- 3 contracts, ~400 lines of Solidity, fully commented with NatSpec
- 42 unit and fuzz tests covering caps, refunds, partial fills, allowlist proofs and vesting maths
- CI pipeline on every commit: formatting, build, tests, gas report
- Deployed and verified on Base Sepolia: [TokenPresale](https://sepolia.basescan.org/address/0xc58505f22cd6CE56c3F179847eB90F0A4Ed89Ded#code) · [KinetraToken](https://sepolia.basescan.org/address/0xe423e855fF5e733A49f1786537692dEb4c8F1430#code) · [EthFaucet](https://sepolia.basescan.org/address/0x043Df84C2dD5015e18e3f06630E0D379d3E8b326#code) · [Seed round](https://sepolia.basescan.org/address/0xAf59C9246bD3FEdFADbebaB750E1D8Ec0030F2f5)
- Live dApp at https://kinetra-presale.netlify.app: get free test ETH, buy, and follow the full sale lifecycle

## Tech stack

Solidity 0.8.28 · OpenZeppelin Contracts 5 · Foundry (forge, cast) · Merkle proofs · React · TypeScript · wagmi · viem · Netlify Functions · GitHub Actions · Base Sepolia (EVM Layer 2)

## What a client gets from this kind of work

- A sale contract that buyers can verify for themselves, which makes marketing the sale easier
- Clear documentation of every phase and edge case, ready for an auditor
- A buyer-facing dApp that shows each phase, refunds and claims without extra support work

**Links:** Live demo: https://kinetra-presale.netlify.app · Source code: https://github.com/0xAmirsadegh/kinetra-presale
