import { BrandRequiredMark } from "@/components/brand/BrandRequiredMark";
import { cn } from "@/lib/utils";

import { SAMPLE_COPY } from "./utils/sample-copy";

interface SampleChoiceGroupProps<T extends string> {
  /** Field name; also the id prefix for each option. */
  name: string;
  legend: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: string;
  onChange: (value: T) => void;
  error?: string;
  /** A note under the choices that screen readers announce with the question. */
  description?: string;
  /** Lays the chips out as one row of equal cells, for the 1 to 5 taste scale. */
  isScale?: boolean;
  /** Keeps the legend for screen readers only, when a heading above already asks the question. */
  isLegendHidden?: boolean;
  /** One full-width chip per row, for answers that read as sentences. */
  isStacked?: boolean;
  /** An answer is needed to go on: adds the red asterisk. */
  isRequired?: boolean;
}

/** Single-choice question as chips under a "Pick one" hint: native radios, visually hidden, so keyboard and screen readers work as usual. */
export function SampleChoiceGroup<T extends string>({
  name,
  legend,
  options,
  value,
  onChange,
  error,
  description,
  isScale = false,
  isLegendHidden = false,
  isStacked = false,
  isRequired = false,
}: SampleChoiceGroupProps<T>) {
  const errorId = `${name}-error`;
  const descriptionId = `${name}-description`;
  const hintId = `${name}-hint`;
  // A 1 to 5 scale reads as one answer already, so it skips the hint.
  const hasHint = !isScale;
  const describedBy = [hasHint ? hintId : null, description === undefined ? null : descriptionId, error === undefined ? null : errorId].filter((id) => id !== null).join(" ");

  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-2.5 border-0 p-0" aria-describedby={describedBy === "" ? undefined : describedBy}>
      <legend className={cn("p-0 text-[15px] leading-[22px] font-semibold", hasHint ? "mb-0.5" : "mb-2.5", isLegendHidden && "sr-only")}>
        {legend}
        {isRequired && <BrandRequiredMark />}
      </legend>
      {hasHint && <p id={hintId} className="m-0 text-[13px] leading-[18px] text-brand-muted">{SAMPLE_COPY.choiceHint.one}</p>}
      <div className={cn("flex flex-wrap gap-2", isScale && "grid grid-cols-5", isStacked && "flex-col flex-nowrap")}>
        {options.map((option) => {
          const id = `${name}-${option.value}`;
          return (
            <label
              key={option.value}
              htmlFor={id}
              className={cn("relative flex min-h-11 cursor-pointer items-center border", isStacked ? "justify-start py-2.5 text-left" : "justify-center", "border-brand-ink px-4 text-[15px] leading-5 transition-[background-color,color,transform] duration-150 ease-brand active:scale-[0.97] has-checked:bg-brand-ink has-checked:text-brand-mist has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-ink motion-reduce:transition-none")}
            >
              <input
                id={id}
                type="radio"
                name={name}
                value={option.value}
                checked={value === option.value}
                onChange={() => onChange(option.value)}
                required={isRequired}
                className="absolute size-px opacity-0"
              />
              {option.label}
            </label>
          );
        })}
      </div>
      {error !== undefined && (
        <p id={errorId} role="alert" className="m-0 text-[13px] leading-[18px] font-semibold text-brand-error">
          {error}
        </p>
      )}
      {description !== undefined && <p id={descriptionId} className="m-0 text-[13px] leading-[18px] text-pretty text-brand-muted">{description}</p>}
    </fieldset>
  );
}
