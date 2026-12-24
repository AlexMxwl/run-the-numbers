import { useId, useState } from "react";
import { type FieldSpec, type FieldSpecs, slotTime } from "./fields.ts";
import { Glossed } from "#src/Glossed.tsx";

const SLOTS_PER_DAY = 48;

/** Tidy floating-point noise, so 0.9 × 100 shows as 90 rather than 90.00000000000001. */
function tidy(value: number): number {
  return Number(value.toPrecision(12));
}

interface NumberInputProps {
  readonly id: string;
  readonly value: number;
  /** Multiply the stored value by this for display: 100 for percentages, otherwise 1. */
  readonly scale: number;
  readonly min: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
}

/**
 * A number box that lets you clear it and type freely. Text that is not a
 * number is kept on screen but not passed on; the form's own range check
 * stops a run until it is fixed.
 */
function NumberInput({ id, value, scale, min, max, onChange }: NumberInputProps) {
  const [text, setText] = useState(String(tidy(value * scale)));
  const [shown, setShown] = useState(value);
  // The value was changed from outside, such as a reset to defaults.
  if (value !== shown) {
    setShown(value);
    setText(String(tidy(value * scale)));
  }
  return (
    <input
      id={id}
      type="number"
      required
      step="any"
      min={tidy(min * scale)}
      max={tidy(max * scale)}
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        const typed = event.target.valueAsNumber;
        if (Number.isFinite(typed)) {
          const next = typed / scale;
          setShown(next);
          onChange(next);
        }
      }}
    />
  );
}

interface FieldProps {
  readonly spec: FieldSpec;
  readonly value: number | boolean;
  readonly onChange: (value: number | boolean) => void;
}

function Field({ spec, value, onChange }: FieldProps) {
  const id = useId();
  let control;
  let unit: string | undefined;
  switch (spec.kind) {
    case "toggle":
      control = (
        <input
          id={id}
          type="checkbox"
          checked={value === true}
          onChange={(event) => onChange(event.target.checked)}
        />
      );
      break;
    case "slot":
      control = (
        <select
          id={id}
          value={Number(value)}
          onChange={(event) => onChange(Number(event.target.value))}
        >
          {Array.from({ length: SLOTS_PER_DAY + 1 }, (_, slotIndex) => (
            <option key={slotIndex} value={slotIndex}>
              {slotIndex === SLOTS_PER_DAY ? "24:00" : slotTime(slotIndex)}
            </option>
          ))}
        </select>
      );
      break;
    case "percent":
      unit = "%";
      control = (
        <NumberInput
          id={id}
          value={Number(value)}
          scale={100}
          min={spec.min}
          max={spec.max}
          onChange={onChange}
        />
      );
      break;
    case "number":
      unit = spec.unit;
      control = (
        <NumberInput
          id={id}
          value={Number(value)}
          scale={1}
          min={spec.min}
          max={spec.max}
          onChange={onChange}
        />
      );
      break;
  }
  return (
    <div className={`field field-${spec.kind}`}>
      <label htmlFor={id}>
        <Glossed>{spec.label}</Glossed>
      </label>
      {control}
      <span className="unit">{unit === undefined ? undefined : <Glossed>{unit}</Glossed>}</span>
    </div>
  );
}

interface ParamFieldsProps<T extends object> {
  readonly values: T;
  /** Settings without a spec are not shown. */
  readonly specs: Partial<FieldSpecs<T>>;
  readonly onChange: (values: T) => void;
}

/** One labelled field for each setting listed in specs. */
export function ParamFields<T extends object>({ values, specs, onChange }: ParamFieldsProps<T>) {
  const entries = Object.entries(specs) as [keyof T & string, FieldSpec][];
  return (
    <>
      {entries.map(([key, spec]) => (
        <Field
          key={key}
          spec={spec}
          value={values[key] as number | boolean}
          onChange={(value) => onChange({ ...values, [key]: value })}
        />
      ))}
    </>
  );
}
