import CryptoJS from 'crypto-js';

function decryptPassword({ encryptedPassword }: { encryptedPassword: string }) {
  if (process?.env?.PASSWORD_SECRET_KEY) {
    const bytes = CryptoJS.AES.decrypt(
      encryptedPassword,
      process.env.PASSWORD_SECRET_KEY
    );
    return bytes.toString(CryptoJS.enc.Utf8);
  }

  return false;
}

export default decryptPassword;
