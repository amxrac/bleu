import type { Asset } from '@server/types';
import styles from './TokenIcon.module.css';

interface TokenIconProps {
  asset: Asset;
  size: 'sm' | 'lg';
  muted: boolean;
}

export function TokenIcon({ asset, size, muted }: TokenIconProps) {
  const classes = [styles.tok, size === 'lg' ? styles.lg : '', muted ? styles.muted : ''].join(' ');
  return (
    <span className={classes} aria-hidden="true">
      <img src={asset.image} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
      <span className={styles.issuerDot}>{asset.issuer.charAt(0)}</span>
    </span>
  );
}
