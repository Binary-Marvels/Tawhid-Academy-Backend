import { check } from 'express-validator';

const slotValidationRules = [
  check('title').not().isEmpty().withMessage('title is required'),
  check('color').not().isEmpty().withMessage('color is required'),
  check('courseId').not().isEmpty().withMessage('courseId is required'),
  check('addDate').not().isEmpty().withMessage('addDate is required'),
  check('addTimeStart').not().isEmpty().withMessage('addTimeStart is required'),
  check('addTimeEnd').not().isEmpty().withMessage('addTimeEnd is required'),
  check('repeat').not().isEmpty().withMessage('repeat is required'),
  check('timezone').not().isEmpty().withMessage('timezone is required'),
  check('slotType').not().isEmpty().withMessage('slotType is required'),

  check('password')
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters long'),
];

export { slotValidationRules };
