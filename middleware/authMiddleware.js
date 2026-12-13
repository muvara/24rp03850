const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'fyp_token';

function issueAuthCookie(res, payload) {
  const { iat, exp, ...cleanPayload } = payload;
  const token = jwt.sign(cleanPayload, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  });

  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 8 * 60 * 60 * 1000,
  });
  return token;
}

function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME);
}

function extractToken(req) {
  if (req.cookies && req.cookies[COOKIE_NAME]) {
    return req.cookies[COOKIE_NAME];
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7);
  }
  return null;
}

function authenticate(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    if (req.accepts('html') && !req.originalUrl.startsWith('/api/')) {
      return res.redirect('/login');
    }
    return res.status(401).json({ error: 'Authentication required.' });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    res.locals.currentUser = req.user;
    return next();
  } catch (err) {
    clearAuthCookie(res);
    if (req.accepts('html') && !req.originalUrl.startsWith('/api/')) {
      return res.redirect('/login');
    }
    return res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

function optionalAuthenticate(req, res, next) {
  const token = extractToken(req);
  if (!token) return next();
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    res.locals.currentUser = req.user;
  } catch (_) {
    // Ignore invalid optional token on public landing page
  }
  return next();
}

function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      if (req.accepts('html') && !req.originalUrl.startsWith('/api/')) {
        return res.status(403).redirect('/dashboard');
      }
      return res.status(403).json({
        error: 'Forbidden: insufficient permissions for this action.',
      });
    }
    return next();
  };
}

module.exports = {
  COOKIE_NAME,
  issueAuthCookie,
  clearAuthCookie,
  authenticate,
  optionalAuthenticate,
  authorize,
};
