"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

export function Controls({ label, close, disabled }: { label: string; close: () => void }) {
    const { pending } = useFormStatus();
    return (
        <div className="sticky bottom-0 flex items-center justify-between gap-2 border-t border-line bg-surface py-3">
            <button
                type="button"
                className="secondary"
                disabled={pending}
                onClick={close}
            >
                Cancel
            </button>
            <button className="primary" disabled={pending || disabled}>
                {pending ? "Saving…" : label}
            </button>
        </div>
    );
}

/** Shared modal: posts a server action (multipart, so ImageField uploads work). */
export function Editor({
    title,
    label,
    close,
    children,
    warning,
    action,
    actionDisabled=false
}: {
    title: string;
    label: string;
    close: () => void;
    children: ReactNode;
    warning?: string;
    action: (form: FormData) => Promise<void>;
    actionDisabled?: boolean;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        ref.current?.showModal();
    }, []);
    return (
        <dialog
            ref={ref}
            aria-label={title}
            onClose={close}
            className="panel m-auto max-h-[92dvh] w-[min(94vw,540px)] overscroll-contain px-4 pt-5 sm:px-6"
        >
            <form
                className="grid grid-cols-1 gap-4"
                action={async data => {
                    await action(data);
                    close();
                }}
                onSubmit={e => {
                    if (warning && !confirm(warning)) e.preventDefault();
                }}
            >
                <h2 className="text-xl font-bold">{title}</h2>
                {children}
                <Controls label={label} close={close} disabled={actionDisabled} />
            </form>
        </dialog>
    );
}
