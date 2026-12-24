import { z, ZodError } from "zod";
import { AppError } from "@/errors";

const failure = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message } }, { status });

/** Runs a route and turns any error into JSON, so that every route fails in the same way. */
export function respond(run: () => Promise<unknown>, status = 200): Promise<Response> {
  return respondWith(async () => Response.json(await run(), { status }));
}

/** The same, for a route that builds its own response, such as a stream. */
export async function respondWith(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AppError) return failure(error.status, error.code, error.message);
    if (error instanceof ZodError) return failure(400, "INVALID_INPUT", z.prettifyError(error));
    console.error(error);
    return failure(500, "INTERNAL", "Something went wrong.");
  }
}

/** Reads and checks a JSON body. A body that isn't JSON counts as invalid input. */
export async function readBody<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<z.output<Schema>> {
  const body: unknown = await request.json().catch(() => {
    throw new AppError("INVALID_INPUT", "Send a JSON body.");
  });
  return schema.parse(body);
}
