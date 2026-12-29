import db from '../../db';

const generateUniqueUsernameSuggestions = async ({
  username,
}: {
  username: string;
}) => {
  const suggestions = [];
  const characters = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let existingUser: any;
  for (let i = 0; i < 4; i++) {
    let suggestion = '';

    do {
      const randomSuffix = Array.from({ length: 4 }, () =>
        characters.charAt(Math.floor(Math.random() * characters.length))
      ).join('');

      suggestion = username + randomSuffix;

      existingUser = await db.user.findFirst({
        where: {
          username: suggestion,
          deleted: false,
        },
      });
    } while (existingUser);

    suggestions.push(suggestion);
  }

  return suggestions;
};

export { generateUniqueUsernameSuggestions };
