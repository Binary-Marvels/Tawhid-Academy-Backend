import db from './db';
import { hashingPassword } from './services/auth/auth.services';
import { UserRole } from '@prisma/client';

const changePassword = async () => {
  try {
    const password = 'tawhid123!!';
    const hashedPassword = await hashingPassword({ password });

    await db.user.updateMany({
      where: { role: UserRole.TEACHER },
      data: { password: hashedPassword },
    });
    console.log('Passwords updated successfully!');
  } catch (error) {
    console.log('Internal server error!', error);
  }
};

changePassword();
