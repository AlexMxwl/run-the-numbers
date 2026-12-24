import { useId } from "react";
import { Glossed } from "#src/Glossed.tsx";

interface ChoiceProps<T extends string | number> {
  readonly label: string;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly value: T;
  readonly onChange: (value: T) => void;
}

/** One of a few options, as radio buttons drawn side by side, in a settings row. */
export function Choice<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: ChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset className="field field-choice">
      <legend>
        <Glossed>{label}</Glossed>
      </legend>
      <span className="segmented">
        {options.map((option) => (
          <label key={option.value} className={option.value === value ? "on" : undefined}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <Glossed>{option.label}</Glossed>
          </label>
        ))}
      </span>
    </fieldset>
  );
}
