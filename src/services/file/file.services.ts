import fs from 'fs';

// Function to delete the file
const deleteFile = (filePath: string): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    fs.unlink(filePath, (error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });

export default deleteFile;
