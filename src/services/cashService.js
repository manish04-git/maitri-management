import { callApi } from './api';
export const openDay = (payload, id) => callApi('openDay', payload, id);
export const submitDay = (payload, id) => callApi('submitDay', payload, id);
export const verifyDay = (id) => callApi('verifyDay', { id });
export const returnDay = (id, reason) => callApi('returnDay', { id, reason });
export const addAdjustment = (payload, id) => callApi('addAdjustment', payload, id);
