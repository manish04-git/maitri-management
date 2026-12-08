import Swal from 'sweetalert2';

const base = { confirmButtonColor: '#062540', cancelButtonColor: '#94a3b8' };
export const toast = (title, icon = 'success') =>
  Swal.fire({ toast: true, position: 'top-end', timer: 3500, showConfirmButton: false, icon, title });
export const alertError = (e) => Swal.fire({ ...base, icon: 'error', title: 'Not saved', text: e.message || String(e) });
export const confirm = async (title, text, confirmButtonText = 'Confirm') =>
  (await Swal.fire({ ...base, icon: 'question', title, text, showCancelButton: true, confirmButtonText })).isConfirmed;
export async function ask(title, label, required = true) {
  const r = await Swal.fire({ ...base, title, input: 'text', inputLabel: label, showCancelButton: true,
    inputValidator: (v) => (required && !v.trim() ? `${label} is required` : undefined) });
  return r.isConfirmed ? r.value.trim() : null;
}
// Runs a one-click operation with consistent feedback.
export async function attempt(fn, done) {
  try {
    await fn();
    toast(done);
  } catch (e) {
    alertError(e);
  }
}
