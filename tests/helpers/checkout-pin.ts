import { expect } from "vitest";

export const VERIFIED_CHECKOUT =
  "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1";
export const PREVIOUS_CHECKOUT =
  "actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683";

export function checkoutSteps(value: unknown): Record<string, unknown>[] {
  if (!value || typeof value !== "object") return [];
  const entry = value as Record<string, unknown>;
  return [
    ...(typeof entry.uses === "string" &&
    entry.uses.startsWith("actions/checkout@")
      ? [entry]
      : []),
    ...Object.values(entry).flatMap(checkoutSteps),
  ];
}

// Deliberately independent of the release validator's generic full-pin policy.
export function assertVerifiedCheckout(value: unknown): void {
  const steps = checkoutSteps(value);
  expect(steps.length).toBeGreaterThan(0);
  for (const step of steps) {
    expect(step.uses).toBe(VERIFIED_CHECKOUT);
    expect(step.with).toMatchObject({ "persist-credentials": false });
    expect(step.with).not.toHaveProperty("allow-unsafe-pr-checkout");
  }
}

export function exerciseCheckoutPin(
  value: unknown,
  validate?: (value: unknown) => void,
): void {
  assertVerifiedCheckout(value);
  if (validate)
    expect(() => {
      validate(value);
    }).not.toThrow();
  for (const pin of [
    PREVIOUS_CHECKOUT,
    "actions/checkout@" + "a".repeat(40),
    "actions/checkout@3d3c42e",
    "actions/checkout@v7.0.1",
    "actions/checkout@main",
  ]) {
    const altered = structuredClone(value);
    for (const step of checkoutSteps(altered)) step.uses = pin;
    expect(() => {
      assertVerifiedCheckout(altered);
    }).toThrow();
    if (validate)
      expect(() => {
        validate(altered);
      }).toThrow();
  }
  const unsafe = structuredClone(value);
  for (const step of checkoutSteps(unsafe)) {
    Object.assign(step.with as object, { "allow-unsafe-pr-checkout": true });
  }
  expect(() => {
    assertVerifiedCheckout(unsafe);
  }).toThrow();
  if (validate)
    expect(() => {
      validate(unsafe);
    }).toThrow();
}
