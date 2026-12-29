"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const db_1 = __importDefault(require("../src/db"));
const auth_services_1 = require("../src/services/auth.services");
/* Create First Admin User */
const createFirstAdmin = () => __awaiter(void 0, void 0, void 0, function* () {
    const email = process.env.FIRST_ADMIN_EMAIL || 'admin@example.com';
    const password = process.env.FIRST_ADMIN_PASSWORD || 'admin123';
    if (yield db_1.default.user.findFirst({
        where: {
            email,
            deleted: false,
        },
    })) {
        return console.log('Admin Already Exists!');
    }
    const hashedPassword = yield (0, auth_services_1.hashingPassword)({ password });
    const admin = yield db_1.default.user.create({
        data: {
            email,
            password: hashedPassword,
            role: client_1.UserRole.ADMIN,
            username: 'admin',
        },
    });
    return admin;
});
function main() {
    return __awaiter(this, void 0, void 0, function* () {
        yield createFirstAdmin();
        console.log('seed!');
    });
}
main()
    .then(() => __awaiter(void 0, void 0, void 0, function* () {
    yield db_1.default.$disconnect();
}))
    .catch((e) => __awaiter(void 0, void 0, void 0, function* () {
    console.error(e);
    yield db_1.default.$disconnect();
    process.exit(1);
}));
