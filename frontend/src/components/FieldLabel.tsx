import type { LucideIcon } from "lucide-preact";

interface Props {
  label: string;
  icon?: LucideIcon;
  required?: boolean;
  optional?: boolean;
  optionalText?: string;
  inline?: boolean;
}

export function FieldLabel({
  label,
  icon: Icon,
  required = false,
  optional = false,
  optionalText,
  inline = false,
}: Props) {
  const resolvedOptional = optionalText ?? (document.documentElement.lang === "en" ? "Optional" : "اختیاری");
  const content = (
    <>
      {Icon && <Icon size={11} class="shrink-0" />}
      <span>{label}</span>
      {required && <span class="text-status-danger ms-0.5">*</span>}
    </>
  );
  const labelCls = Icon
    ? `form-label flex items-center gap-1${inline || optional ? " mb-0" : ""}`
    : inline || optional
      ? "form-label mb-0"
      : "form-label";

  if (optional) {
    return (
      <div class="flex items-center justify-between gap-2 mb-1">
        <label class={labelCls}>{content}</label>
        <span class="pill-meta">{resolvedOptional}</span>
      </div>
    );
  }
  return <label class={labelCls}>{content}</label>;
}
