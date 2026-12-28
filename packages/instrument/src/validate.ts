export function fields(
  value: unknown,
  allowed: readonly string[] | null,
  name: string,
) {
  if (
    value === null ||
    typeof value !== "object" ||
    (Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null)
  ) {
    throw new TypeError(`Expected a plain object for ${name}`);
  }
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string" || (allowed && !allowed.includes(key))) {
      throw new RangeError(`Unknown ${name} field: ${String(key)}`);
    }
    const field = Object.getOwnPropertyDescriptor(value, key);
    if (
      !field?.enumerable ||
      !("value" in field) ||
      field.value === undefined
    ) {
      throw new TypeError(`Expected a value for ${name}.${key}`);
    }
  }
}

export function range(value: number, name: string, min: number, max: number) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${name} must be a number from ${min} to ${max}`);
  }
}
