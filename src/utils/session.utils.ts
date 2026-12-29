// const getStudentId = (arr: number[], value: number): number | null => {
//   const index = arr.indexOf(value);
//   if (index === -1 || index === arr.length - 1) {
//     return null; // not found or last element
//   }
//   return arr[index + 1];
// };

// export { getStudentId };

type User = { id: number; role: string };

const getStudentId = (arr: User[]): number | null => {
  const student = arr.find(user => user?.role === "STUDENT");
  return student ? student.id : null;
};

export { getStudentId };
