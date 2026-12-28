const isHtmlPayload = (value) =>
  typeof value === 'string' && /^\s*</.test(value);

const extractResponseText = (data) => {
  if (!data) return '';

  // 1. { error: '...' }
  if (typeof data.error === 'string' && data.error.trim()) {
    return data.error.trim();
  }
  if (typeof data.error === 'object' && data.error !== null) {
    if (typeof data.error.message === 'string' && data.error.message.trim()) {
      return data.error.message.trim();
    }
  }

  // 2. { errors: '...' }
  if (typeof data.errors === 'string' && data.errors.trim()) {
    return data.errors.trim();
  }

  // 3. { errors: [{ msg: '...' }] } or string array
  if (Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          return item.msg || item.message || JSON.stringify(item);
        }
        return String(item);
      })
      .filter(Boolean)
      .join(', ');
  }

  // 4. { message: '...' }
  if (typeof data.message === 'string' && data.message.trim()) {
    return data.message.trim();
  }

  // 5. Plain non-HTML string response body
  if (typeof data === 'string' && data.trim() && !isHtmlPayload(data)) {
    return data.trim();
  }

  return '';
};

/**
 * Converts any Axios or network error into a human-readable string,
 * distinguishing network failures from 401, 429, and 5xx server responses.
 *
 * @param {any} error
 * @param {string} [fallbackMessage='An unexpected error occurred. Please try again.']
 * @returns {string}
 */
export const getErrorMessage = (
  error,
  fallbackMessage = 'An unexpected error occurred. Please try again.'
) => {
  if (!error) return fallbackMessage;

  // No HTTP response received (network outage, CORS block, DNS failure, or timeout)
  if (!error.response) {
    if (error.code === 'ECONNABORTED' || /timeout/i.test(error.message || '')) {
      return 'The server took too long to respond. Please try again in a moment.';
    }
    if (
      error.isAxiosError ||
      error.message === 'Network Error' ||
      error.name === 'TypeError'
    ) {
      return 'Unable to reach the server. Please check your connection or verify the backend is running.';
    }
  }

  const status = error.response?.status;
  const extracted = extractResponseText(error.response?.data);

  if (status === 401) {
    return (
      extracted ||
      'Authentication failed (401). Please check your credentials and try again.'
    );
  }

  if (status === 429) {
    if (extracted && !/^too many requests$/i.test(extracted)) {
      return extracted;
    }
    return 'Too many requests (429). Please wait a few minutes and try again.';
  }

  if (typeof status === 'number' && status >= 500) {
    if (
      extracted &&
      !/^(internal server error|something went wrong)$/i.test(extracted)
    ) {
      return `Server error (${status}): ${extracted}`;
    }
    if (status === 502 || status === 503 || status === 504) {
      return `Server unavailable (${status}). The backend may be restarting or updating. Please try again shortly.`;
    }
    return `Server error (${status}). Something went wrong on the backend. Please try again shortly.`;
  }

  if (extracted) {
    return extracted;
  }

  // Generic axios message fallback
  if (typeof error.message === 'string' && error.message.trim()) {
    if (error.message === 'Network Error') {
      return 'Unable to reach the server. Please check your connection or verify the backend is running.';
    }
    return error.message;
  }

  return fallbackMessage;
};

export default getErrorMessage;
