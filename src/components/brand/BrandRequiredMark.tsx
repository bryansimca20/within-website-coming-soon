/** The red asterisk after a required field's label or question. Screen readers hear the field's required state instead. */
export function BrandRequiredMark() {
  return (
    <span aria-hidden className="ml-0.5 text-brand-error">
      *
    </span>
  );
}
