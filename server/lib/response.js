export const ok = (res, data = {}) => {
  return res.json({ success: true, ...data });
};

export const created = (res, data = {}) => {
  return res.status(201).json({ success: true, ...data });
};

export const fail = (res, message, status = 200) => {
  return res.status(status).json({ success: false, message });
};

export const notFound = (res, message = 'Not found') => {
  return res.status(404).json({ success: false, message });
};

export const unauthorized = (res, message = 'Unauthorized') => {
  return res.status(401).json({ success: false, message });
};

export const forbidden = (res, message = 'Forbidden') => {
  return res.status(403).json({ success: false, message });
};

export const badRequest = (res, message = 'Bad request') => {
  return res.status(400).json({ success: false, message });
};

export const serverError = (res, message = 'Server error') => {
  return res.status(500).json({ success: false, message });
};