import { callApi } from './api';
export const createLoan = (payload, id) => callApi('createLoan', payload, id);
export const disburseLoan = (payload, id) => callApi('disburseLoan', payload, id);
export const cancelLoan = (id, reason) => callApi('cancelLoan', { id, reason });
export const saveRule = (payload, id) => callApi('saveRule', payload, id);
