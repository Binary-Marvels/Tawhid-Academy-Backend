const teacherRequiredAttributes = [
  'firstName',
  'lastName',
  // 'additionalNotes',
  'phone',
  'hiringDate',

  // 'qualification',
  'availableTimeStart',
  'availableTimeEnd',
];
const hrRequiredAttributes = [
  'firstName',
  'lastName',
  'phone',
  // 'additionalNotes',

  'hiringDate',
  // 'qualification',
  'shiftTimeStart',
  'shiftTimeEnd',
];
const mainSchedulerRequiredAttributes = [
  'firstName',
  'lastName',
  'phone',
  // 'additionalNotes',
  'hiringDate',
  // 'qualification',
  'shiftTimeStart',
  'shiftTimeEnd',
  // 'salary',
];
const agentRequiredAttributes = [
  'firstName',
  'lastName',
  'phone',
  'hiringDate',
  // 'additionalNotes',
  // 'qualification',
  'shiftTimeStart',
  'shiftTimeEnd',
];
const schedulerRequiredAttributes = [
  'firstName',
  'lastName',
  'phone',
  'hiringDate',
  // 'qualification',
  'shiftTimeStart',
  'shiftTimeEnd',
  // 'additionalNotes',
  // 'salary',
];
const studentRequiredAttributes = [
  'firstName',
  'lastName',
  // 'guardianName','additionalNotes',
  'country',
  'phone',
];

const adminRequiredAttributes = [
  'firstName',
  'lastName',
  'phone',
  // 'additionalNotes',
  'timezone',
  'shiftTimeStart',
  'shiftTimeEnd',
];

const studentRequiredAttributesForAgent = [
  'firstName',
  'lastName',
  'guardianName',
  'age',
  'country',
  'phone',
  'alternatePhone',
  'additionalNotes',
  'fatherName',
  'availableTimeEnd',
  'availableTimeStart',
  'shiftTimeEnd',
  'shiftTimeStart',
  'wageRate',
  'hiringDate',
  'qualification',
  'salary',
  'skills',
  'zoomId',
  'schedulerId',
  'mainSchedulerId',
  'courseIds',
  'timezone',
  'currency',
  'price',
  'alternateEmail',
  'payType',
  'bankName',
  'accountTitle',
  'iban',
];
export {
  teacherRequiredAttributes,
  hrRequiredAttributes,
  mainSchedulerRequiredAttributes,
  agentRequiredAttributes,
  schedulerRequiredAttributes,
  studentRequiredAttributes,
  adminRequiredAttributes,
  studentRequiredAttributesForAgent,
};
