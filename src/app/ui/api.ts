/** Calls our REST API from the browser. A refusal becomes an Error with the server's own message. */
export async function api<Result>(path: string, method = "GET", body?: unknown): Promise<Result> {
  const response = await fetch(`/api/${path}`, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => ({})); // a crash or a timeout sends no JSON
  if (!response.ok) throw new Error(data.error?.message ?? "Something went wrong.");
  return data as Result;
}

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong.";

export const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;
