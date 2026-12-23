interface Props {
  label: string;
  required?: boolean;
  optional?: boolean;
  optionalText?: string;
}

export function FieldLabel({
  label,
  required = false,
  optional = false,
  optionalText = "اختیاری",
}: Props) {
  if (optional) {
    return (
      <div class="flex items-center justify-between gap-2 mb-1">
        <label class="form-label mb-0">{label}</label>
        <span class="badge-muted px-2 py-0.5 rounded-full text-[9.5px] font-bold shrink-0">
          {optionalText}
        </span>
      </div>
    );
  }
  return (
    <label class="form-label">
      {label}
      {required && <span class="text-status-danger ms-0.5">*</span>}
    </label>
  );
}
