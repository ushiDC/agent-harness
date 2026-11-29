export type ValidationResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; errors: string[] };

export function validateArgs(schema: Record<string, unknown>, input: unknown): ValidationResult {
  if (!isPlainObject(input)) {
    return { ok: false, errors: ['参数必须是一个 JSON 对象'] };
  }

  const errors: string[] = [];
  const properties = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
  const required = (schema.required ?? []) as string[];

  for (const key of required) {
    if (!(key in input)) errors.push(`缺少必填参数 ${key}`);
  }

  for (const [key, propSchema] of Object.entries(properties)) {
    if (!(key in input)) continue;
    validateValue(input[key], propSchema, key, errors);
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: input };
}

function validateValue(value: unknown, schema: Record<string, unknown>, path: string, errors: string[]): void {
  const type = schema.type;

  if (Array.isArray(type)) {
    if (!type.some((t) => matchesType(value, String(t)))) errors.push(`${path} 应为 ${type.join(' | ')}`);
    return;
  }

  if (typeof type === 'string' && !matchesType(value, type)) {
    errors.push(`${path} 应为 ${type}，实际收到 ${describeType(value)}`);
    return;
  }

  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    errors.push(`${path} 必须是 ${schema.enum.map((v) => JSON.stringify(v)).join(' / ')} 之一`);
  }

  if (type === 'object' && isPlainObject(value)) {
    const properties = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
    const required = (schema.required ?? []) as string[];
    for (const key of required) {
      if (!(key in value)) errors.push(`${path}.${key} 缺失`);
    }
    for (const [key, child] of Object.entries(properties)) {
      if (key in value) validateValue(value[key], child, `${path}.${key}`, errors);
    }
  }

  if (type === 'array' && Array.isArray(value) && isPlainObject(schema.items)) {
    value.forEach((item, i) => validateValue(item, schema.items as Record<string, unknown>, `${path}[${i}]`, errors));
  }
}

function matchesType(value: unknown, type: string): boolean {
  switch (type) {
    case 'string': return typeof value === 'string';
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'integer': return typeof value === 'number' && Number.isInteger(value);
    case 'boolean': return typeof value === 'boolean';
    case 'object': return isPlainObject(value);
    case 'array': return Array.isArray(value);
    case 'null': return value === null;
    default: return true;
  }
}

function describeType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
