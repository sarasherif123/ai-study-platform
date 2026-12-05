const jwt = require('jsonwebtoken');
const User = require('../models/User');

/**
 * Verify JWT Bearer token and attach the authenticated User document to req.user.
 */
async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }

    const token = authHeader.slice(7).trim();
    const secret = process.env.JWT_SECRET || 'dev_fallback_secret_change_in_prod';
    const payload = jwt.verify(token, secret);

    const user = await User.findById(payload.sub);
    if (!user) {
      return res.status(401).json({ error: 'Account no longer exists.' });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

/**
 * Restrict route access to specific user roles (e.g. 'TA' or 'Student').
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    next();
  };
}

/**
 * Generate a signed JWT for a user.
 */
function signToken(user) {
  const secret = process.env.JWT_SECRET || 'dev_fallback_secret_change_in_prod';
  const expiresIn = process.env.JWT_EXPIRES_IN || '7d';
  return jwt.sign({ sub: user._id.toString(), role: user.role }, secret, { expiresIn });
}

module.exports = { requireAuth, requireRole, signToken };
