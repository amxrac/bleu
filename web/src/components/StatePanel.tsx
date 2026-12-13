import type { ReactNode } from 'react';
import styles from './StatePanel.module.css';

type StateKind = 'error' | 'empty' | 'noMatch';

interface StatePanelProps {
  kind: StateKind;
  title: string;
  children: ReactNode;
  actionLabel: string;
  onAction: () => void;
}

const ICONS: Record<StateKind, ReactNode> = {
  error: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M10 6v5M10 14h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /><circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.5" /></svg>
  ),
  empty: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><rect x="3" y="4" width="14" height="12" rx="3" stroke="currentColor" strokeWidth="1.5" /><path d="M6 8h8M6 12h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
  ),
  noMatch: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.5" /><path d="M13.5 13.5L17 17" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
  ),
};

export function StatePanel({ kind, title, children, actionLabel, onAction }: StatePanelProps) {
  return (
    <div className={styles.state} role={kind === 'error' ? 'alert' : undefined}>
      <div className={kind === 'error' ? `${styles.icon} ${styles.iconError}` : styles.icon} aria-hidden="true">
        {ICONS[kind]}
      </div>
      <h2 className={styles.title}>{title}</h2>
      <p className={styles.body}>{children}</p>
      <button className="btn btn-secondary" type="button" onClick={onAction}>{actionLabel}</button>
    </div>
  );
}
