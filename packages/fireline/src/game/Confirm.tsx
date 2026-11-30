/**
 * Questions asked inside the page (Sell, Disband), never with window.confirm: a native dialog makes
 * the browser leave fullscreen, so every sale or disband in fullscreen threw the player out of it.
 *
 * GameScreen holds the open question and renders ConfirmDialog; anything below it asks through
 * useConfirm(). Outside a provider (a component rendered alone) the question falls back to
 * window.confirm, so nothing is ever done without asking.
 */
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type CSSProperties,
} from "react";
import { UI } from "../theme";

export interface Ask {
  /** The question, in full. */
  text: string;
  /** The label of the button that goes ahead, e.g. "Sell" or "Disband". */
  yes: string;
  onYes: () => void;
}

const fallback = (q: Ask) => {
  if (window.confirm(q.text)) q.onYes();
};

export const ConfirmContext = createContext<(q: Ask) => void>(fallback);

export const useConfirm = () => useContext(ConfirmContext);

const scrim: CSSProperties = {
  position: "fixed",
  inset: 0,
  background: UI.scrim,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 16,
  zIndex: 60,
};

export function ConfirmDialog({
  ask,
  onClose,
}: {
  ask: Ask;
  onClose: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const yes = () => {
    onClose();
    ask.onYes();
  };
  // Refs, so the effect below runs once: the battle re-renders many times a second, and re-running it
  // would pull focus back to Cancel on every frame.
  const yesRef = useRef(yes);
  yesRef.current = yes;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    // Focus starts on Cancel: the safe answer to a question about losing something.
    cancelRef.current?.focus();
    // Capture phase, so the battle's own shortcuts (Delete, S, the build keys) do not fire behind it.
    const key = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      } else if (
        e.key === "Enter" &&
        !(e.target instanceof HTMLButtonElement)
      ) {
        // Enter on a focused button presses that button (the browser's own default).
        e.preventDefault();
        yesRef.current();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);
  return (
    <div style={scrim} onClick={onClose} data-testid="confirm">
      <div
        className="fl-d-card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="fl-confirm-text"
        style={{ maxWidth: 380, gap: 14 }}
        onClick={(e) => e.stopPropagation()}
      >
        <p
          id="fl-confirm-text"
          style={{ margin: 0, color: UI.text, lineHeight: 1.45 }}
        >
          {ask.text}
        </p>
        <div
          style={{
            display: "flex",
            gap: 8,
            justifyContent: "flex-end",
            flexWrap: "wrap",
          }}
        >
          <button
            ref={cancelRef}
            type="button"
            className="fl-d-btn"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className="fl-d-btn"
            data-tone="bad"
            data-testid="confirm-yes"
            onClick={yes}
          >
            {ask.yes}
          </button>
        </div>
      </div>
    </div>
  );
}
