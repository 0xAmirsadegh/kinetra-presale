import { useAccount, useReadContracts } from "wagmi";
import type { Address } from "viem";
import { ADDRESSES, PHASES, presaleAbi, type PhaseName } from "./contracts";

/** All public data of a sale round in one multicall, refreshed every 10 s. */
export function useSale(address: Address = ADDRESSES.presale, enabled = true) {
  const presale = { address, abi: presaleAbi } as const;
  const { data, isLoading, refetch } = useReadContracts({
    contracts: [
      { ...presale, functionName: "phase" },
      { ...presale, functionName: "rate" },
      { ...presale, functionName: "softCap" },
      { ...presale, functionName: "hardCap" },
      { ...presale, functionName: "minContribution" },
      { ...presale, functionName: "maxContribution" },
      { ...presale, functionName: "allowlistStart" },
      { ...presale, functionName: "publicStart" },
      { ...presale, functionName: "end" },
      { ...presale, functionName: "tgeBps" },
      { ...presale, functionName: "vestingDuration" },
      { ...presale, functionName: "claimStart" },
      { ...presale, functionName: "totalRaised" },
      { ...presale, functionName: "totalSold" },
    ],
    query: { enabled, refetchInterval: 10_000 },
  });

  const r = (i: number) => data?.[i]?.result;
  const phaseIndex = r(0) as number | undefined;

  return {
    isLoading,
    refetch,
    loaded: phaseIndex !== undefined,
    phase: (phaseIndex !== undefined ? PHASES[phaseIndex] : undefined) as PhaseName | undefined,
    rate: (r(1) as bigint | undefined) ?? 0n,
    softCap: (r(2) as bigint | undefined) ?? 0n,
    hardCap: (r(3) as bigint | undefined) ?? 0n,
    minContribution: (r(4) as bigint | undefined) ?? 0n,
    maxContribution: (r(5) as bigint | undefined) ?? 0n,
    allowlistStart: Number((r(6) as bigint | number | undefined) ?? 0),
    publicStart: Number((r(7) as bigint | number | undefined) ?? 0),
    end: Number((r(8) as bigint | number | undefined) ?? 0),
    tgeBps: Number((r(9) as number | undefined) ?? 0),
    vestingDuration: Number((r(10) as bigint | number | undefined) ?? 0),
    claimStart: Number((r(11) as bigint | number | undefined) ?? 0),
    totalRaised: (r(12) as bigint | undefined) ?? 0n,
    totalSold: (r(13) as bigint | undefined) ?? 0n,
  };
}

export type Sale = ReturnType<typeof useSale>;

/** The connected wallet's position in the sale. */
export function usePosition() {
  const { address } = useAccount();
  const presale = { address: ADDRESSES.presale, abi: presaleAbi } as const;
  const args = address ? ([address] as const) : undefined;
  const { data } = useReadContracts({
    contracts: [
      { ...presale, functionName: "contributed", args },
      { ...presale, functionName: "purchased", args },
      { ...presale, functionName: "claimed", args },
      { ...presale, functionName: "claimable", args },
      { ...presale, functionName: "vestedAmount", args },
    ],
    query: { enabled: !!address, refetchInterval: 10_000 },
  });
  const r = (i: number) => (data?.[i]?.result as bigint | undefined) ?? 0n;
  return { contributed: r(0), purchased: r(1), claimed: r(2), claimable: r(3), vested: r(4) };
}
