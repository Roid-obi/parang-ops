import { Request, Response, NextFunction } from "express";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Staff currently unlocked on the device that sent this request
       * (see AuthContext.tsx / actorInterceptor.ts on the frontend) —
       * undefined for requests made before anyone unlocks, or from
       * tools like Postman. Used by logActivity() calls across the
       * controllers to attribute create/update/delete actions. */
      actorName?: string;
      actorId?: string;
    }
  }
}

/**
 * Reads the `X-Actor-Name`/`X-Actor-Id` headers the frontend's fetch
 * interceptor (frontend/src/api/actorInterceptor.ts) attaches to every
 * mutating request, straight from whichever staff member is currently
 * unlocked. Deliberately a header instead of a body field — unlike
 * `recordedBy`/`purchasedBy`/`packedBy` elsewhere in this app, nothing
 * about it depends on any individual endpoint remembering to accept
 * and pass it through.
 */
export function actorMiddleware(req: Request, _res: Response, next: NextFunction) {
  const name = req.headers["x-actor-name"];
  const id = req.headers["x-actor-id"];
  req.actorName = typeof name === "string" && name.trim() ? name.trim() : undefined;
  req.actorId = typeof id === "string" && id.trim() ? id.trim() : undefined;
  next();
}
