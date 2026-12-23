// JSON-Schema normalization for providers like Groq whose strict server-side
// tool-call validator rejects `null` for optional fields (e.g.
// `"/assignee": expected string, but got null`) when models emit `null`
// instead of omitting an optional property.

export const makeOptionalParamsNullable = (schema) => {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return schema;

  const next = { ...schema };

  if (schema.items && typeof schema.items === 'object') {
    next.items = Array.isArray(schema.items)
      ? schema.items.map((item) => makeOptionalParamsNullable(item))
      : makeOptionalParamsNullable(schema.items);
  }

  if (schema.properties && typeof schema.properties === 'object' && !Array.isArray(schema.properties)) {
    const required = new Set(Array.isArray(schema.required) ? schema.required : []);
    const nextProperties = {};

    for (const [key, prop] of Object.entries(schema.properties)) {
      const normalized = makeOptionalParamsNullable(prop);
      if (!required.has(key) && normalized && typeof normalized === 'object' && !Array.isArray(normalized)) {
        const updated = { ...normalized };
        if (typeof updated.type === 'string' && updated.type !== 'null') {
          updated.type = [updated.type, 'null'];
        }
        if (Array.isArray(updated.enum) && !updated.enum.includes(null)) {
          updated.enum = [...updated.enum, null];
        }
        nextProperties[key] = updated;
      } else {
        nextProperties[key] = normalized;
      }
    }

    next.properties = nextProperties;
  }

  return next;
};
