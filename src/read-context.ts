/** F-060: invocation-owned transport context, separate from public policy arguments. */
export interface ReadContext {
  readonly deadline: number;
  readonly signal: AbortSignal;
}

/** Only composition supplies the optional trailing internal parameter. */
export function contextualRead<Args extends unknown[], T>(
  port: (...args: Args) => Promise<T>,
  args: Args,
  context: ReadContext,
  receiver: object,
): Promise<T> {
  return Reflect.apply(port, receiver, [...args, context]) as Promise<T>;
}
