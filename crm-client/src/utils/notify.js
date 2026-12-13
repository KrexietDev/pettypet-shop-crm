
let toastListener = null
let toastId = 0

export const toast = (message, tone = 'success') => {
  toastListener?.({ id: ++toastId, message, tone })
}

export const subscribeToToasts = (fn) => {
  toastListener = fn
  return () => { if (toastListener === fn) toastListener = null }
}

let confirmHandler = null

export const registerConfirm = (fn) => {
  confirmHandler = fn
  return () => { if (confirmHandler === fn) confirmHandler = null }
}

export const confirmDialog = (options) => {
  const opts = typeof options === 'string' ? { message: options } : options
  if (confirmHandler) return confirmHandler(opts)
  return Promise.resolve(window.confirm(opts.message))
}
