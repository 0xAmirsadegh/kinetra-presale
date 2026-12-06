import { useState } from "react";
import { formatUnits, parseEther } from "viem";
import { useAccount, useBalance, useReadContract } from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { ADDRESSES, faucet, presale } from "../contracts";
import { duration, fmt, fmtEth } from "../format";
import type { Sale } from "../useSale";
import { usePosition } from "../useSale";
import { useNow } from "../useNow";
import { useTx } from "../useTx";
import { useWrite } from "../useWrite";
import { TxStatus } from "./TxStatus";
import { AddTokenButton } from "./AddTokenButton";

type Hash = `0x${string}`;
const GAS_RESERVE = parseEther("0.00005"); // kept back for the buy transaction's own fee

function parseEth(value: string): bigint {
  try {
    return value.trim() ? parseEther(value.trim()) : 0n;
  } catch {
    return 0n;
  }
}

export function BuyCard({ sale }: { sale: Sale }) {
  const { address } = useAccount();
  const now = Math.floor(useNow(1000) / 1000);
  const write = useWrite();
  const queryClient = useQueryClient();
  const pos = usePosition();
  const buyTx = useTx();
  const gasTx = useTx();
  const actionTx = useTx();
  const [amount, setAmount] = useState("");

  const { data: balance } = useBalance({ address, query: { enabled: !!address, refetchInterval: 10_000 } });
  const { data: nextDripAt } = useReadContract({
    ...faucet,
    functionName: "nextDripAt",
    args: address ? [address] : undefined,
    query: { enabled: !!address, refetchInterval: 15_000 },
  });

  const eth = balance?.value ?? 0n;
  const value = parseEth(amount);
  const walletLeft = sale.maxContribution > pos.contributed ? sale.maxContribution - pos.contributed : 0n;
  const capLeft = sale.hardCap > sale.totalRaised ? sale.hardCap - sale.totalRaised : 0n;
  const spendable = eth > GAS_RESERVE ? eth - GAS_RESERVE : 0n;
  const maxBuy = [walletLeft, capLeft, spendable].reduce((a, b) => (b < a ? b : a));

  const needsGas = eth < sale.minContribution + GAS_RESERVE;
  const dripWait = Number(nextDripAt ?? 0n) - now;

  let error = "";
  if (value > 0n) {
    if (value > eth) error = "More than your ETH balance.";
    else if (value > walletLeft) error = `Wallet limit: you can add up to ${fmtEth(walletLeft)} ETH.`;
    else if (value < sale.minContribution && value < capLeft) error = `Minimum is ${fmtEth(sale.minContribution)} ETH.`;
  }
  const receive = (value > capLeft ? capLeft : value) * sale.rate / 10n ** 18n;

  async function getGas() {
    await gasTx.run(async () => {
      const call = () =>
        fetch("/api/drip", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address }),
        });
      let res: Response;
      try {
        res = await call();
      } catch {
        await new Promise((r) => setTimeout(r, 1500));
        try {
          res = await call();
        } catch {
          throw new Error("Couldn't reach the gas service. Check your connection and try again.");
        }
      }
      const body = (await res.json().catch(() => ({}))) as { hash?: Hash; error?: string };
      if (!res.ok || !body.hash) {
        if (res.status === 429 || res.status === 409) setTimeout(() => queryClient.invalidateQueries(), 3000);
        throw new Error(body.error ?? `Gas service unavailable (${res.status}).`);
      }
      return body.hash;
    });
  }

  function buy() {
    buyTx.run(async () => {
      const h = await write({ ...presale, functionName: "buy", args: [[]], value });
      setAmount("");
      return h;
    });
  }

  const vestedPct = pos.purchased > 0n ? Number((pos.vested * 10_000n) / pos.purchased) / 100 : 0;
  const live = sale.phase === "Public";

  return (
    <article className="card buy-card">
      <header className="card-head">
        <h2>Your participation</h2>
        <p className="muted">Test ETH only. Nothing here has real value.</p>
      </header>

      <dl className="facts facts-2">
        <div>
          <dt>Your test ETH</dt>
          <dd>{fmtEth(eth, 5)}</dd>
        </div>
        <div>
          <dt>Your allocation</dt>
          <dd>{fmt(pos.purchased, 0)} KNTR</dd>
        </div>
      </dl>
      {pos.purchased > 0n && <AddTokenButton address={ADDRESSES.token} symbol="KNTR" />}

      {needsGas && (live || sale.phase === "Allowlist") && (
        <div className="notice">
          <p>
            <strong>No test ETH?</strong> We'll send you {fmtEth(parseEther("0.0005"))} ETH. Our relayer pays the
            fee.
          </p>
          <button className="btn btn-secondary btn-block" onClick={getGas} disabled={gasTx.busy || dripWait > 0}>
            {gasTx.busy ? "Sending…" : dripWait > 0 ? `Next drip in ${duration(dripWait)}` : "Get free test ETH"}
          </button>
          <TxStatus tx={gasTx} signingText="Requesting test ETH…" doneText="Test ETH received. You can buy now." />
        </div>
      )}

      {sale.phase === "Allowlist" && (
        <p className="notice">
          The allowlist round is for pre-approved wallets only. The public sale opens in{" "}
          {duration(sale.publicStart - now)}.
        </p>
      )}

      {live && (
        <>
          <label className="field">
            <span className="field-label">
              Amount <span className="muted">Max {fmtEth(maxBuy, 5)} ETH</span>
            </span>
            <div className="input-row">
              <input
                inputMode="decimal"
                placeholder="0.0003"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(",", "."))}
                aria-invalid={!!error}
              />
              <span className="unit">ETH</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAmount(formatUnits(maxBuy, 18))}>
                Max
              </button>
            </div>
            {error ? (
              <span className="field-error">{error}</span>
            ) : (
              <span className="hint">
                {value > 0n ? `You receive ≈ ${fmt(receive, 2)} KNTR` : `Enter an amount, e.g. 0.0003 ETH = ${fmt(sale.rate * 3n / 10_000n, 0)} KNTR`}
              </span>
            )}
          </label>
          <button className="btn btn-primary btn-block" onClick={buy} disabled={buyTx.busy || !!error || value === 0n}>
            {buyTx.busy ? "Buying…" : "Buy KNTR"}
          </button>
          <TxStatus tx={buyTx} doneText="Purchase confirmed. Your allocation is updated." />
        </>
      )}

      {sale.phase === "AwaitingFinalization" && (
        <p className="notice">The sale is closed. Claims open as soon as it is finalized.</p>
      )}

      {sale.phase === "Claimable" && pos.purchased > 0n && (
        <div className="claim-box">
          <div className="vest-bar" role="img" aria-label={`${vestedPct}% unlocked`}>
            <div style={{ width: `${vestedPct}%` }} />
          </div>
          <p className="muted">
            {vestedPct.toLocaleString("en-US", { maximumFractionDigits: 1 })}% unlocked · {fmt(pos.claimed, 0)} claimed
          </p>
          <button
            className="btn btn-primary btn-block"
            onClick={() => actionTx.run(() => write({ ...presale, functionName: "claim" }))}
            disabled={actionTx.busy || pos.claimable === 0n}
          >
            {actionTx.busy ? "Claiming…" : `Claim ${fmt(pos.claimable, 2)} KNTR`}
          </button>
          <TxStatus tx={actionTx} doneText="Tokens sent to your wallet." />
        </div>
      )}

      {sale.phase === "Refunding" && pos.contributed > 0n && (
        <div className="claim-box">
          <p>The sale did not reach its soft cap, so your ETH is refundable in full.</p>
          <button
            className="btn btn-primary btn-block"
            onClick={() => actionTx.run(() => write({ ...presale, functionName: "refund" }))}
            disabled={actionTx.busy}
          >
            {actionTx.busy ? "Refunding…" : `Refund ${fmtEth(pos.contributed)} ETH`}
          </button>
          <TxStatus tx={actionTx} doneText="Refund sent to your wallet." />
        </div>
      )}

      {pos.contributed > 0n && (
        <p className="muted small">You've contributed {fmtEth(pos.contributed)} ETH to this sale.</p>
      )}
    </article>
  );
}
