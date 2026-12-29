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
exports.createUser = exports.login = void 0;
const db_1 = __importDefault(require('../../db'));
const auth_services_1 = require('../../services/auth.services');
const createUser = (req, res) =>
  __awaiter(void 0, void 0, void 0, function* () {
    try {
      const { username, email, role, password } = req.body;
      return res.status(200).send('usercreated');
    } catch (error) {
      console.log('error', error);
      return res.status(500).json({ message: 'Internal Server Error!' });
    }
  });
exports.createUser = createUser;
const login = (req, res) =>
  __awaiter(void 0, void 0, void 0, function* () {
    try {
      const { email, password } = req.body;
      const user = yield db_1.default.user.findFirst({
        where: {
          email,
          deleted: false,
        },
      });
      if (!user) {
        return res.status(400).json({ message: 'invalid email or password' });
      }
      //   checking the password
      const validPassword = yield (0, auth_services_1.verifyPassword)({
        commingPassword: password,
        usersPassword: user.password,
      });
      if (!validPassword)
        return res.status(400).json({
          message: 'invalid email or password',
        });
      // creating token and assigning
      const token = (0, auth_services_1.assignToken)({ id: user.id });
      const response = {
        token,
        User: {
          id: user.id,
          role: user.role,
          email: user.email,
        },
      };
      return res.status(200).json(response);
    } catch (error) {
      return res.status(500).json({ message: 'Internal server error!', error });
    }
  });
exports.login = login;
