import type { PhaseName } from "../contracts";
import { date, duration, fmt, fmtEth } from "../format";
import type { Sale } from "../useSale";
import { useNow } from "../useNow";

const BADGE: Record<PhaseName, { text: string; tone: "live" | "info" | "done" | "warn" }> = {
  Upcoming: { text: "Starting soon", tone: "info" },
  Allowlist: { text: "Allowlist round live", tone: "live" },
  Public: { text: "Public sale live", tone: "live" },
  AwaitingFinalization: { text: "Sale closed · finalizing", tone: "info" },
  Claimable: { text: "Sale complete · claims open", tone: "done" },
  Refunding: { text: "Refunds open", tone: "warn" },
};

export function SaleCard({ sale }: { sale: Sale }) {
  const now = Math.floor(useNow(1000) / 1000);
  const badge = sale.phase ? BADGE[sale.phase] : undefined;

  const raisedPct = sale.hardCap > 0n ? Number((sale.totalRaised * 10_000n) / sale.hardCap) / 100 : 0;
  const softPct = sale.hardCap > 0n ? Number((sale.softCap * 10_000n) / sale.hardCap) / 100 : 0;
  const softReached = sale.softCap > 0n && sale.totalRaised >= sale.softCap;
  const raisedLabel =
    sale.totalRaised > 0n && raisedPct < 0.1
      ? "<0.1%"
      : `${raisedPct.toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;

  let countdown = "";
  if (sale.phase === "Upcoming") countdown = `Starts in ${duration(sale.allowlistStart - now)}`;
  else if (sale.phase === "Allowlist") countdown = `Public sale in ${duration(sale.publicStart - now)}`;
  else if (sale.phase === "Public") countdown = `Ends in ${duration(sale.end - now)}`;
  else if (sale.end) countdown = `Ended ${date(sale.end)}`;

  const vestingDays = Math.round(sale.vestingDuration / 86_400);
  const hasAllowlist = sale.publicStart > sale.allowlistStart;

  return (
    <article className="card sale-card" aria-busy={!sale.loaded}>
      <header className="sale-head">
        {badge ? (
          <span className={`badge badge-${badge.tone}`}>
            <span className="badge-dot" aria-hidden="true" />
            {badge.text}
          </span>
        ) : (
          <span className="badge badge-info">Loading sale…</span>
        )}
        {countdown && <span className="countdown">{countdown}</span>}
      </header>

      <div className="raised">
        <p className="raised-value">
          {fmtEth(sale.totalRaised)} <span>ETH raised</span>
        </p>
        <p className="muted">of {fmtEth(sale.hardCap)} ETH hard cap</p>
      </div>

      <div className="progress" role="img" aria-label={`${raisedPct}% of the hard cap raised`}>
        <div className="progress-fill" style={{ width: `${Math.min(100, raisedPct)}%`, minWidth: sale.totalRaised > 0n ? 8 : 0 }} />
        <div className="progress-soft" style={{ left: `${softPct}%` }} />
      </div>
      <div className="progress-labels">
        <span
          className={`soft-label${softReached ? " soft-ok" : ""}`}
          style={{ left: `${softPct}%`, transform: softPct > 60 ? "translateX(calc(-100% + 6px))" : "translateX(-6px)" }}
        >
          {softReached ? "✓ Soft cap reached" : `↑ Soft cap ${fmtEth(sale.softCap)} ETH`}
        </span>
        <span>{raisedLabel} of hard cap</span>
      </div>

      <dl className="facts">
        <div>
          <dt>Price</dt>
          <dd>1 ETH = {fmt(sale.rate, 0)} KNTR</dd>
        </div>
        <div>
          <dt>Per wallet</dt>
          <dd>
            {fmtEth(sale.minContribution)} – {fmtEth(sale.maxContribution)} ETH
          </dd>
        </div>
        <div>
          <dt>Tokens sold</dt>
          <dd>{fmt(sale.totalSold, 0)} KNTR</dd>
        </div>
        <div>
          <dt>Unlock</dt>
          <dd>
            {sale.tgeBps / 100}% at TGE, rest over {vestingDays} days
          </dd>
        </div>
      </dl>

      <ol className="timeline">
        {hasAllowlist && (
          <li className={now >= sale.allowlistStart ? "done" : ""}>
            <span className="tl-dot" aria-hidden="true" />
            <div>
              <strong>Allowlist round</strong>
              <span className="muted">{sale.allowlistStart ? date(sale.allowlistStart) : "—"}</span>
            </div>
          </li>
        )}
        <li className={now >= sale.publicStart && sale.publicStart > 0 ? "done" : ""}>
          <span className="tl-dot" aria-hidden="true" />
          <div>
            <strong>Public sale opens</strong>
            <span className="muted">{sale.publicStart ? date(sale.publicStart) : "—"}</span>
          </div>
        </li>
        <li className={now >= sale.end && sale.end > 0 ? "done" : ""}>
          <span className="tl-dot" aria-hidden="true" />
          <div>
            <strong>Sale closes</strong>
            <span className="muted">{sale.end ? date(sale.end) : "—"}</span>
          </div>
        </li>
        <li className={sale.phase === "Claimable" ? "done" : ""}>
          <span className="tl-dot" aria-hidden="true" />
          <div>
            <strong>Claims open</strong>
            <span className="muted">
              {sale.claimStart ? date(sale.claimStart) : "after finalization"} · refunds if soft cap is missed
            </span>
          </div>
        </li>
      </ol>
    </article>
  );
}
