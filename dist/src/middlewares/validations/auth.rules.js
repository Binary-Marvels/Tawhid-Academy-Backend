"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loginUserValidationRules = exports.createUserValidationRules = void 0;
const express_validator_1 = require("express-validator");
const createUserValidationRules = [
    (0, express_validator_1.check)('username').not().isEmpty().withMessage('Username is required'),
    (0, express_validator_1.check)('email').isEmail().withMessage('Invalid email address'),
    (0, express_validator_1.check)('role').not().isEmpty().withMessage('Role is required'),
    (0, express_validator_1.check)('password')
        .isLength({ min: 6 })
        .withMessage('Password must be at least 6 characters long'),
];
exports.createUserValidationRules = createUserValidationRules;
const loginUserValidationRules = [
    (0, express_validator_1.check)('email').isEmail().withMessage('Invalid email address!'),
    (0, express_validator_1.check)('password').isLength({ min: 6 }).withMessage('Password is required!'),
];
exports.loginUserValidationRules = loginUserValidationRules;
