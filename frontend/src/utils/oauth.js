import axiosInstance from '../config/axios';
import { getApiBaseUrl } from '../config/apiBaseUrl.js';

const OAUTH_VERIFIER_STORAGE_KEY = 'vf_oauth_pkce_verifier';
const exchangeInFlight = new Map();

const OAUTH_ERROR_MESSAGES = {
  account_exists:
    'An account with this email already exists. Sign in with your email and password instead.',
  email_unverified:
    'Your provider account must have a verified primary email address to sign in.',
  invalid_state:
    'Your sign-in session expired or could not be verified. Please try again.',
  oauth_cancelled: 'Sign-in was cancelled before completion.',
  oauth_unavailable:
    'This sign-in provider is not configured on the server yet.',
  invalid_request: 'Invalid sign-in request. Please start again.',
  token_exchange_failed:
    'Could not complete sign-in with the provider. Please try again.',
  profile_fetch_failed:
    'Could not read your verified email address from the provider.',
  invalid_email: 'The email returned by the provider is invalid.',
  missing_code: 'No authorization code was received from the provider.',
  oauth_rate_limited:
    'Too many sign-in attempts. Please try again in 15 minutes.',
  oauth_failed: 'Sign-in failed. Please try again.',
};

export const getOAuthErrorMessage = (errorCode) => {
  if (!errorCode || typeof errorCode !== 'string') return '';
  return (
    OAUTH_ERROR_MESSAGES[errorCode.trim()] ||
    'Unable to sign in with the selected provider. Please try again.'
  );
};

const toBase64Url = (bytes) => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
};

export const createPkcePair = async () => {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new Error('Secure browser cryptography is required for sign-in.');
  }
  const randomBytes = new Uint8Array(32);
  window.crypto.getRandomValues(randomBytes);
  const verifier = toBase64Url(randomBytes);
  const encoded = new TextEncoder().encode(verifier);
  const digest = await window.crypto.subtle.digest('SHA-256', encoded);
  const challenge = toBase64Url(new Uint8Array(digest));
  return { verifier, challenge };
};

export const startOAuthFlow = async (provider) => {
  const { verifier, challenge } = await createPkcePair();
  window.sessionStorage.setItem(OAUTH_VERIFIER_STORAGE_KEY, verifier);
  const baseUrl = String(
    axiosInstance.defaults.baseURL || getApiBaseUrl()
  ).replace(/\/+$/, '');
  const startUrl = `${baseUrl}/users/oauth/${encodeURIComponent(
    provider
  )}?challenge=${encodeURIComponent(challenge)}`;
  window.location.assign(startUrl);
};

export const exchangeOAuthCodeOnce = (code) => {
  const key = String(code || '').trim();
  if (!key) {
    return Promise.reject(new Error('Missing authorization code.'));
  }

  if (exchangeInFlight.has(key)) {
    return exchangeInFlight.get(key);
  }

  const verifier = window.sessionStorage.getItem(OAUTH_VERIFIER_STORAGE_KEY) || '';
  if (!verifier) {
    return Promise.reject(
      new Error('Sign-in verification session was not found. Please try signing in again.')
    );
  }

  const reqPromise = axiosInstance
    .post('/users/oauth/exchange', { code: key, verifier })
    .then((res) => {
      window.sessionStorage.removeItem(OAUTH_VERIFIER_STORAGE_KEY);
      return res.data;
    })
    .catch((err) => {
      window.sessionStorage.removeItem(OAUTH_VERIFIER_STORAGE_KEY);
      exchangeInFlight.delete(key);
      throw err;
    });

  exchangeInFlight.set(key, reqPromise);
  return reqPromise;
};
