import { useEffect } from 'react';
import { useLocation } from 'react-router';

export function HowItWorks() {
  const { hash } = useLocation();

  useEffect(() => {
    if (!hash) return;
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
  }, [hash]);

  return (
    <>
      <h1>How it works</h1>
      <section id="risks" aria-labelledby="risks-title">
        <h2 id="risks-title">Risks</h2>
        <ul>
          <li>Not financial advice.</li>
          <li>A premium is not an arbitrage guarantee.</li>
          <li>Redemption is issuer-gated (KYC/whitelist).</li>
          <li>Overnight liquidity is thin.</li>
          <li>Tokenized stocks may be restricted in some jurisdictions (verify your local rules).</li>
        </ul>
      </section>
    </>
  );
}
