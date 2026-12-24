import type { Acronym } from "@rtn/data";

/** An acronym's definition as it stands alone, with its first letter a capital. */
export function definition({ meaning, explanation }: Acronym): Acronym {
  // "electric Vehicle Excise Duty" is a name that starts with a small letter, so leave it.
  const name = /^[a-z]+ [A-Z]\S* [A-Z]/.test(meaning);
  return {
    meaning: name ? meaning : meaning.charAt(0).toUpperCase() + meaning.slice(1),
    ...(explanation !== undefined && { explanation }),
  };
}
