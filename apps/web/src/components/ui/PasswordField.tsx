import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export function PasswordField({ label, autoComplete, minLength, help, disabled, readOnly }: {
  label: string;
  autoComplete: "current-password" | "new-password";
  minLength?: number;
  help?: string;
  disabled?: boolean;
  readOnly?: boolean;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;

  return <div className="password-field">
    <label htmlFor={id}>{label}</label>
    <div className="password-input">
      <input
        id={id}
        name="password"
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-describedby={help ? id + "-help" : undefined}
        required
        minLength={minLength}
        maxLength={1024}
        disabled={disabled}
        readOnly={readOnly}
      />
      <button
        type="button"
        className="password-toggle"
        aria-controls={id}
        aria-label={visible ? "Hide password" : "Show password"}
        disabled={disabled}
        onClick={() => setVisible(value => !value)}
      >
        <Icon size={18} aria-hidden="true" />
      </button>
    </div>
    {help && <small id={id + "-help"}>{help}</small>}
  </div>;
}
