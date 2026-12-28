export const getApiBaseUrl = () => {
  const isProduction = Boolean(import.meta.env?.PROD);
  const raw = import.meta.env?.VITE_API_BASE_URL;
  const normalized = typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';

  if (isProduction && !normalized) {
    throw new Error('App is not configured');
  }

  return normalized || 'http://localhost:3000';
};

export default getApiBaseUrl;
