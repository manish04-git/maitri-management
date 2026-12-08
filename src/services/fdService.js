import { callApi } from './api';
export const createFd = (payload, id) => callApi('createFd', payload, id);
export const matureFd = (id) => callApi('matureFd', { id });
