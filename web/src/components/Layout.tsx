import { Link, Outlet, useLocation } from 'react-router';
import { useEffect } from 'react';
import { ThemeToggle } from './ThemeToggle';
import styles from './Layout.module.css';
import { newestSnapshot, useScreener } from '../hooks/useScreener';
import { MarketBadge } from './MarketBadge';

export function Layout() {
  const { data } = useScreener();
  const newest = data ? newestSnapshot(data) : null;
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>

      <header className={styles.top}>
        <Link className={styles.brand} to="/" aria-label="bleu home">bleu</Link>
        {newest && <MarketBadge state={newest.marketState} />}
        <span className={styles.spacer} />
        <button className="btn btn-primary" type="button">Connect wallet</button>
        <ThemeToggle />
      </header>

      <main id="main" className={styles.main} tabIndex={-1}>
        <Outlet />
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <p className={styles.footNote}>
            Not financial advice. Trading tokenized stocks carries risk.{' '}
            <Link to="/how-it-works#risks">Read the risks</Link>
          </p>
          <nav className={styles.footEnd} aria-label="Footer">
            <Link className={styles.footLink} to="/how-it-works">How it works &amp; FAQs</Link>
            <a className={styles.gh} href="https://github.com/amxrac/bleu" target="_blank" rel="noreferrer" aria-label="View source on GitHub (opens in a new tab)">
              <img className={styles.ghLight} src="/GitHub_Invertocat_Black.svg" alt="" width={16} height={16} />
              <img className={styles.ghDark} src="/GitHub_Invertocat_White.svg" alt="" width={16} height={16} />
              <span className={styles.ghLabel} aria-hidden="true">View source</span>
            </a>
          </nav>
        </div>
      </footer>
    </>
  );
}
