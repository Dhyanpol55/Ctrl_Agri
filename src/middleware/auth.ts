import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { store, type StoreUser } from '../server/store.ts';
import { verifySupabaseBearerToken } from '../server/supabaseAdmin.ts';

export interface AuthRequest extends Request {
  authUser?: DecodedIdToken;
  supabaseUserId?: string;
  dbUser?: StoreUser;
}

const CLIENT_ID_PATTERN = /^[a-zA-Z0-9_-]{8,80}$/;

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split('Bearer ')[1]?.trim();
    if (!token) {
      return res.status(401).json({ error: 'Unauthorized: Empty Bearer token.' });
    }
    const supaUser = await verifySupabaseBearerToken(token);
    if (supaUser) {
      if (!supaUser.email) {
        return res.status(403).json({ error: 'Account email is required.' });
      }
      req.supabaseUserId = supaUser.id;
      const metaName =
        typeof supaUser.user_metadata?.display_name === 'string'
          ? supaUser.user_metadata.display_name
          : typeof supaUser.user_metadata?.full_name === 'string'
            ? supaUser.user_metadata.full_name
            : undefined;
      req.dbUser = await store.getOrCreateUser(supaUser.id, supaUser.email, metaName);
      return next();
    }

    try {
      const decoded = await adminAuth.verifyIdToken(token);
      if (!decoded.email) {
        return res.status(403).json({ error: 'Account email is required.' });
      }
      req.authUser = decoded;
      req.dbUser = await store.getOrCreateUser(
        decoded.uid,
        decoded.email,
        typeof decoded.name === 'string' ? decoded.name : undefined
      );
      return next();
    } catch (error) {
      console.error('Auth verification error:', error);
      return res.status(401).json({ error: 'Unauthorized: Invalid or expired token.' });
    }
  }

  // Seamless customer session (no Google Sign-In required)
  const clientIdHeader = req.headers['x-bloomguard-client'];
  const clientId = typeof clientIdHeader === 'string' ? clientIdHeader.trim() : '';
  if (CLIENT_ID_PATTERN.test(clientId)) {
    req.dbUser = await store.getOrCreateUser(
      `guest_${clientId}`,
      `${clientId}@guest.bloomguard.local`,
      'Farmer Guest'
    );
    return next();
  }

  return res.status(401).json({ error: 'Unauthorized: Missing client session or token.' });
};

export const requireRole = (allowedRoles: Array<'farmer' | 'agronomist' | 'admin'>) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.dbUser) {
      return res.status(401).json({ error: 'Unauthorized.' });
    }
    if (!allowedRoles.includes(req.dbUser.role)) {
      return res.status(403).json({
        error: 'Forbidden: Agronomist or administrator role is required for this operation.',
      });
    }
    next();
  };
};
