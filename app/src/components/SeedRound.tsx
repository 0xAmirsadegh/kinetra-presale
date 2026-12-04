import { useState } from "react";
import { isAddress, type Address } from "viem";
import { useAccount, useReadContracts } from "wagmi";
import { ADDRESSES, multicall3, presaleAbi, SEED_ROUND } from "../contracts";
import { addressUrl, date, fmt, fmtEth, shortAddress, txUrl } from "../format";
import { useNow } from "../useNow";
import { useSale } from "../useSale";

const DAY = 86_400;
const BPS = 10_000n;

/** Mirrors TokenPresale.vestedAmount() so the UI can tick between reads. */
function vestedAt(total: bigint, tgeBps: number, claimStart: number, duration: number, t: number): bigint {
  if (claimStart === 0 || t < claimStart) return 0n;
  const atTge = (total * BigInt(tgeBps)) / BPS;
  if (duration === 0 || t - claimStart >= duration) return total;
  return atTge + ((total - atTge) * BigInt(t - claimStart)) / BigInt(duration);
}

const pct = (part: bigint, total: bigint) => (total > 0n ? Number((part * 10_000n) / total) / 100 : 0);

export function SeedRound() {
  const seedAddress = SEED_ROUND.address as Address;
  const sale = useSale(seedAddress, !!SEED_ROUND.address);
  const { address: me } = useAccount();
  const buyers = SEED_ROUND.buyers.filter((b) => isAddress(b.address));
  const [input, setInput] = useState<string>(buyers[0]?.address ?? "");
  const wallet = isAddress(input.trim()) ? (input.trim() as Address) : undefined;
  const nowSec = Math.floor(useNow(1000) / 1000);

  const seed = { address: seedAddress, abi: presaleAbi } as const;
  const args = wallet ? ([wallet] as const) : undefined;
  const { data } = useReadContracts({
    contracts: [
      { ...seed, functionName: "purchased", args },
      { ...seed, functionName: "claimed", args },
      { ...seed, functionName: "vestedAmount", args },
      { ...seed, functionName: "contributed", args },
      { ...multicall3, functionName: "getCurrentBlockTimestamp" },
    ],
    query: { enabled: !!wallet && !!SEED_ROUND.address, refetchInterval: 10_000 },
  });
  const r = (i: number) => (data?.[i]?.result as bigint | undefined) ?? 0n;
  const purchased = r(0);
  const claimed = r(1);
  const vestedOnChain = r(2);
  const contributed = r(3);
  const blockTime = Number(r(4));
  const loaded = data?.[0]?.status === "success";

  const { tgeBps, claimStart, vestingDuration } = sale;
  const fullAt = claimStart + vestingDuration;
  const finalized = sale.phase === "Claimable" && claimStart > 0;
  const elapsedPct = finalized ? Math.min(100, ((nowSec - claimStart) / vestingDuration) * 100) : 0;
  const dayNow = finalized ? Math.min(vestingDuration / DAY, (nowSec - claimStart) / DAY) : 0;

  // Live values tick every second; the "check" uses the exact block the contract answered at.
  const vestedLive = vestedAt(purchased, tgeBps, claimStart, vestingDuration, nowSec);
  const claimableLive = vestedLive > claimed ? vestedLive - claimed : 0n;
  const vestedFormula = vestedAt(purchased, tgeBps, claimStart, vestingDuration, blockTime);
  const matches = loaded && blockTime > 0 && vestedFormula === vestedOnChain;
  const elapsedAtBlock = blockTime > claimStart ? (blockTime - claimStart) / DAY : 0;

  const vestDays = Math.round(vestingDuration / DAY);
  const tgePct = tgeBps / 100;
  const milestones = [0, 1 / 3, 2 / 3, 1].map((f) => {
    const t = claimStart + Math.round(vestingDuration * f);
    return { label: f === 0 ? "At TGE" : `Day ${Math.round(vestDays * f)}`, t, amount: vestedAt(purchased, tgeBps, claimStart, vestingDuration, t) };
  });

  if (!SEED_ROUND.address) return null;

  return (
    <section className="section" id="vesting" aria-labelledby="vesting-title">
      <div className="section-head">
        <p className="eyebrow">Completed round · Verifiable on-chain</p>
        <h2 id="vesting-title">Vesting, proven live</h2>
        <p className="muted">
          A short seed round was run, finalized and partly claimed on Base Sepolia. Pick a wallet and watch its tokens
          unlock in real time, straight from the contract.
        </p>
      </div>

      <div className="sale-grid">
        <article className="card seed-card" aria-busy={!sale.loaded}>
          <header className="sale-head">
            <span className={`badge ${elapsedPct >= 100 ? "badge-done" : "badge-live"}`}>
              <span className="badge-dot" aria-hidden="true" />
              {!finalized ? "Loading round…" : elapsedPct >= 100 ? "Fully vested" : "Vesting in progress"}
            </span>
            <a className="countdown" href={`${addressUrl(seedAddress)}#code`} target="_blank" rel="noreferrer">
              {shortAddress(seedAddress)} ↗
            </a>
          </header>

          <div className="raised">
            <p className="raised-value">
              {fmtEth(sale.totalRaised)} <span>ETH raised</span>
            </p>
            <p className="muted">Soft cap met · finalized {finalized ? date(claimStart) : "—"}</p>
          </div>

          <div className="timeline-bar" role="img" aria-label={`Vesting ${elapsedPct.toFixed(1)}% elapsed`}>
            <div className="timeline-fill" style={{ width: `${elapsedPct}%` }} />
          </div>
          <div className="timeline-labels">
            <span>TGE</span>
            <span>
              Day {dayNow.toLocaleString("en-US", { maximumFractionDigits: 1 })} of {vestDays}
            </span>
            <span>{finalized ? date(fullAt) : "—"}</span>
          </div>

          <dl className="facts">
            <div>
              <dt>Tokens sold</dt>
              <dd>{fmt(sale.totalSold, 0)} KNTR</dd>
            </div>
            <div>
              <dt>At TGE</dt>
              <dd>{tgePct}% unlocked</dd>
            </div>
            <div>
              <dt>Then</dt>
              <dd>Linear over {vestDays} days</dd>
            </div>
            <div>
              <dt>Fully unlocked</dt>
              <dd>{finalized ? date(fullAt) : "—"}</dd>
            </div>
          </dl>

          {SEED_ROUND.proofs.length > 0 && (
            <div className="proofs">
              <p className="proofs-title">On-chain evidence</p>
              <ul>
                {SEED_ROUND.proofs.map((p) => (
                  <li key={p.hash}>
                    <span>{p.label}</span>
                    <a className="mono" href={txUrl(p.hash)} target="_blank" rel="noreferrer">
                      {p.hash.slice(0, 10)}… ↗
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </article>

        <article className="card lookup-card">
          <div className="card-head">
            <h2>Check any wallet</h2>
            <p className="muted">Read-only. Nothing to connect or sign.</p>
          </div>

          <div className="chips" role="group" aria-label="Choose a wallet">
            {buyers.map((b) => (
              <button
                key={b.address}
                type="button"
                className={`chip${input.toLowerCase() === b.address.toLowerCase() ? " chip-on" : ""}`}
                onClick={() => setInput(b.address)}
              >
                {b.label}
              </button>
            ))}
            {me && (
              <button
                type="button"
                className={`chip${input.toLowerCase() === me.toLowerCase() ? " chip-on" : ""}`}
                onClick={() => setInput(me)}
              >
                My wallet
              </button>
            )}
          </div>

          <label className="field-label" htmlFor="lookup">
            Wallet address
          </label>
          <input
            id="lookup"
            className="text-input mono"
            placeholder="0x…"
            spellCheck={false}
            autoComplete="off"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          {input && !wallet && <p className="field-error">That doesn't look like a wallet address.</p>}

          {wallet && loaded && purchased === 0n && (
            <p className="muted lookup-empty">This wallet didn't take part in the seed round.</p>
          )}

          {wallet && loaded && purchased > 0n && (
            <>
              <dl className="facts lookup-facts">
                <div>
                  <dt>Bought</dt>
                  <dd>{fmt(purchased, 0)} KNTR</dd>
                  <span className="sub">for {fmtEth(contributed)} ETH</span>
                </div>
                <div>
                  <dt>Unlocked now</dt>
                  <dd>{fmt(vestedLive, 2)} KNTR</dd>
                  <span className="sub">{pct(vestedLive, purchased).toFixed(2)}% of total</span>
                </div>
                <div>
                  <dt>Already claimed</dt>
                  <dd>{fmt(claimed, 2)} KNTR</dd>
                </div>
                <div className="tile-accent">
                  <dt>Claimable now</dt>
                  <dd className="ticker">{fmt(claimableLive, 4)} KNTR</dd>
                </div>
              </dl>

              <div className="stack-bar" role="img" aria-label="Claimed, claimable and locked tokens">
                <div className="seg-claimed" style={{ width: `${pct(claimed, purchased)}%` }} />
                <div className="seg-claimable" style={{ width: `${pct(claimableLive, purchased)}%` }} />
              </div>
              <ul className="legend">
                <li><span className="dot dot-claimed" />Claimed</li>
                <li><span className="dot dot-claimable" />Claimable</li>
                <li><span className="dot dot-locked" />Still locked</li>
              </ul>

              <div className={`check ${matches ? "check-ok" : ""}`}>
                <p className="check-title">{matches ? "✓ Contract matches the published formula" : "Checking against the contract…"}</p>
                <p className="mono small">
                  {tgePct}% + {100 - tgePct}% × {elapsedAtBlock.toFixed(3)} / {vestDays} days = {fmt(vestedFormula, 4)} KNTR
                </p>
                <p className="mono small muted">vestedAmount() on-chain = {fmt(vestedOnChain, 4)} KNTR</p>
              </div>

              <table className="schedule">
                <caption>Unlock schedule for this wallet</caption>
                <tbody>
                  {milestones.map((m) => (
                    <tr key={m.label} className={nowSec >= m.t ? "past" : ""}>
                      <th scope="row">{m.label}</th>
                      <td>{date(m.t)}</td>
                      <td className="mono">{fmt(m.amount, 0)} KNTR</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <a
                className="btn btn-ghost btn-sm btn-block"
                href={`${addressUrl(ADDRESSES.token).replace("/address/", "/token/")}?a=${wallet}`}
                target="_blank"
                rel="noreferrer"
              >
                See this wallet's KNTR transfers on BaseScan ↗
              </a>
            </>
          )}
        </article>
      </div>
    </section>
  );
}
