import { randomUUID } from 'crypto';

export const requestId = (req, res, next) => {
  const id =
    req.headers['x-request-id'] ||
    req.headers['x-correlation-id'] ||
    randomUUID();

  req.requestId = id;
  res.setHeader('x-request-id', id);
  next();
};

export default requestId;