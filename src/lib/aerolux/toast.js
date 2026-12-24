// src/lib/aerolux/toast.js
// lightweight toast system for Aerolux

export function showToast(msg, type = 'info', duration = 3000) {
  const container = document.getElementById('al-toasts');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `al-toast ${type}`;
  el.textContent = msg;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  container.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('show')));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 250);
  }, duration);
}