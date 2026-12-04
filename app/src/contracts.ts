import { parseAbi } from "viem";

export const CHAIN_ID = 84532; // Base Sepolia
export const EXPLORER = "https://sepolia.basescan.org";
export const REPO_URL = "https://github.com/0xAmirsadegh/kinetra-presale";

export const ADDRESSES = {
  token: "0xe423e855fF5e733A49f1786537692dEb4c8F1430",
  presale: "0xc58505f22cd6CE56c3F179847eB90F0A4Ed89Ded",
  faucet: "0x043Df84C2dD5015e18e3f06630E0D379d3E8b326",
} as const;

export const tokenAbi = parseAbi([
  "function balanceOf(address account) view returns (uint256)",
  "function totalSupply() view returns (uint256)",
]);

export const presaleAbi = parseAbi([
  "function phase() view returns (uint8)",
  "function rate() view returns (uint256)",
  "function softCap() view returns (uint256)",
  "function hardCap() view returns (uint256)",
  "function minContribution() view returns (uint256)",
  "function maxContribution() view returns (uint256)",
  "function allowlistStart() view returns (uint64)",
  "function publicStart() view returns (uint64)",
  "function end() view returns (uint64)",
  "function tgeBps() view returns (uint16)",
  "function vestingDuration() view returns (uint64)",
  "function claimStart() view returns (uint64)",
  "function totalRaised() view returns (uint256)",
  "function totalSold() view returns (uint256)",
  "function contributed(address buyer) view returns (uint256)",
  "function purchased(address buyer) view returns (uint256)",
  "function claimed(address buyer) view returns (uint256)",
  "function claimable(address buyer) view returns (uint256)",
  "function vestedAmount(address buyer) view returns (uint256)",
  "function buy(bytes32[] proof) payable",
  "function refund()",
  "function claim()",
]);

export const faucetAbi = parseAbi([
  "function dripAmount() view returns (uint256)",
  "function cooldown() view returns (uint256)",
  "function nextDripAt(address account) view returns (uint256)",
  "function dripTo(address recipient)",
]);

export const token = { address: ADDRESSES.token, abi: tokenAbi } as const;
export const presale = { address: ADDRESSES.presale, abi: presaleAbi } as const;
export const faucet = { address: ADDRESSES.faucet, abi: faucetAbi } as const;

/** Mirrors TokenPresale.Phase */
export const PHASES = ["Upcoming", "Allowlist", "Public", "AwaitingFinalization", "Claimable", "Refunding"] as const;
export type PhaseName = (typeof PHASES)[number];
