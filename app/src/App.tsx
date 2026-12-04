import { useAccount } from "wagmi";
import { ADDRESSES, CHAIN_ID, REPO_URL, SEED_ROUND } from "./contracts";
import { addressUrl, shortAddress } from "./format";
import { useSale } from "./useSale";
import { Header, WalletButton } from "./components/Header";
import { SaleCard } from "./components/SaleCard";
import { BuyCard } from "./components/BuyCard";
import { SeedRound } from "./components/SeedRound";

const PROTECTIONS = [
  {
    title: "Your ETH can't leave early",
    text: "Raised funds reach the team only after the soft cap is met and the sale is finalized. Until then they stay in the contract.",
  },
  {
    title: "Refunds are guaranteed",
    text: "If the soft cap is missed or the sale is cancelled, every buyer can withdraw exactly what they paid, at any time.",
  },
  {
    title: "No overpaying",
    text: "A purchase that would overshoot the hard cap is partially filled and the excess is returned in the same transaction.",
  },
  {
    title: "No overselling",
    text: "The contract refuses any purchase it doesn't hold enough tokens to honour.",
  },
  {
    title: "Fixed rules",
    text: "Price, caps, limits, dates and vesting are set at deployment and can't be changed mid-sale.",
  },
  {
    title: "Fair release",
    text: "Tokens unlock as a share at launch, then linearly. Anyone can verify what's claimable on-chain.",
  },
];

const TOKENOMICS = [
  { label: "Community solar rewards", pct: 40 },
  { label: "Ecosystem & partnerships", pct: 20 },
  { label: "Team (vested)", pct: 15 },
  { label: "Treasury", pct: 15 },
  { label: "Token sale", pct: 10 },
];

const CONTRACTS = [
  { name: "TokenPresale", address: ADDRESSES.presale, role: "Sale, refunds and vested claims" },
  { name: "KinetraToken", address: ADDRESSES.token, role: "Fixed-supply ERC-20 (KNTR)" },
  { name: "EthFaucet", address: ADDRESSES.faucet, role: "Sponsored test ETH for visitors" },
  ...(SEED_ROUND.address
    ? [{ name: "TokenPresale (seed)", address: SEED_ROUND.address, role: "Finalized round used for the vesting demo" }]
    : []),
];

export default function App() {
  const { isConnected, chainId } = useAccount();
  const ready = isConnected && chainId === CHAIN_ID;
  const sale = useSale();

  return (
    <div className="page">
      <Header />

      <main>
        <section className="hero">
          <p className="eyebrow">Token sale · Live demo on Base Sepolia</p>
          <h1>
            Community solar,
            <br />
            owned by its users.
          </h1>
          <p className="lead">
            Kinetra is a fictional clean-energy project used to demonstrate a buyer-protected token sale: allowlist and
            public rounds, soft and hard caps, guaranteed refunds and vested claims. Join with a brand-new wallet. We
            cover the gas.
          </p>
          <div className="hero-actions">
            <a className="btn btn-ghost" href={REPO_URL} target="_blank" rel="noreferrer">
              Source code
            </a>
            <a className="btn btn-ghost" href="#protections">
              How your ETH is protected
            </a>
            {SEED_ROUND.address && (
              <a className="btn btn-ghost" href="#vesting">
                See vesting live
              </a>
            )}
          </div>
        </section>

        <section className="sale-grid" aria-label="Token sale">
          <SaleCard sale={sale} />
          {ready ? (
            <BuyCard sale={sale} />
          ) : (
            <article className="card connect-card">
              <h2>Join the sale</h2>
              <ol className="steps">
                <li>
                  <span className="step-num">1</span>Connect any browser wallet. An empty one is fine.
                </li>
                <li>
                  <span className="step-num">2</span>Get free test ETH. Our relayer pays the fee.
                </li>
                <li>
                  <span className="step-num">3</span>Buy KNTR and watch your allocation update on-chain.
                </li>
              </ol>
              <WalletButton />
            </article>
          )}
        </section>

        <SeedRound />

        <section className="section" id="protections" aria-labelledby="protections-title">
          <div className="section-head">
            <p className="eyebrow">Enforced by the smart contract</p>
            <h2 id="protections-title">How your ETH is protected</h2>
          </div>
          <div className="protect-grid">
            {PROTECTIONS.map((p) => (
              <div className="protect" key={p.title}>
                <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6l-7-3Z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
                <h3>{p.title}</h3>
                <p className="muted">{p.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="section" aria-labelledby="tokenomics-title">
          <div className="section-head">
            <p className="eyebrow">Illustrative</p>
            <h2 id="tokenomics-title">Tokenomics</h2>
            <p className="muted">500,000,000 KNTR fixed supply. No mint function, no owner on the token.</p>
          </div>
          <div className="card tokenomics">
            {TOKENOMICS.map((t) => (
              <div className="alloc" key={t.label}>
                <div className="alloc-top">
                  <span>{t.label}</span>
                  <strong>{t.pct}%</strong>
                </div>
                <div className="alloc-bar">
                  <div style={{ width: `${t.pct * 2.5}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="section" aria-labelledby="contracts-title">
          <div className="section-head">
            <h2 id="contracts-title">Verified contracts</h2>
            <p className="muted">Source code verified on BaseScan. Unit and fuzz tests run in CI on every commit.</p>
          </div>
          <ul className="contract-list">
            {CONTRACTS.map((c) => (
              <li key={c.name}>
                <div>
                  <p className="contract-name">{c.name}</p>
                  <p className="muted">{c.role}</p>
                </div>
                <a className="mono" href={`${addressUrl(c.address)}#code`} target="_blank" rel="noreferrer">
                  {shortAddress(c.address)} ↗
                </a>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="footer">
        <p>Demo project: Kinetra is fictional and KNTR has no value. Testnet only, not audited.</p>
        <p>
          Built by{" "}
          <a href="https://github.com/0xAmirsadegh" target="_blank" rel="noreferrer">
            0xAmirsadegh
          </a>
        </p>
      </footer>
    </div>
  );
}
