// Turning a failed simulation into a readable refusal. No imports, so it runs
// under plain `node --test` (type stripping) as well as in the browser.

export class ProgramRefused extends Error {
  code: string | null;
  constructor(message: string, code: string | null) {
    super(message);
    this.code = code;
  }
}

/** "Error Code: WaitForNextHour. ... Error Message: Orders fill at ..." → a readable refusal. */
export function refusalFrom(logs: string[] | null | undefined, err: unknown): ProgramRefused {
  const line = logs?.find((l) => l.includes("Error Code:"));
  if (line) {
    const code = line.match(/Error Code: (\w+)/)?.[1] ?? null;
    const msg = line.match(/Error Message: (.*)$/)?.[1] ?? line;
    return new ProgramRefused(msg.replace(/\.$/, ""), code);
  }
  const insufficient = logs?.find((l) => /insufficient (funds|lamports)/i.test(l));
  if (insufficient) return new ProgramRefused("Not enough balance for this", "InsufficientFunds");
  return new ProgramRefused(typeof err === "string" ? err : JSON.stringify(err), null);
}
