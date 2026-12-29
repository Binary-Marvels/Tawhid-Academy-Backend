// const fs = require('fs');
import fs from 'fs';

const removeFiles = (file: any) => {
  if (file?.url) {
    fs.unlink(`${file?.url}`, (err: any) => {
      if (err) {
        console.error('Error deleting file:', err);
      }
      console.log('File deleted successfully');
    });
  }
};

const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return '0 Bytes';

  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));

  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};
export { removeFiles, formatFileSize };
