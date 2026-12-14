import { useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import styles from './Tooltip.module.css';

interface TooltipProps {
  text: string;
  className: string;
  children: ReactNode;
  label?: string;
}

const TIP_MAX_WIDTH = 280;
const GAP = 8;

export function Tooltip({ text, className, children, label }: TooltipProps) {
  const tipId = useId();
  const [tip, setTip] = useState({ open: false, left: 0, top: 0 });

  const show = (trigger: HTMLElement) => {
    const rect = trigger.getBoundingClientRect();
    setTip({
      open: true,
      left: Math.max(GAP, Math.min(window.innerWidth - TIP_MAX_WIDTH - GAP, rect.left)),
      top: rect.bottom + GAP,
    });
  };
  const hide = () => setTip((t) => ({ ...t, open: false }));

  useEffect(() => {
    if (!tip.open) return;
    const close = () => setTip((t) => ({ ...t, open: false }));
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', close, { passive: true, capture: true });
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', close, { capture: true });
    };
  }, [tip.open]);

  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={label}
        aria-describedby={tipId}
        onMouseEnter={(e) => show(e.currentTarget)}
        onMouseLeave={hide}
        onFocus={(e) => show(e.currentTarget)}
        onBlur={hide}
      >
        {children}
      </button>
      {createPortal(
        <div
          id={tipId}
          role="tooltip"
          className={tip.open ? `${styles.tip} ${styles.on}` : styles.tip}
          style={{ left: tip.left, top: tip.top }}
        >
          {text}
        </div>,
        document.body,
      )}
    </>
  );
}

export function HelpTip({ label, text }: { label: string; text: string }) {
  return (
    <Tooltip text={text} label={label} className={styles.help}>
      ?
    </Tooltip>
  );
}
