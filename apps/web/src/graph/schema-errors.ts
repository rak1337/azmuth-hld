import type { ErrorObject } from "ajv";

/** Preserve pinned AJV errorsText's default dataVar and the persistence separator. */
export function graphSchemaErrorsText(errors: ErrorObject[] | null | undefined): string {
  if (!errors?.length) return "No errors";
  return errors.map((error) => `data${error.instancePath} ${error.message}`).join("; ");
}
