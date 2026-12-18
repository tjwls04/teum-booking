"use client";

import type { ComponentProps, ReactNode } from "react";
import { useActionState, useId, useState } from "react";
import type { SettingsAction, SettingsState } from "../../lib/dashboard/settings";
import styles from "./dashboard.module.css";

const initialState: SettingsState = {};

export function ServiceRequestId({ initial }: { initial: string }) {
  const [value] = useState(initial);
  return <input type="hidden" name="requestId" value={value} />;
}

export function SettingsForm({
  action, submitLabel, children, wide, saved, errorDetail,
}: {
  action: SettingsAction;
  submitLabel: string;
  children: ReactNode;
  saved?: boolean;
  errorDetail?: ReactNode;
  /** 두 열 배치가 필요한 화면은 기본 폭 제한을 푼다. */
  wide?: boolean;
}) {
  const [state, submit, pending] = useActionState(action, initialState);
  // 저장 성공으로 폼의 revision 키가 바뀔 때만 새 성공 안내를 받는다.
  const [showSaved, setShowSaved] = useState(saved);
  function clearSavedFlag() {
    if (!showSaved) return;
    setShowSaved(false);
    // 새 제출이 실패해도 새로고침으로 이전 저장 안내가 돌아오지 않게 한다.
    const url = new URL(window.location.href);
    if (!url.searchParams.has("saved")) return;
    url.searchParams.delete("saved");
    window.history.replaceState(null, "", url);
  }
  return (
    <form action={submit} className={styles.form} data-wide={wide || undefined} aria-busy={pending}
      data-shop-conflict={state.shopConflict || undefined}
      onInvalid={clearSavedFlag} onSubmit={clearSavedFlag} onReset={(event) => event.preventDefault()}>
      {showSaved && !pending && !state.error && <p className="auth-notice" role="status">저장했어요.</p>}
      {children}
      {state.error && !pending && (
        <div role="alert">
          <p className="auth-error">{state.error}</p>
          {!state.shopConflict && errorDetail}
        </div>
      )}
      <div>
        <button className="auth-button" type="submit" disabled={pending || state.shopConflict}>
          {pending ? "저장 중…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

type FieldProps = Omit<ComponentProps<"input">, "value" | "defaultValue" | "id" | "onChange"> & {
  label: string;
  initial?: string | number;
  hint?: string;
};

export function Field({ label, initial = "", hint, ...props }: FieldProps) {
  const id = useId();
  const [value, setValue] = useState(String(initial));
  return (
    <div className="grid min-w-0 gap-2">
      <label htmlFor={id} className="font-semibold">{label}</label>
      <input {...props} id={id} className="auth-input" value={value}
        onChange={(event) => setValue(event.currentTarget.value)}
        aria-describedby={hint ? `${id}-hint` : undefined}
      />
      {hint && <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>}
    </div>
  );
}

export function TextField({
  label, name, initial, maxLength = 2000,
}: { label: string; name: string; initial: string; maxLength?: number }) {
  const id = useId();
  const [value, setValue] = useState(initial);
  return (
    <div className="grid min-w-0 gap-2">
      <label htmlFor={id} className="font-semibold">{label}</label>
      <textarea id={id} name={name} className="auth-input" rows={3} maxLength={maxLength}
        value={value} onChange={(event) => setValue(event.currentTarget.value)}
      />
    </div>
  );
}

export function SelectField({
  label, name, initial, options,
}: {
  label: string;
  name: string;
  initial: string;
  options: ReadonlyArray<readonly [string, string]>;
}) {
  const id = useId();
  const [value, setValue] = useState(initial);
  return (
    <div className="grid min-w-0 gap-2">
      <label htmlFor={id} className="font-semibold">{label}</label>
      <select id={id} className="auth-input" name={name} value={value}
        onChange={(event) => setValue(event.currentTarget.value)}>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </div>
  );
}
