import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./Button";

function formValues(dialog: HTMLDialogElement) {
  const form = dialog.querySelector("form");
  return form ? JSON.stringify(Array.from(new FormData(form))) : "";
}

export function Dialog({ title, description, wide, pending, dirty = true, formReady = true, onClose, children }: {
  title: string;
  description?: string;
  wide?: boolean;
  pending?: boolean;
  dirty?: boolean;
  formReady?: boolean;
  onClose: () => void;
  children: (cancel: () => void) => ReactNode;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const initial = useRef("");
  const origin = useRef<HTMLElement | null>(null);
  const [discard, setDiscard] = useState(false);
  const confirmation = useRef<HTMLButtonElement>(null);
  const editingFocus = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const node = dialog.current!;
    origin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    node.showModal();
    const viewport = window.visualViewport;
    const resize = () => { if (viewport) node.style.setProperty("--dialog-height", viewport.height + "px"); };
    viewport?.addEventListener("resize", resize);
    resize();
    return () => {
      viewport?.removeEventListener("resize", resize);
      node.close();
      const target = origin.current;
      if (target?.isConnected && target !== document.body && !target.matches(":disabled") && target.getClientRects().length) target.focus();
      else document.querySelector<HTMLElement>("[data-results-heading], main h1")?.focus();
    };
  }, []);

  useLayoutEffect(() => {
    const node = dialog.current!;
    if (!formReady) return;
    initial.current = formValues(node);
    const first = node.querySelector<HTMLElement>("[data-initial-focus], input:not([type=hidden]):enabled, select:enabled, textarea:enabled");
    (first ?? node.querySelector<HTMLElement>(".dialog-close"))?.focus();
  }, [formReady]);

  useLayoutEffect(() => {
    if (discard) confirmation.current?.focus();
  }, [discard]);

  function requestClose() {
    if (pending) return;
    if (discard) {
      setDiscard(false);
      requestAnimationFrame(() => (editingFocus.current ?? dialog.current?.querySelector<HTMLElement>(".dialog-close"))?.focus());
    } else if (dirty && formReady && dialog.current && initial.current !== formValues(dialog.current)) {
      editingFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setDiscard(true);
    } else onClose();
  }

  return (
    <dialog
      ref={dialog}
      className={"record-dialog" + (wide ? " record-dialog-wide" : "")}
      aria-labelledby={id}
      aria-describedby={description && !discard ? id + "-description" : undefined}
      onCancel={(event) => { event.preventDefault(); requestClose(); }}
      onKeyDown={event => {
        if (event.key !== "Tab") return;
        const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
          "a[href], input:not([type=hidden]):enabled, select:enabled, textarea:enabled, button:enabled, [tabindex]",
        )).filter(item => item.tabIndex >= 0 && item.getClientRects().length);
        const first = focusable[0];
        const last = focusable.at(-1);
        if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }}
    >
      <div className="dialog-shell">
        <header className="dialog-header">
          <div>
            <h2 id={id}>{discard ? "Discard changes?" : title}</h2>
            {description && !discard && <p id={id + "-description"}>{description}</p>}
          </div>
          <button type="button" className="icon-button dialog-close" onClick={requestClose} disabled={pending} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="dialog-content" hidden={discard}>{children(requestClose)}</div>
        {discard && <>
          <div className="dialog-body"><p>Your changes will be lost if you close this form.</p></div>
          <div className="dialog-actions">
            <Button ref={confirmation} type="button" variant="secondary" onClick={requestClose}>Keep editing</Button>
            <Button type="button" onClick={onClose}>Discard changes</Button>
          </div>
        </>}
      </div>
    </dialog>
  );
}
