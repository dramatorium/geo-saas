/**
 * Configuration Layer — Strict Environment Schema Validation
 *
 * Loads process.env via dotenv and validates every expected variable against
 * an explicit, vanilla-JavaScript schema. Any missing variable, wrong type,
 * or out-of-range value throws immediately at boot so the process never starts
 * in an invalid state.
 */

import dotenv from 'dotenv';

dotenv.config();

/**
 * Schema definition. Each key describes one environment variable.
 *  - type:     'number' | 'string' | 'enum'
 *  - required: throw if absent and no default is provided
 *  - default:  fallback value applied when the variable is undefined
 *  - values:   allowed members for 'enum' types
 *  - min/max:  inclusive numeric bounds for 'number' types
 */
const SCHEMA = {
  PORT: {
    type: 'number',
    required: false,
    default: 3000,
    min: 1,
    max: 65535,
  },
  NODE_ENV: {
    type: 'enum',
    required: false,
    default: 'development',
    values: ['development', 'production', 'test'],
  },
};

/**
 * Assertion helper. Throws a descriptive Error when condition is falsy.
 * @param {boolean} condition
 * @param {string} message
 */
function assert(condition, message) {
  if (!condition) {
    throw new Error(`[CONFIG VALIDATION ERROR] ${message}`);
  }
}

/**
 * Coerce and validate a single raw value against its schema rule.
 * @param {string} key
 * @param {string|undefined} rawValue
 * @param {object} rule
 * @returns {number|string}
 */
function validateValue(key, rawValue, rule) {
  const isMissing = rawValue === undefined || rawValue === null || rawValue === '';

  if (isMissing) {
    assert(
      !rule.required,
      `Environment variable "${key}" is required but was not provided.`
    );
    // Apply default when not required.
    return rule.default;
  }

  if (rule.type === 'number') {
    const num = Number(rawValue);
    assert(
      Number.isFinite(num),
      `Environment variable "${key}" must be a valid number, received "${rawValue}".`
    );
    if (typeof rule.min === 'number') {
      assert(
        num >= rule.min,
        `Environment variable "${key}" must be >= ${rule.min}, received ${num}.`
      );
    }
    if (typeof rule.max === 'number') {
      assert(
        num <= rule.max,
        `Environment variable "${key}" must be <= ${rule.max}, received ${num}.`
      );
    }
    return num;
  }

  if (rule.type === 'enum') {
    assert(
      Array.isArray(rule.values) && rule.values.includes(rawValue),
      `Environment variable "${key}" must be one of [${rule.values.join(', ')}], received "${rawValue}".`
    );
    return rawValue;
  }

  // Default: string type.
  assert(
    typeof rawValue === 'string',
    `Environment variable "${key}" must be a string.`
  );
  return rawValue;
}

/**
 * Run validation across the whole schema and build a frozen config object.
 * @returns {Readonly<{PORT:number, NODE_ENV:string}>}
 */
function loadConfig() {
  const config = {};
  const keys = Object.keys(SCHEMA);

  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const rule = SCHEMA[key];
    config[key] = validateValue(key, process.env[key], rule);
  }

  return Object.freeze(config);
}

const env = loadConfig();

/**
 * Emit a human-readable summary of the validated configuration. Called during
 * server boot to prove that validation succeeded.
 */
export function reportConfig() {
  /* eslint-disable no-console */
  console.log('────────────────────────────────────────────');
  console.log(' GEO SaaS — Configuration Validation PASSED');
  console.log('────────────────────────────────────────────');
  Object.keys(env).forEach((key) => {
    console.log(`   ${key.padEnd(10)} = ${env[key]}`);
  });
  console.log('────────────────────────────────────────────');
  /* eslint-enable no-console */
}

export default env;
