"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const auth_rules_1 = require("../../middlewares/validations/auth.rules");
const validation_1 = require("../../middlewares/validations/validation");
const auth_middleware_1 = __importDefault(require("../../middlewares/auth.middleware"));
const client_1 = require("@prisma/client");
const auth_controller_1 = require("../../controllers/auth/auth.controller");
const router = express_1.default.Router();
router.post('/signup', (0, auth_middleware_1.default)([client_1.UserRole.ADMIN]), auth_rules_1.createUserValidationRules, validation_1.validate, auth_controller_1.createUser);
router.get('/login', auth_rules_1.loginUserValidationRules, validation_1.validate, auth_controller_1.login);
exports.default = router;
