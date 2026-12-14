import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { shortAddress } from '../format';
import styles from './WalletButton.module.css';

export function WalletButton() {
  const { publicKey, connecting, disconnect } = useWallet();
  const { setVisible } = useWalletModal();

  if (!publicKey) {
    return (
      <button className="btn btn-primary" type="button" onClick={() => setVisible(true)} disabled={connecting}>
        {connecting ? 'Connecting…' : 'Connect wallet'}
      </button>
    );
  }

  const address = publicKey.toBase58();
  return (
    <button
      className={styles.wallet}
      type="button"
      onClick={() => void disconnect()}
      aria-label={`Wallet ${shortAddress(address)} on Solana. Disconnect`}
      title="Disconnect"
    >
      <span className={styles.avatar} aria-hidden="true">{address.slice(0, 2)}</span>
      <span className="mono">{shortAddress(address)}</span>
      <span className="badge badge-neutral">Solana</span>
    </button>
  );
}
