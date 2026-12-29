import { Request } from 'express';
import { JwtPayload } from 'jsonwebtoken';

declare module 'morgan';
declare module 'cors';
declare module 'bcrypt';
declare module 'jsonwebtoken';
declare module 'multer';
declare module 'moment-timezone';
declare module 'compression';
declare namespace Express {
  export interface Request {
    userId?: number;
  }
}
