// BR-296: the binding strings of the proxy's tokens, shared by the proxy and
// the F-064 BR-487 configuration check so that both measure the same strings.

/** The configuration fields that fix the binding strings. */
export interface StateBindingInput {
  publicUrl: string;
  oauthIssuer: string;
  oauthAudience?: string;
}

/** BR-296: the exact strings the proxy uses for its tokens. */
export interface StateBinding {
  issuer: string;
  audience: string;
  upstreamIssuer: string;
}

function canonical(url: string): string {
  // eslint-disable-next-line sonarjs/super-linear-regex -- F-011: applied only to short, locally bounded strings
  return new URL(url).href.replace(/\/+$/u, "");
}

/** BR-296: the exact issuer, audience and upstream strings the proxy uses for its tokens. */
export function stateBinding(config: StateBindingInput): StateBinding {
  return {
    issuer: canonical(config.publicUrl),
    audience: config.oauthAudience ?? config.publicUrl,
    upstreamIssuer: canonical(config.oauthIssuer),
  };
}
