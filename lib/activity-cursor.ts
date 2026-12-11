import { z } from "zod";

export const activityCursorParam = z
  .string()
  .max(128)
  .transform((value) => value.split("~"))
  .pipe(
    z.tuple([
      z.iso.datetime({ offset: true }),
      z.uuid(),
      z.enum(["message", "appointment", "workflow"]),
    ]),
  )
  .transform(([at, id, kind]) => ({ at, id, kind }))
  .optional()
  .catch(undefined);
