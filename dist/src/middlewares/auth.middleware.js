'use strict';
var __awaiter =
  (this && this.__awaiter) ||
  function (thisArg, _arguments, P, generator) {
    function adopt(value) {
      return value instanceof P
        ? value
        : new P(function (resolve) {
            resolve(value);
          });
    }
    return new (P || (P = Promise))(function (resolve, reject) {
      function fulfilled(value) {
        try {
          step(generator.next(value));
        } catch (e) {
          reject(e);
        }
      }
      function rejected(value) {
        try {
          step(generator['throw'](value));
        } catch (e) {
          reject(e);
        }
      }
      function step(result) {
        result.done
          ? resolve(result.value)
          : adopt(result.value).then(fulfilled, rejected);
      }
      step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
  };
var __importDefault =
  (this && this.__importDefault) ||
  function (mod) {
    return mod && mod.__esModule ? mod : { default: mod };
  };
Object.defineProperty(exports, '__esModule', { value: true });
const jsonwebtoken_1 = __importDefault(require('jsonwebtoken'));
const db_1 = __importDefault(require('../db'));
const authMiddleware = (allowedRoles) => (req, res, next) =>
  __awaiter(void 0, void 0, void 0, function* () {
    const token = req.header('auth-token');
    if (!token) return res.status(401).json({ message: 'Access denied' });
    try {
      const decoded = jsonwebtoken_1.default.verify(
        token,
        process.env.TOKEN_SECRET
      );
      // Handle the case where `decoded` is a string (e.g., when the token is invalid)
      if (typeof decoded === 'string') {
        return res.status(400).json({ message: 'invalid token!' });
      }
      const { id } = decoded;
      const validUser = yield db_1.default.user.findFirst({
        where: {
          id,
        },
      });
      if (!validUser) {
        return res.status(403).json({ message: 'Invalid user!' });
      }
      if (validUser.deleted) {
        return res.status(403).json({ message: 'user not exists' });
      }
      // req.user = decoded;
      return allowedRoles.includes(validUser.role)
        ? next()
        : res.status(403).json({ message: 'Access denied!' });
    } catch (err) {
      return res.status(400).json({ message: 'invalid token!' });
    }
  });
exports.default = authMiddleware;
