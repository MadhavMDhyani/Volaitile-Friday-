import { io } from 'socket.io-client';
import { getApiBaseUrl } from '../config/apiBaseUrl.js';

const apiBaseUrl = getApiBaseUrl();

export const socket = io(apiBaseUrl, {
  autoConnect: false,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  transports: ['websocket', 'polling'],
  auth: (cb) => {
    const token = localStorage.getItem('token');
    cb({ token });
  },
});

export default socket;
export { useProjectSocket } from '../hooks/useProjectSocket';
