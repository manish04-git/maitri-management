import { callApi } from './api';
export const saveAgent = (payload, id) => callApi('saveAgent', payload, id);
export const saveUser = (payload, id) => callApi('saveUser', payload, id);
