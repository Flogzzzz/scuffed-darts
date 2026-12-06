import type { ComponentPropsWithoutRef } from "react";

interface Props extends ComponentPropsWithoutRef<"button"> {
  icon: string;
  label: string;
  tooltip?: string;
}

export function IconButton({ icon, label, tooltip = label, className, ...props }: Props) {
  return (
    <button {...props} type="button" className={`icon-button${className ? ` ${className}` : ""}`}
      aria-label={label} data-tooltip={tooltip}>
      <span aria-hidden="true">{icon}</span>
    </button>
  );
}
