/**
 * PII sanitization utility
 *
 * Automatically redacts sensitive information to ensure
 * compliance with privacy regulations (GDPR, CCPA) and prevent
 * accidental exposure of personally identifiable information.
 */

const SENSITIVE_FIELDS = [
  'email',
  'attendeeemail',
  'phone',
  'phonenumber',
  'name',
  'attendeename',
  'password',
  'token',
  'secret',
  'apikey',
  'authorization',
  'cookie',
  'session',
];

/**
 * Recursively sanitizes an object by redacting sensitive fields
 *
 * @param data - The data object to sanitize
 * @returns Sanitized copy of the data with sensitive fields redacted
 *
 * Note: Uses generic type T to preserve input structure for callers.
 */
export function sanitizeLogData<T>(data: T): T {
  if (data === null || data === undefined) {
    return data;
  }

  if (typeof data !== 'object') {
    return data;
  }

  // Handle arrays
  if (Array.isArray(data)) {
    return data.map((item) => sanitizeLogData(item)) as T;
  }

  // Handle objects
  const sanitized: Record<string, unknown> = {};
  const dataRecord = data as Record<string, unknown>;

  for (const key in dataRecord) {
    if (!Object.prototype.hasOwnProperty.call(dataRecord, key)) {
      continue;
    }

    const lowerKey = key.toLowerCase();

    // Check if the key contains any sensitive field name
    const isSensitive = SENSITIVE_FIELDS.some((field) =>
      lowerKey.includes(field)
    );

    if (isSensitive) {
      sanitized[key] = '***REDACTED***';
    } else if (
      typeof dataRecord[key] === 'object' &&
      dataRecord[key] !== null
    ) {
      // Recursively sanitize nested objects
      sanitized[key] = sanitizeLogData(dataRecord[key]);
    } else {
      sanitized[key] = dataRecord[key];
    }
  }

  return sanitized as T;
}
