import { type VehicleDay, returnsNextDay } from "@rtn/domain";
import { slotTime } from "./fields.ts";

const SLOTS = Array.from({ length: 48 }, (_, slotIndex) => slotIndex);

/** Monday first, as the week is read in the UK, by the numbers dayOfWeek gives them. */
const DAYS: readonly { readonly weekday: number; readonly name: string }[] = [
  { weekday: 1, name: "Monday" },
  { weekday: 2, name: "Tuesday" },
  { weekday: 3, name: "Wednesday" },
  { weekday: 4, name: "Thursday" },
  { weekday: 5, name: "Friday" },
  { weekday: 6, name: "Saturday" },
  { weekday: 0, name: "Sunday" },
];

function SlotOptions({ slots }: { readonly slots: readonly number[] }) {
  return slots.map((slotIndex) => (
    <option key={slotIndex} value={slotIndex}>
      {slotTime(slotIndex)}
    </option>
  ));
}

interface DayRowProps {
  readonly name: string;
  readonly day: VehicleDay;
  readonly onChange: (day: VehicleDay) => void;
}

function DayRow({ name, day, onChange }: DayRowProps) {
  const { homeAllDay, departureSlot, returnSlot } = day;
  return (
    <tr>
      <th scope="row">{name}</th>
      <td>
        <input
          type="checkbox"
          aria-label={`${name}: home all day`}
          checked={homeAllDay}
          onChange={(event) => onChange({ ...day, homeAllDay: event.target.checked })}
        />
      </td>
      {/* The times are kept while the day is ticked, so unticking it brings them back. */}
      <td>
        {!homeAllDay && (
          <select
            aria-label={`${name}: leaves`}
            value={departureSlot}
            onChange={(event) => onChange({ ...day, departureSlot: Number(event.target.value) })}
          >
            <SlotOptions slots={SLOTS} />
          </select>
        )}
      </td>
      <td>
        {!homeAllDay && (
          <>
            <select
              aria-label={`${name}: returns`}
              value={returnSlot}
              onChange={(event) => onChange({ ...day, returnSlot: Number(event.target.value) })}
            >
              <SlotOptions slots={SLOTS.filter((slotIndex) => slotIndex > departureSlot)} />
              <optgroup label="Next day">
                <SlotOptions slots={SLOTS.filter((slotIndex) => slotIndex <= departureSlot)} />
              </optgroup>
            </select>
            {returnsNextDay(day) && <span className="unit">next day</span>}
          </>
        )}
      </td>
    </tr>
  );
}

interface WeekFieldProps {
  /** Seven days, Sunday first. */
  readonly week: readonly VehicleDay[];
  readonly onChange: (week: readonly VehicleDay[]) => void;
}

/** For each day of the week, whether the vehicle is home all day or when it leaves and returns. */
export function WeekField({ week, onChange }: WeekFieldProps) {
  return (
    <table className="week-field">
      <caption className="visually-hidden">When the vehicle is at home</caption>
      <thead>
        <tr>
          <th scope="col">Day</th>
          <th scope="col">Home all day</th>
          <th scope="col">Leaves</th>
          <th scope="col">Returns</th>
        </tr>
      </thead>
      <tbody>
        {DAYS.map(({ weekday, name }) => (
          <DayRow
            key={weekday}
            name={name}
            day={week[weekday]!}
            onChange={(day) => onChange(week.map((old, index) => (index === weekday ? day : old)))}
          />
        ))}
      </tbody>
    </table>
  );
}
