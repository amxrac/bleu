import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import styles from './HowItWorks.module.css';
import { ExternalLink } from '../components/ExternalLink';

const TOC = [
  ['steps', 'The three steps'],
  ['example', 'A worked example'],
  ['terms', 'Reading the screener'],
  ['glossary', 'Glossary'],
  ['sources', 'Data sources'],
  ['risks', 'Risks'],
  ['faq', 'FAQs'],
] as const;

const LABELS: { label: string; meaning: string }[] = [
  { label: 'Premium / Discount', meaning: 'Reference is the live stock price during regular market hours. Premium means the token trades above it; discount, below.' },
  { label: 'vs last close', meaning: 'Reference uses the previous regular-session closing price, typically outside market hours, on weekends or holidays.' },
  { label: 'vs overnight/extended price (thin)', meaning: 'Reference uses a recent price from extended-hours or overnight trading, where trading activity is limited.' },
  { label: 'No reference', meaning: 'No stock price is available for comparison.' },
];

const GLOSSARY: { term: string; definition: ReactNode }[] = [
  { term: 'On-chain price', definition: <>What the token trades for on Solana right now, shown per share. Bleu takes the midpoint between a small buy quote and a small sell quote (the <em>mid price</em>), so it isn't skewed toward buyers or sellers.</> },
  { term: 'Mid price', definition: "The midpoint between the price you'd pay to buy and the price you'd get to sell. A fair \"current price\" when the two differ." },
  { term: 'Reference price', definition: "The real stock's price from the stock market (Finnhub). During market hours it's live. When the market is closed, it's the last closing price." },
  { term: 'Gap', definition: 'How far the on-chain price sits from the reference price. Positive means the token trades above the stock. Negative means below the stock.' },
  { term: 'bps (basis points)', definition: '1 bps = 0.01%. A gap of +32 bps means the token is 0.32% above the stock.' },
  { term: 'Premium / Discount', definition: 'A gap measured while the stock market is open. Premium = token above the stock. Discount = below.' },
  { term: 'vs last close', definition: "Used when the stock market is closed. The gap is measured against the last closing price. It shows how far the token has moved since the close, not a mispricing." },
  { term: 'Exit at $10k', definition: "The part of the gap you'd keep after a $10,000 trade, once price impact and fees are paid. \"Gap gone\" means the costs are bigger than the gap." },
  { term: 'Price impact', definition: 'How much your own trade moves the price against you. Bigger trades and thinner markets mean more impact.' },
  { term: 'Fee', definition: 'The swap fee charged on the trade.' },
  { term: 'Slippage tolerance', definition: 'The most the price may move against you between quoting and settling. If it moves more, the swap fails instead of filling at a worse price.' },
  { term: 'Minimum received', definition: "The least you'll get if the price moves by the full slippage tolerance." },
  { term: 'Guaranteed price', definition: 'Some quotes come from market makers who lock the price for a short time (shown with a countdown). After it expires, you need a new quote.' },
  { term: 'Multiplier', definition: 'Some tokens reinvest dividends, so 1 token can be worth slightly more than 1 share (e.g. 1 token = 1.0038 shares). Bleu shows every price per share, so this is already accounted for.' },
  { term: 'Issuer', definition: "The company that creates the token and holds the real shares (e.g. xStocks, Ondo). One stock can have several issuers' tokens." },
  { term: 'Market session', definition: 'Open (regular US hours), Extended hours (before/after the open), Overnight, or Closed. Gaps outside regular hours compare with the last close.' },
  { term: 'Divergence', definition: "When CoinGecko's pool price for a token differs a lot from the price you can actually trade. A data-quality warning: trust the executable price." },
  { term: 'Stale', definition: "The price hasn't updated for over 15 minutes, so treat it with caution." },
];

const SOURCES: { name: string; href: string; use: string; endpoints: string }[] = [
  { name: 'CoinGecko', href: 'https://www.coingecko.com', use: 'The list of tokenized stocks, token details, and on-chain pool prices (for the divergence check).', endpoints: 'RWA list, token detail, on-chain prices' },
  { name: 'Jupiter', href: 'https://jup.ag', use: 'Mid prices and the $10k exit quotes on the screener, the quotes on each asset page, and the swaps you sign.', endpoints: '/swap/v2/order, /execute' },
  { name: 'Finnhub', href: 'https://finnhub.io', use: 'The reference stock price and the US market session.', endpoints: '/quote, /market-status' },
  { name: 'Solana RPC', href: 'https://solana.com/docs/rpc/http/getmultipleaccounts', use: "Each token's decimals and multiplier, read from its mint.", endpoints: 'getMultipleAccounts' },
];

const FAQ_GROUPS: { title: string; items: { q: string; a: ReactNode }[] }[] = [
  {
    title: 'Prices and data',
    items: [
      { q: 'What is a tokenized stock?', a: "A token on Solana that an issuer (such as xStocks or Ondo) backs with real shares. It trades on-chain around the clock, so its price can drift from the stock's." },
      { q: 'Where do the prices come from?', a: <>On-chain prices and swap quotes come from Jupiter. The reference is the US stock price from Finnhub. The pool price used for the divergence check comes from CoinGecko. Token multipliers are read from each mint on Solana. Details in <a href="#sources">Data sources</a>.</> },
      { q: 'Why does the reference say "vs last close"?', a: "Outside regular US market hours (9:30 AM–4 PM ET on weekdays), our stock price feed doesn't update, so the gap compares against the last close. Treat those gaps with care: the stock may already have moved." },
      { q: 'What is "Exit at $10k", and how fresh is it?', a: "It's the gap left after a $10,000 trade pays price impact and the swap fee. It's updated every 5 minutes with the mid price; the age sits under the on-chain price. On an asset's page you can see $1k, $10k and $50k quotes, fetched when you ask and cached for up to 20 seconds." },
      { q: 'What does "% kept" mean?', a: 'How much of the gap survives the trade. A +20 bps gap that leaves +10 bps after costs is "50% kept". "Gap gone" means costs are bigger than the gap.' },
      { q: 'Why is the same stock listed by several issuers?', a: 'Different issuers tokenize the same stock. The screener shows one primary token per stock: tradable xStocks first, then tradable Ondo, then the first tradable token we found. The others are under "Also on" on the asset\'s page, and their gap history isn\'t tracked.' },
      { q: 'What is the multiplier?', a: 'How many shares one token represents, for example "1 token = 1.0039 shares". It can drift from 1 as dividends and corporate actions are applied. We read it from the token\'s mint on Solana.' },
    ],
  },
  {
    title: 'Trading',
    items: [
      { q: 'Does Bleu hold my funds?', a: 'No. Swaps run from your own Solana wallet, and you sign each one there.' },
      { q: 'Where does my stock go?', a: 'Into your own Solana wallet as a token (e.g. AAPLx). The issuer holds the real shares; the token tracks their price. You can sell it back to USDC anytime. Redeeming for actual shares is limited to the issuer\'s eligible accounts.' },
      { q: 'What happens right before I sign?', a: 'We fetch a fresh order from Jupiter, never a cached quote, and show you if the price moved. Your minimum received is set by your slippage tolerance.' },
      { q: 'What is a "guaranteed price"?', a: 'Some quotes come from a market maker (RFQ) instead of a pool. The price is fixed for a short time, shown as a countdown. If it runs out, get a new quote.' },
      { q: 'Why do I see a price divergence warning?', a: 'When the CoinGecko pool price differs from the Jupiter mid price by more than 100 bps, one of them may be stale or the pool may be thin. Check the price, then tick the box to continue.' },
      { q: "Why can't I trade a token?", a: 'The reason is shown next to it: there is no trading route, no price, or the token\'s decimals are unknown. A trade can also fail to find a route if the size is too large for the pools.' },
    ],
  },
  {
    title: 'Risks',
    items: [
      { q: 'Is a premium free money?', a: "No. A premium isn't an arbitrage guarantee. The gap can widen after you trade, the reference may be the last close, and closing the loop usually means redeeming with the issuer, which you may not be able to do." },
      { q: 'Can I redeem tokens for real shares through Bleu?', a: 'No. Redemption is issuer-gated: only accounts the issuer has onboarded can redeem.' },
      { q: 'Why is overnight trading riskier?', a: 'Overnight liquidity is thin, so price impact is higher and the reference is the last close.' },
      { q: 'Can I use Bleu where I live?', a: "Tokenized stocks may be restricted in some jurisdictions. Check the rules where you live, and the issuer's terms, before you trade." },
    ],
  },
];

let nextFaqIndex = 0;
const FAQS = FAQ_GROUPS.map((group) => ({ ...group, items: group.items.map((item) => ({ ...item, index: nextFaqIndex++ })) }));
const FAQ_COUNT = nextFaqIndex;

const Chevron = () => (
  <svg className={styles.chev} width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function HowItWorks() {
  const { hash } = useLocation();

  useEffect(() => {
    if (!hash) return;
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
  }, [hash]);

  const [openFaqs, setOpenFaqs] = useState<ReadonlySet<number>>(new Set());
  const allOpen = openFaqs.size === FAQ_COUNT;
  const toggleAll = () => setOpenFaqs(allOpen ? new Set() : new Set(Array.from({ length: FAQ_COUNT }, (_, i) => i)));
  const setFaq = (index: number, open: boolean) =>
    setOpenFaqs((prev) => {
      if (prev.has(index) === open) return prev;
      const next = new Set(prev);
      if (open) next.add(index);
      else next.delete(index);
      return next;
    });

  return (
    <div className={styles.doc}>
      <title>bleu · How it works &amp; FAQs</title>
      <nav className={styles.crumbs} aria-label="Breadcrumb">
        <Link to="/">Screener</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">How it works</span>
      </nav>
      <h1 className={styles.title}>How it works</h1>
      <p className={styles.lede}>
        Tokenized stocks on Solana don't always trade at the real stock price. Bleu shows the gap, and how much of it you'd
        actually keep if you traded.
      </p>
      <ul className={styles.toc} aria-label="On this page">
        {TOC.map(([id, label]) => (
          <li key={id}><a href={`#${id}`}>{label}</a></li>
        ))}
      </ul>

      <section id="steps" aria-labelledby="h-steps">
        <h2 id="h-steps">The three steps</h2>
        <ol className={styles.steps}>
          <li><h3>Compare the prices</h3><p>We compare each token's on-chain price with the real stock. The difference is the gap, in basis points (1 bps = 0.01%).</p></li>
          <li><h3>Price a real trade</h3><p>We get live swap quotes to see what a real trade would cost: price impact plus the swap fee.</p></li>
          <li><h3>Keep what survives</h3><p>You see the gap that survives, and can trade it from your wallet. You sign every swap yourself.</p></li>
        </ol>
      </section>

      <section id="example" aria-labelledby="h-ex">
        <h2 id="h-ex">A worked example</h2>
        <p className={styles.muted}>Sample numbers, not live prices.</p>
        <div className={styles.example} role="group" aria-label="Example: Apple token, $10,000 sell">
          <div className={styles.exRow}><span>Apple stock price (reference)</span><span>$278.40</span></div>
          <div className={styles.exRow}><span>Apple token price on Solana (mid price: halfway between the buy and sell quotes)</span><span>$279.04</span></div>
          <div className={styles.exRow}><span>Gap: the token trades above the stock</span><span>+23 bps</span></div>
          <div className={styles.exRow}><span>Price impact of selling $10,000</span><span>−3 bps</span></div>
          <div className={styles.exRow}><span>Swap fee</span><span>−10 bps</span></div>
          <div className={`${styles.exRow} ${styles.total}`}><span>Gap you'd keep (exit at $10k)</span><span>+10 bps · 43% kept</span></div>
          <p className={styles.cap}>The token is at a premium, so selling is the side that profits from the gap. At a discount, buying is.</p>
        </div>
      </section>

      <section id="terms" aria-labelledby="h-terms">
        <h2 id="h-terms">Reading the screener</h2>
        <dl className={styles.terms}>
          <div><dt>On-chain price</dt><dd>The token's mid price on Solana, per share: halfway between Jupiter's buy and sell quotes. The age sits under it. Quotes are considered stale after 15 minutes.</dd></div>
          <div><dt>Reference</dt><dd>The real stock price. Outside regular US market hours, it's the last close.</dd></div>
          <div><dt>Gap</dt><dd>The difference between the on-chain price and the reference stock price, in basis points (bps). Positive values indicate the token trades at a premium; negative values indicate a discount.</dd></div>
          <div><dt>Exit at $10k</dt><dd>The gap left after a $10,000 trade on the side that profits from it, net of price impact and fees. Updated every 5 minutes with the mid price.</dd></div>
          <div>
            <dt>Labels</dt>
            <dd>
              <ul className={styles.labels}>
                {LABELS.map(({ label, meaning }) => (
                  <li key={label}><strong>{label}</strong>{meaning}</li>
                ))}
              </ul>
            </dd>
          </div>
        </dl>
      </section>

      <section id="glossary" aria-labelledby="h-glossary">
        <h2 id="h-glossary">Glossary</h2>
        <dl className={styles.terms}>
          {GLOSSARY.map(({ term, definition }) => (
            <div key={term}><dt>{term}</dt><dd>{definition}</dd></div>
          ))}
        </dl>
      </section>

      <section id="sources" aria-labelledby="h-sources">
        <h2 id="h-sources">Data sources</h2>
        <p className={styles.muted}>Mid prices and the $10k exit quotes come from Jupiter.</p>
        <dl className={styles.terms}>
          {SOURCES.map(({ name, href, use, endpoints }) => (
            <div key={name}>
              <dt><ExternalLink href={href}>{name}</ExternalLink></dt>
              <dd>{use} <span className={styles.endpoints}>{endpoints}</span></dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="risks" aria-labelledby="h-risks">
        <h2 id="h-risks">Risks</h2>
        <ul className={styles.riskList}>
          <li><strong>Not financial advice.</strong> Bleu shows data. It doesn't tell you what to trade.</li>
          <li><strong>A premium isn't an arbitrage guarantee.</strong> The gap can widen after you trade.</li>
          <li><strong>Redemption is issuer-gated.</strong> Only accounts the issuer has onboarded can redeem tokens for shares.</li>
          <li><strong>Overnight liquidity is thin.</strong> Price impact is higher, and the reference is the last close.</li>
          <li><strong>Tokenized stocks may be restricted in some jurisdictions.</strong> Check the rules where you live before you trade.</li>
        </ul>
      </section>

      <section id="faq" aria-labelledby="h-faq">
        <h2 id="h-faq">FAQs</h2>
        <div className={styles.faqTools}>
          <button className="btn btn-ghost" type="button" onClick={toggleAll}>{allOpen ? 'Collapse all' : 'Expand all'}</button>
        </div>
        <div className={styles.faq}>
          {FAQS.map((group) => (
            <div key={group.title}>
              <h3 className={styles.group}>{group.title}</h3>
              {group.items.map(({ q, a, index }) => (
                <details key={q} open={openFaqs.has(index)} onToggle={(e) => setFaq(index, e.currentTarget.open)}>
                  <summary>{q}<Chevron /></summary>
                  <div className={styles.answer}><p>{a}</p></div>
                </details>
              ))}
            </div>
          ))}
        </div>
      </section>

      <div className={styles.ctaEnd}>
        <p>Ready to see today's gaps?</p>
        <Link className="btn btn-secondary" to="/">Open the screener</Link>
      </div>
    </div>
  );
}
