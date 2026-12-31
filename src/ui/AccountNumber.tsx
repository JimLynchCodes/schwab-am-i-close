import { useState, type KeyboardEvent, type MouseEvent } from "react";
import { ACCOUNT_DOT_MASK } from "../../shared/accounts";

export function AccountNumber({ accountNumber }: { accountNumber: string }) {
  const [revealed, setRevealed] = useState(false);

  function toggle(event: MouseEvent<HTMLButtonElement> | KeyboardEvent<HTMLButtonElement>): void {
    event.preventDefault();
    event.stopPropagation();
    setRevealed((current) => !current);
  }

  return (
    <span className="account-number">
      <span>Account: </span>
      <span className="account-mask">{revealed ? accountNumber : ACCOUNT_DOT_MASK}</span>
      <button
        type="button"
        className="eye-button"
        aria-label={revealed ? "Hide account number" : "Show account number"}
        aria-pressed={revealed}
        onClick={toggle}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") toggle(event);
          else event.stopPropagation();
        }}
      >
        {revealed ? <EyeOffIcon /> : <EyeIcon />}
      </button>
    </span>
  );
}

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path
        fill="currentColor"
        d="M12 5c5.5 0 9.5 4.5 10.5 7-1 2.5-5 7-10.5 7S2.5 14.5 1.5 12C2.5 9.5 6.5 5 12 5zm0 2.2A4.8 4.8 0 1 0 12 16.8 4.8 4.8 0 0 0 12 7.2zm0 2.3a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z"
      />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path
        fill="currentColor"
        d="M3.3 2.2 21.8 20.7l-1.4 1.4-3.1-3.1A12.6 12.6 0 0 1 12 19C6.5 19 2.5 14.5 1.5 12c.5-1.2 1.6-2.8 3.2-4.2L1.9 3.6zm6.2 6.2 1.6 1.6a2.5 2.5 0 0 0 3.1 3.1l1.6 1.6A4.8 4.8 0 0 1 9.5 8.4zM12 5c5.5 0 9.5 4.5 10.5 7-.4 1-1.2 2.2-2.3 3.3l-1.5-1.5c.6-.6 1.1-1.2 1.4-1.8-1-2.2-4.4-5.8-8.1-5.8-.7 0-1.4.1-2 .3L8.4 5.4C9.5 5.1 10.7 5 12 5z"
      />
    </svg>
  );
}
