import compression from 'compression';

export const compressResponses = compression({
  level: 6,
  threshold: 1024, // only compress > 1KB
  filter: (req, res) => {
    // Don't compress SSE
    if (res.getHeader('Content-Type')?.includes('text/event-stream')) {
      return false;
    }
    // Compress JSON, text, JS, CSS
    return compression.filter(req, res);
  },
});