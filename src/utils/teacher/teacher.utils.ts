import moment from "moment-timezone";

export const stats = [
  {
    key: 1,
    sessionType: 'REGULAR',
  },
  {
    key: 2,
    sessionType: 'DEMO',
  },
  {
    key: 3,
    sessionType: 'COVER_UP',
  },
  {
    key: 4,
    sessionType: 'FREE',
  },
  {
    key: 5,
    sessionType: 'TEACHER_ON_LEAVE',
  },
];

export const calculateAge = (dob: string | Date) =>
  moment()?.diff(moment(dob), "years");
