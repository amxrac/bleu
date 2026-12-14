import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletReadyState } from '@solana/wallet-adapter-base';
import { VersionedTransaction } from '@solana/web3.js';
import type { Asset, JupExecuteResponse, QuoteResult, Side, SwapOrderResponse } from '@server/types';
import { ApiRequestError, api, describeApiError, toApiRequestError } from '../api';
import { capturableSide, formatAge, formatBpsAsUnsignedPercent, formatLocalTime, formatSizeUsd, formatUsd } from '../format';
import { useSizedQuote } from '../hooks/useAsset';
import { base64ToBytes, bytesToBase64, formatShares, orderDeadline, sharesFromRaw, usdcFromRaw } from '../trade';
import { GapLeft } from './NumericCells';
import { Segmented } from './Segmented';
import styles from './TradeDrawer.module.css';
import { CoinGeckoLink } from './CoinGeckoLink';


const SIDE_OPTIONS = [
  { value: 'buy', label: 'Buy' },
  { value: 'sell', label: 'Sell' },
] as const satisfies readonly { value: Side; label: string }[];
const PRESETS_USD = [1_000, 10_000, 50_000];
const MAX_SIZE_USD = 1_000_000;
const DEBOUNCE_MS = 400;
const CLOSE_MS = 270;
const SOLSCAN = 'https://solscan.io';

interface Notice {
  text: string;
  raw: string | null;
}

function walletErrorNotice(error: unknown, tokenSymbol: string): Notice {
  const raw = error instanceof Error ? error.message : String(error);
  const message = raw.toLowerCase();
  if (['reject', 'denied', 'cancel'].some((word) => message.includes(word))) {
    return { text: 'You cancelled in your wallet. Nothing was sent.', raw };
  }
  if (['simulat', 'revert'].some((word) => message.includes(word))) {
    return {
      text: `Your wallet's safety check says this swap would fail, usually because you don't hold enough ${tokenSymbol} (or USDC when buying) or SOL for fees. Nothing was sent.`,
      raw,
    };
  }
  return { text: "Your wallet couldn't sign this transaction. Nothing was sent. Try again, or try another wallet.", raw };
}

interface OrderInput {
  side: Side;
  sizeUsd: number;
}

type Step =
  | { kind: 'form' }
  | { kind: 'ordering' }
  | { kind: 'review'; input: OrderInput; order: SwapOrderResponse; driftAccepted: boolean; notice: Notice | null }
  | { kind: 'signing'; input: OrderInput; order: SwapOrderResponse }
  | { kind: 'submitting'; input: OrderInput; order: SwapOrderResponse }
  | { kind: 'success'; input: OrderInput; order: SwapOrderResponse; result: JupExecuteResponse }
  | { kind: 'failed'; input: OrderInput; order: SwapOrderResponse; reason: string }
  | { kind: 'unconfirmed' };

interface TradeDrawerProps {
  asset: Asset;
  decimals: number;
  gapBps: number | null;
  onClose: () => void;
}

function parseSize(text: string): { sizeUsd: number; error: null } | { sizeUsd: null; error: string } {
  const value = Number(text.replace(/[$,\s]/g, ''));
  if (text.trim() === '' || !Number.isFinite(value)) return { sizeUsd: null, error: 'Enter an amount in USD.' };
  if (value <= 0) return { sizeUsd: null, error: 'Enter an amount above $0.' };
  if (value > MAX_SIZE_USD) return { sizeUsd: null, error: 'The maximum is $1,000,000.' };
  return { sizeUsd: value, error: null };
}

export function TradeDrawer({ asset, decimals, gapBps, onClose }: TradeDrawerProps) {
  const capturable = capturableSide(gapBps);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const subId = useId();
  const [visible, setVisible] = useState(false);
  const { publicKey, signTransaction } = useWallet();

  const [step, setStep] = useState<Step>({ kind: 'form' });
  const [side, setSide] = useState<Side>(capturable ?? 'buy');
  const [amountText, setAmountText] = useState('10,000');
  const [orderError, setOrderError] = useState<{ message: string; retryAtMs: number } | null>(null);
  const [unconfirmedWarning, setUnconfirmedWarning] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current!;
    if (!dialog.open) dialog.showModal();
    const frame = requestAnimationFrame(() => setVisible(true));
    return () => {
      cancelAnimationFrame(frame);
      dialog.close();
    };
  }, []);

  const signAttempt = useRef(0);

  const busy = step.kind === 'submitting';
  const close = () => {
    if (busy) return;
    signAttempt.current += 1;
    setVisible(false);
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(onClose, reduceMotion ? 0 : CLOSE_MS);
  };

  async function requestOrder(input: OrderInput, seenPrice: number) {
    if (!publicKey) return;
    setOrderError(null);
    setStep({ kind: 'ordering' });
    try {
      const res = await api.api.swap.order.$post({
        json: { mint: asset.mint, side: input.side, sizeUsd: input.sizeUsd, taker: publicKey.toBase58(), seenPrice },
      });
      if (!res.ok) throw await toApiRequestError(res);
      setStep({ kind: 'review', input, order: await res.json(), driftAccepted: false, notice: null });
    } catch (error) {
      const retryAfterSec = error instanceof ApiRequestError && error.status === 429 ? (error.retryAfterSec ?? 0) : 0;
      setOrderError({ message: describeApiError(error as Error), retryAtMs: Date.now() + retryAfterSec * 1000 });
      setStep({ kind: 'form' });
    }
  }

  async function signAndExecute(input: OrderInput, order: SwapOrderResponse) {
    if (Date.now() >= orderDeadline(order).atMs) {
      void requestOrder(input, order.executablePrice);
      return;
    }
    if (!signTransaction) {
      setStep({ kind: 'review', input, order, driftAccepted: true, notice: { text: "This wallet can't sign transactions.", raw: null } });
      return;
    }

    const attempt = ++signAttempt.current;
    setStep({ kind: 'signing', input, order });
    let signed: VersionedTransaction;
    try {
      signed = await signTransaction(VersionedTransaction.deserialize(base64ToBytes(order.transaction)));
    } catch (error) {
      if (attempt !== signAttempt.current) return;
      setStep({ kind: 'review', input, order, driftAccepted: true, notice: walletErrorNotice(error, asset.tokenSymbol) });
      return;
    }
    if (attempt !== signAttempt.current) return;

    setStep({ kind: 'submitting', input, order });
    try {
      const res = await api.api.swap.execute.$post({
        json: {
          signedTransaction: bytesToBase64(signed.serialize()),
          requestId: order.requestId,
          lastValidBlockHeight: order.lastValidBlockHeight ?? undefined,
        },
      });
      if (!res.ok) throw await toApiRequestError(res);
      const result = await res.json();
      if (result.status === 'Success') setStep({ kind: 'success', input, order, result });
      else setStep({ kind: 'failed', input, order, reason: `${result.error ?? 'The swap failed on-chain.'} (code ${result.code}).` });
    } catch (error) {
      if (error instanceof ApiRequestError && error.status < 500) {
        setStep({ kind: 'failed', input, order, reason: `It wasn't submitted: ${describeApiError(error)}` });
        return;
      }
      setStep({ kind: 'unconfirmed' });
    }
  }

  let body: ReactNode;
  let action: ReactNode;
  if (!publicKey) {
    body = <ConnectPanel />;
  } else if (step.kind === 'form' || step.kind === 'ordering') {
    body = (
      <FormStep
        asset={asset}
        capturable={capturable}
        side={side}
        onSide={setSide}
        amountText={amountText}
        onAmount={setAmountText}
        orderError={orderError}
        warning={unconfirmedWarning ? "Your last swap's result wasn't confirmed. Check your wallet before trading again." : null}
        ordering={step.kind === 'ordering'}
        gapBps={gapBps}
        onReview={(sizeUsd, seenPrice) => void requestOrder({ side, sizeUsd }, seenPrice)}
      />
    );
  } else if (step.kind === 'review') {
    body = (
      <ReviewStep
        asset={asset}
        decimals={decimals}
        step={step}
        onAcceptDrift={() => setStep({ ...step, driftAccepted: true })}
        onSign={() => void signAndExecute(step.input, step.order)}
        onRefresh={() => void requestOrder(step.input, step.order.executablePrice)}
        onEdit={() => setStep({ kind: 'form' })}
      />
    );
  } else if (step.kind === 'signing' || step.kind === 'submitting') {
    if (step.kind === 'signing') {
      const { input, order } = step;
      action = (
        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => {
            signAttempt.current += 1;
            setStep({ kind: 'review', input, order, driftAccepted: true, notice: { text: 'Cancelled. Nothing was sent.', raw: null } });
          }}
        >
          Cancel
        </button>
      );
    }
    body = (
      <div className={styles.center} role="status">
        <div className={styles.bigIcon}><span className={styles.spin} aria-hidden="true" /></div>
        <h3>{step.kind === 'signing' ? 'Confirm in your wallet' : 'Submitting to Solana…'}</h3>
        <p>{step.kind === 'signing' ? 'Approve the transaction in your wallet.' : 'Waiting for the transaction to land. This can take a few seconds.'}</p>
      </div>
    );
  } else if (step.kind === 'success') {
    body = <SuccessPanel asset={asset} decimals={decimals} order={step.order} result={step.result} />;
    action = <button className="btn btn-primary" type="button" onClick={close}>Done</button>;
  } else if (step.kind === 'failed') {
    body = (
      <div className={styles.center} role="alert">
        <div className={`${styles.bigIcon} ${styles.bad}`} aria-hidden="true">✕</div>
        <h3>Swap didn't go through</h3>
        <p>{step.reason} Nothing was swapped.</p>
      </div>
    );
    action = (
      <button className="btn btn-primary" type="button" onClick={() => void requestOrder(step.input, step.order.executablePrice)}>
        Get a new quote
      </button>
    );
  } else {
    body = (
      <div className={styles.center} role="alert">
        <div className={styles.bigIcon} aria-hidden="true">?</div>
        <h3>We couldn't confirm the result</h3>
        <p>The transaction may still complete. Check your wallet or Solscan before trying again.</p>
      </div>
    );
    action = (
      <>
        <a className="btn btn-primary" href={`${SOLSCAN}/account/${publicKey.toBase58()}`} target="_blank" rel="noreferrer">
          Check my wallet ↗
        </a>
        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => {
            setUnconfirmedWarning(true);
            setStep({ kind: 'form' });
          }}
        >
          Back
        </button>
      </>
    );
  }

  return (
    <dialog
      ref={dialogRef}
      className={visible ? `${styles.drawer} ${styles.in}` : styles.drawer}
      aria-labelledby={titleId}
      aria-describedby={subId}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className={styles.grab} aria-hidden="true" />
      <div className={styles.head}>
        <div>
          <h2 id={titleId}>Trade {asset.tokenSymbol}</h2>
          <p id={subId}>{asset.name} · {asset.issuer} · routed by Jupiter</p>
        </div>
        <button className="icon-btn" type="button" onClick={close} disabled={busy} aria-label="Close trade panel">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div className={styles.body}>{body}</div>
      <div className={styles.foot}>
        {action}
        <p className={styles.disclaimer}>
          Not financial advice. A premium isn't an arbitrage guarantee. Redemption is issuer-gated. Overnight liquidity is thin.
          Tokenized stocks may be restricted in some jurisdictions.
        </p>
      </div>
    </dialog>
  );
}

function ConnectPanel() {
  const { wallets, select, connecting } = useWallet();
  const available = wallets.filter(
    (w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable,
  );
  return (
    <div className={styles.center}>
      <h3>Connect a wallet to trade</h3>
      <p>You sign every swap in your own Solana wallet. Bleu never holds your funds.</p>
      {available.length === 0 ? (
        <p>No Solana wallet found in this browser. Install one (e.g. Phantom, Solflare or Backpack), then reload.</p>
      ) : (
        <ul className={styles.walletList}>
          {available.map((w) => (
            <li key={w.adapter.name}>
              <button className="btn btn-secondary" type="button" onClick={() => select(w.adapter.name)} disabled={connecting}>
                <img src={w.adapter.icon} alt="" width={20} height={20} />
                {w.adapter.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface FormStepProps {
  asset: Asset;
  capturable: Side | null;
  gapBps: number | null;
  side: Side;
  onSide: (side: Side) => void;
  amountText: string;
  onAmount: (text: string) => void;
  orderError: { message: string; retryAtMs: number } | null;
  warning: string | null;
  ordering: boolean;
  onReview: (sizeUsd: number, seenPrice: number) => void;
}

function FormStep({ asset, capturable, gapBps, side, onSide, amountText, onAmount, orderError, warning, ordering, onReview }: FormStepProps) {
  const amountId = useId();
  const errorId = useId();
  const parsed = parseSize(amountText);

  const [previewSize, setPreviewSize] = useState(parsed.sizeUsd);
  useEffect(() => {
    const id = setTimeout(() => setPreviewSize(parsed.sizeUsd), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [parsed.sizeUsd]);
  const settled = previewSize === parsed.sizeUsd;

  const preview = useSizedQuote(asset.mint, side, previewSize ?? 0, previewSize !== null);
  const result = preview.data?.quotes[0];
  const divergence = preview.data?.divergence ?? null;
  const [divergenceAck, setDivergenceAck] = useState(false);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const waitMs = orderError ? orderError.retryAtMs - nowMs : 0;
  useEffect(() => {
    if (waitMs <= 0) return;
    const id = setTimeout(() => setNowMs(Date.now()), Math.min(waitMs, 1000));
    return () => clearTimeout(id);
  }, [waitMs]);

  const quote = result?.ok ? result.quote : null;
  const needsAck = divergence?.diverged === true && !divergenceAck;
  const canReview = parsed.sizeUsd !== null && settled && quote !== null && !preview.isFetching && !needsAck && waitMs <= 0 && !ordering;
  const verb = side === 'sell' ? 'Sell' : 'Buy';

  return (
    <>
      {warning && (
        <div className={`${styles.callout} ${styles.warn}`} role="alert">
          <span aria-hidden="true">⚠</span>
          <div>{warning}</div>
        </div>
      )}
      <div className={styles.field}>
        <Segmented label="Side" options={SIDE_OPTIONS} value={side} onChange={onSide} />
        <span className={styles.hint}>{capturable ? `${capturable === 'sell' ? 'Selling' : 'Buying'} profits from the gap` : 'No gap to profit from'}</span>
      </div>

      <div>
        <label className={styles.fieldLabel} htmlFor={amountId}>Amount (USD)</label>
        <div className={styles.amount} aria-invalid={parsed.error !== null}>
          <span aria-hidden="true">$</span>
          <input
            id={amountId}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={amountText}
            onChange={(e) => onAmount(e.target.value)}
            aria-describedby={parsed.error ? errorId : undefined}
            aria-invalid={parsed.error !== null}
          />
        </div>
        <div className={styles.presets}>
          {PRESETS_USD.map((v) => (
            <button key={v} className={styles.chip} type="button" aria-pressed={parsed.sizeUsd === v} onClick={() => onAmount(v.toLocaleString('en-US'))}>
              {formatSizeUsd(v)}
            </button>
          ))}
        </div>
        {parsed.error && <p className={styles.amountError} id={errorId}>{parsed.error}</p>}
      </div>

      <div aria-live="polite">
        {parsed.sizeUsd !== null && (
          <PreviewBox
            loading={!settled || preview.isPending}
            error={preview.error}
            result={result}
            fetchedAtSec={Math.floor(preview.dataUpdatedAt / 1000)}
            side={side}
            capturable={capturable}
            gapBps={gapBps}
            sizeUsd={parsed.sizeUsd}
          />
        )}
      </div>

      {quote && divergence?.diverged && (
        <div className={`${styles.callout} ${styles.warn}`} role="status">
          <span aria-hidden="true">⚠</span>
          <div>
            <strong>Prices disagree.</strong>
            Another price source (CoinGecko's DEX pools) shows a price <strong className={styles.inline}>{formatBpsAsUnsignedPercent(divergence.divergenceBps)} different</strong> from
            what you can trade here. That source may be outdated or thinly traded. The price above is what you'd actually get. Double-check before trading. Source: <CoinGeckoLink />
            <label>
              <input type="checkbox" checked={divergenceAck} onChange={(e) => setDivergenceAck(e.target.checked)} />
              I've checked the price and want to continue
            </label>
          </div>
        </div>
      )}

      {orderError && (
        <div className={`${styles.callout} ${styles.err}`} role="alert">
          <span aria-hidden="true">!</span>
          <div>{orderError.message}</div>
        </div>
      )}

      <button
        className={`btn btn-primary ${styles.wide}`}
        type="button"
        disabled={!canReview}
        aria-busy={ordering}
        onClick={() => {
          if (quote && parsed.sizeUsd !== null) onReview(parsed.sizeUsd, quote.executablePrice);
        }}
      >
        {ordering ? (
          <><span className={styles.spinSmall} aria-hidden="true" />Getting a fresh quote…</>
        ) : (
          `Review: ${verb} ${parsed.sizeUsd === null ? '' : formatUsd(parsed.sizeUsd)} of ${asset.tokenSymbol}`
        )}
      </button>
    </>
  );
}

interface PreviewBoxProps {
  loading: boolean;
  error: Error | null;
  result: QuoteResult | undefined;
  fetchedAtSec: number;
  side: Side;
  capturable: Side | null;
  gapBps: number | null;
  sizeUsd: number;
}

function PreviewBox({ loading, error, result, fetchedAtSec, side, capturable, gapBps, sizeUsd }: PreviewBoxProps) {
  if (loading) {
    return (
      <div className={styles.quote}>
        <div className={styles.quoteHead}><span>Getting quote from Jupiter…</span><span className={styles.spinSmall} aria-hidden="true" /></div>
      </div>
    );
  }
  if (error) return <div className={`${styles.callout} ${styles.err}`} role="alert"><span aria-hidden="true">!</span><div>{describeApiError(error)}</div></div>;
  if (!result) return null;
  if (!result.ok) {
    return (
      <div className={`${styles.callout} ${styles.err}`} role="alert">
        <span aria-hidden="true">!</span>
        <div title={result.message}>
          {result.reason === 'no_route' ? (
            <><strong>No route for {formatUsd(sizeUsd)}</strong>Jupiter has no route for this size right now. Try a smaller amount.</>
          ) : (
            <><strong>Quote unavailable</strong>The quote request failed. Try again.</>
          )}
        </div>
      </div>
    );
  }

  const { quote } = result;
  let gapLeft: ReactNode;
  if (gapBps === null || capturable === null) gapLeft = <>— <span className={styles.rowSub}>No gap</span></>;
  else if (side !== capturable) gapLeft = <>— <span className={styles.rowSub}>This side pays the gap</span></>;
  else if (quote.realizedGapBps === null) gapLeft = '—';
  else gapLeft = <GapLeft gapBps={gapBps} leftBps={quote.realizedGapBps} />;

  return (
    <div className={styles.quote}>
      <div className={styles.quoteHead}>
        <span>Preview</span>
        <span title={formatLocalTime(quote.quotedAt)}>quoted {formatAge(fetchedAtSec - quote.quotedAt)}</span>
      </div>
      <dl>
        <Row label="Executable price">{formatUsd(quote.executablePrice)} <span className={styles.rowSub}>per share</span></Row>
        <Row label="Gap left">{gapLeft}</Row>
        <Row label="Fee">
          {quote.feeBps === null ? '—' : <>≈ {formatUsd((quote.sizeUsd * quote.feeBps) / 10_000)} <span className={styles.rowSub}>{quote.feeBps} bps</span></>}
        </Row>
      </dl>
    </div>
  );
}

interface ReviewStepProps {
  asset: Asset;
  decimals: number;
  step: Extract<Step, { kind: 'review' }>;
  onAcceptDrift: () => void;
  onSign: () => void;
  onRefresh: () => void;
  onEdit: () => void;
}

function ReviewStep({ asset, decimals, step, onAcceptDrift, onSign, onRefresh, onEdit }: ReviewStepProps) {
  const { order, driftAccepted, notice } = step;
  const deadline = orderDeadline(order);

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const secondsLeft = Math.max(0, Math.ceil((deadline.atMs - nowMs) / 1000));
  const expired = deadline.guaranteed && secondsLeft === 0;

  const sell = order.side === 'sell';
  const minReceived = sell
    ? `${formatUsd(usdcFromRaw(order.minReceived))} USDC`
    : `${formatShares(sharesFromRaw(order.minReceived, decimals, asset.multiplier))} shares (${asset.tokenSymbol})`;
  const youSend = sell
    ? `${formatShares(sharesFromRaw(order.inAmount, decimals, asset.multiplier))} shares (${asset.tokenSymbol})`
    : `${formatUsd(usdcFromRaw(order.inAmount))} USDC`;
  const driftBlocks = order.drift?.drifted === true && !driftAccepted;

  return (
    <>
      {order.drift?.drifted && (
        <div className={`${styles.callout} ${styles.warn}`} role="alert">
          <span aria-hidden="true">⚠</span>
          <div>
            <strong>Price changed</strong>
            Price changed from {formatUsd(order.drift.seenPrice)} to {formatUsd(order.drift.newPrice)} ({Math.round(Math.abs(order.drift.driftBps))} bps against you).
            {driftBlocks && (
              <div><button className="btn btn-secondary" type="button" onClick={onAcceptDrift}>Continue at the new price</button></div>
            )}
          </div>
        </div>
      )}
      {notice && (
        <div className={`${styles.callout} ${styles.info}`} role="status">
          <span aria-hidden="true">i</span>
          <div title={notice.raw ?? undefined}>{notice.text}</div>
        </div>
      )}

      <div className={styles.quote}>
        <div className={styles.quoteHead}>
          {deadline.guaranteed ? (
            <>
              <span className="badge badge-success">Guaranteed price (market maker)</span>
              {expired ? <span className="badge badge-danger">Quote expired</span> : <span>Expires in <span className="mono">0:{String(secondsLeft).padStart(2, '0')}</span></span>}
            </>
          ) : (
            <><span>Fresh quote · router {order.router}</span><span title={formatLocalTime(order.quotedAt)}>quoted {formatAge(Math.floor(nowMs / 1000) - order.quotedAt)}</span></>
          )}
        </div>
        <dl>
          <Row label="Executable price">{formatUsd(order.executablePrice)} <span className={styles.rowSub}>per share</span></Row>
          <Row label="You send">{youSend}</Row>
          <Row label="Slippage tolerance">{(order.slippageToleranceBps / 100).toFixed(2)}%</Row>
          <Row label="Minimum received">{minReceived}</Row>
          <Row label="Fee">{order.feeBps === null ? '—' : `${order.feeBps} bps`}</Row>
        </dl>
      </div>

      {expired ? (
        <button className={`btn btn-primary ${styles.wide}`} type="button" onClick={onRefresh}>Refresh quote</button>
      ) : (
        <button className={`btn btn-primary ${styles.wide}`} type="button" onClick={onSign} disabled={driftBlocks}>
          Sign in wallet
        </button>
      )}
      <button className={styles.linkBtn} type="button" onClick={onEdit}>Change amount or side</button>
    </>
  );
}

function SuccessPanel({ asset, decimals, order, result }: { asset: Asset; decimals: number; order: SwapOrderResponse; result: JupExecuteResponse }) {
  const sell = order.side === 'sell';
  const landed = result.totalOutputAmount;
  const outRaw = landed ?? order.outAmount;
  const amount = sell
    ? `${formatUsd(usdcFromRaw(outRaw))} USDC`
    : `${formatShares(sharesFromRaw(outRaw, decimals, asset.multiplier))} shares (${asset.tokenSymbol})`;
  return (
    <div className={styles.center} role="status">
      <div className={`${styles.bigIcon} ${styles.ok}`} aria-hidden="true">✓</div>
      <h3>{sell ? 'Sold' : 'Bought'} {asset.tokenSymbol}</h3>
      <p>{landed === undefined ? `Expected about ${amount} (from the order).` : `Received ${amount}.`}</p>
      {result.signature && (
        <a className={styles.linkBtn} href={`${SOLSCAN}/tx/${result.signature}`} target="_blank" rel="noreferrer">
          View transaction on Solscan ↗
        </a>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
